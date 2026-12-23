import {
  render,
  screen,
  waitFor,
  within,
  fireEvent,
} from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import GroupDetails from "./GroupDetails";
import { groupService } from "./groupService";
import { inviteService } from "./inviteService";
import { friendService } from "../users/friendService";
import { userService } from "../users/userService";
import { settlementService } from "../balances/settlementService";
import { expenseService } from "../expenses/expenseService";
import { categoryService } from "../expenses/categoryService";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Group, GroupBalanceResponse } from "../../types/group";

let queryClient: QueryClient;

vi.mock("./groupService");
vi.mock("./inviteService");
vi.mock("../users/friendService");
vi.mock("../users/userService");
vi.mock("../balances/settlementService");
vi.mock("../expenses/expenseService");
vi.mock("../expenses/categoryService");
const mockUseAuthStore = vi.fn();
vi.mock("../../store/authStore", () => ({
  useAuthStore: (selector?: (s: { user: { id: string; username: string; email: string } | null }) => unknown) => {
    const state = mockUseAuthStore();
    return selector ? selector(state) : state;
  },
}));

const mockGroup: Group = {
  id: 1,
  name: "Test Group",
  description: "Test Description",
  members: [
    { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
  ],
  createdBy: 1,
  active: true,
  allowMembersToManageMembers: true,
  allowMembersToEditExpenses: true,
  createdAt: "2025-01-01T10:00:00Z",
  updatedAt: "2025-01-01T10:00:00Z",
};

const groupOwnedBySomeoneElse: Group = {
  ...mockGroup,
  createdBy: 2,
  members: [
    { id: 1, userId: 1, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
    { id: 2, userId: 2, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
  ],
};

describe("GroupDetails", () => {
  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          gcTime: 0,
          staleTime: 0,
        },
      },
    });
    queryClient.clear();
    vi.clearAllMocks();
    mockUseAuthStore.mockReset();
    mockUseAuthStore.mockReturnValue({
      user: { id: "1", username: "testuser" },
    });
    vi.mocked(groupService.getGroup).mockResolvedValue(mockGroup);
    vi.mocked(groupService.getGroups).mockResolvedValue([mockGroup]);
    vi.mocked(groupService.getBalances).mockResolvedValue({
      groupId: 1,
      balances: [],
      simplifiedDebts: [],
    });
    vi.mocked(friendService.getFriends).mockResolvedValue([]);
    vi.mocked(userService.getUser).mockImplementation(async (id) => {
      const numId = Number(id);
      if (numId === 1) return { id: 1, firstName: "Owner", lastName: "User", username: "owneruser", email: "o@e.com" };
      if (numId === 2) return { id: 2, firstName: "Admin", lastName: "User", username: "adminuser", email: "a@e.com" };
      if (numId === 3) return { id: 3, firstName: "Member", lastName: "User", username: "memberuser", email: "m@e.com" };
      return null;
    });
    vi.mocked(settlementService.getSettlementsByGroup).mockResolvedValue([]);
    vi.mocked(expenseService.getGroupExpenses).mockResolvedValue([]);
    vi.mocked(categoryService.getCategories).mockResolvedValue([]);
    vi.mocked(groupService.getGroupActivity).mockResolvedValue([]);
    vi.mocked(inviteService.getLiveInvites).mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders group details correctly", async () => {
    vi.mocked(groupService.getGroup).mockResolvedValue(mockGroup);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Test Group")[0]).toBeInTheDocument();
      expect(screen.getByText("Test Description")).toBeInTheDocument();
    });
  });

  describe("invite links", () => {
    const renderAt = (url: string) =>
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[url]}>
            <Routes>
              <Route path="/groups/:id" element={<GroupDetails />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

    it.each(["/groups/1", "/groups/1?tab=members"])("are offered on %s", async (url) => {
      renderAt(url);
      expect(await screen.findByRole("button", { name: "Copy invite link" })).toBeInTheDocument();
    });

    it.each([
      ["/groups/1", "No expenses yet"],
      ["/groups/1?tab=members", "Leave Group"],
    ])("are not offered on %s to someone who may not add members", async (url, shown) => {
      vi.mocked(groupService.getGroup).mockResolvedValue({
        ...mockGroup,
        createdBy: 2,
        allowMembersToManageMembers: false,
        members: [{ id: 1, userId: 1, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" }],
      });
      renderAt(url);
      expect(await screen.findByText(shown)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Copy invite link" })).not.toBeInTheDocument();
      expect(inviteService.getLiveInvites).not.toHaveBeenCalled();
    });
  });

  describe("when a request fails", () => {
    const renderPage = () =>
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/groups/1"]}>
            <Routes>
              <Route path="/groups/:id" element={<GroupDetails />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    const failWith = (status: number) => new AxiosError("failed", undefined, undefined, undefined, {
      status,
    } as AxiosResponse);

    it("does not claim that the user is settled up, or that there are no expenses", async () => {
      vi.mocked(groupService.getBalances).mockRejectedValue(failWith(503));
      vi.mocked(expenseService.getGroupExpenses).mockRejectedValue(failWith(503));
      renderPage();

      expect(await screen.findByText("Couldn't load your balance")).toBeInTheDocument();
      expect(await screen.findByText("Couldn't load this group's expenses")).toBeInTheDocument();
      expect(screen.queryByText(/settled up/i)).not.toBeInTheDocument();
      expect(screen.queryByText("No expenses yet")).not.toBeInTheDocument();
    });

    it("tells an outage apart from a group that is not there", async () => {
      vi.mocked(groupService.getGroup).mockRejectedValue(failWith(503));
      renderPage();
      expect(await screen.findByText("Couldn't load this group")).toBeInTheDocument();
      cleanup();
      queryClient.clear();

      vi.mocked(groupService.getGroup).mockRejectedValue(failWith(404));
      renderPage();
      expect(await screen.findByText("Group not found")).toBeInTheDocument();
    });
  });

  it("shows confirmation modal when clicking leave group button", async () => {
    vi.mocked(groupService.getGroup).mockResolvedValue(groupOwnedBySomeoneElse);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const membersTab = await screen.findByRole("button", { name: /members/i });
    fireEvent.click(membersTab);

    await screen.findByText("Leave Group");
    fireEvent.click(screen.getByText("Leave Group"));

    await waitFor(() => {
      expect(
        screen.getByText(/Are you sure you want to leave this group\?/i),
      ).toBeInTheDocument();
    });
  });

  it("calls removeMember and redirects to groups list when confirmed", async () => {
    vi.mocked(groupService.getGroup).mockResolvedValue(groupOwnedBySomeoneElse);
    vi.mocked(groupService.removeMember).mockResolvedValue();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
            <Route path="/groups" element={<div>Groups List</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const membersTab = await screen.findByRole("button", { name: /members/i });
    fireEvent.click(membersTab);

    await screen.findByText("Leave Group");
    fireEvent.click(screen.getByText("Leave Group"));

    // Confirm in modal
    const modal = screen.getByRole("dialog");
    await waitFor(() => {
      const confirmButton = within(modal).getByRole("button", {
        name: /^leave group$/i,
      });
      expect(confirmButton).not.toBeDisabled();
    });

    const confirmButton = within(modal).getByRole("button", {
      name: /^leave group$/i,
    });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(groupService.removeMember).toHaveBeenCalledWith(1, 1);
      expect(screen.getByText("Groups List")).toBeInTheDocument();
    });
  });

  it("blocks leaving group if user has outstanding balance", async () => {
    vi.mocked(groupService.getGroup).mockResolvedValue(mockGroup);
    vi.mocked(groupService.getBalances).mockResolvedValue({
      groupId: 1,
      balances: [
        {
          userId: 1,
          username: "testuser",
          email: "t@e.com",
          firstName: "T",
          lastName: "U",
          balance: 15.5,
        },
      ],
      simplifiedDebts: [],
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const membersTab = await screen.findByRole("button", { name: /members/i });
    fireEvent.click(membersTab);

    await screen.findByText("Leave Group");
    fireEvent.click(screen.getByText("Leave Group"));

    await waitFor(() => {
      const modal = screen.getByRole("dialog");
      expect(
        within(modal).getByText(
          /You are still owed €15\.50 here\. Settle up before you leave this group/i,
        ),
      ).toBeInTheDocument();
      expect(
        within(modal).getByRole("button", { name: /^leave group$/i }),
      ).toBeDisabled();
    });
  });

  it("renders member list with roles and names", async () => {
    const groupWithMembers: Group = {
      ...mockGroup,
      createdBy: 1,
      members: [
        { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 2, userId: 2, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 3, userId: 3, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
      ],
    };
    vi.mocked(groupService.getGroup).mockResolvedValue(groupWithMembers);
    vi.mocked(groupService.getGroups).mockResolvedValue([groupWithMembers]);
    vi.mocked(groupService.getBalances).mockResolvedValue({
      groupId: 1,
      balances: [
        {
          userId: 1,
          username: "owneruser",
          email: "o@e.com",
          firstName: "Owner",
          lastName: "User",
          balance: 0,
        },
        {
          userId: 2,
          username: "adminuser",
          email: "a@e.com",
          firstName: "Admin",
          lastName: "User",
          balance: 0,
        },
        {
          userId: 3,
          username: "memberuser",
          email: "m@e.com",
          firstName: "Member",
          lastName: "User",
          balance: 0,
        },
      ],
      simplifiedDebts: [],
    });

    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={testQueryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getAllByText("Test Group")[0]).toBeInTheDocument());
    const membersTab = await screen.findByText("Members");
    fireEvent.click(membersTab);

    await waitFor(() => {
      // Current user (userId=1, Owner) is shown as "You" by the hook
      expect(screen.getByText("You")).toBeInTheDocument();
      expect(screen.getByText("Admin User")).toBeInTheDocument();
      expect(screen.getByText("Member User")).toBeInTheDocument();
    });
  });

  it("renders Temp Friend badge for non-friends", async () => {
    const groupWithMembers: Group = {
      ...mockGroup,
      createdBy: 1,
      members: [
        { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 2, userId: 2, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 3, userId: 3, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
      ],
    };
    vi.mocked(groupService.getGroup).mockResolvedValue(groupWithMembers);
    vi.mocked(groupService.getGroups).mockResolvedValue([groupWithMembers]);
    vi.mocked(groupService.getBalances).mockResolvedValue({
      groupId: 1,
      balances: [
        {
          userId: 1,
          username: "owneruser",
          email: "o@e.com",
          firstName: "Owner",
          lastName: "User",
          balance: 0,
        },
        {
          userId: 2,
          username: "adminuser",
          email: "a@e.com",
          firstName: "Admin",
          lastName: "User",
          balance: 0,
        },
        {
          userId: 3,
          username: "memberuser",
          email: "m@e.com",
          firstName: "Member",
          lastName: "User",
          balance: 0,
        },
      ],
      simplifiedDebts: [],
    });

    vi.mocked(friendService.getFriends).mockResolvedValue([
      {
        id: 2,
        username: "adminuser",
        email: "a@e.com",
        firstName: "Admin",
        lastName: "User",
      },
    ]);

    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={testQueryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getAllByText("Test Group")[0]).toBeInTheDocument());
    const membersTab = await screen.findByText("Members");
    fireEvent.click(membersTab);

    await waitFor(() => {
      expect(screen.getByText("Member User")).toBeInTheDocument();
      expect(screen.getByText("Temp Friend")).toBeInTheDocument();
    });
  });

  it("calls updateMemberRole when promoting a member", async () => {
    const groupWithMembers: Group = {
      ...mockGroup,
      createdBy: 1,
      members: [
        { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 3, userId: 3, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
      ],
    };
    vi.mocked(groupService.getGroup).mockResolvedValue(groupWithMembers);
    vi.mocked(groupService.getGroups).mockResolvedValue([groupWithMembers]);
    vi.mocked(groupService.getBalances).mockResolvedValue({
      groupId: 1,
      balances: [
        {
          userId: 1,
          username: "owneruser",
          email: "o@e.com",
          firstName: "Owner",
          lastName: "User",
          balance: 0,
        },
        {
          userId: 3,
          username: "memberuser",
          email: "m@e.com",
          firstName: "Member",
          lastName: "User",
          balance: 0,
        },
      ],
      simplifiedDebts: [],
    });
    vi.mocked(groupService.updateMemberRole).mockResolvedValue({
      ...groupWithMembers,
    });

    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={testQueryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getAllByText("Test Group")[0]).toBeInTheDocument());
    const membersTab = await screen.findByText("Members");
    fireEvent.click(membersTab);

    await screen.findByText("Member User");
    const dropdownTrigger = screen.getByLabelText("Manage Member User");
    fireEvent.click(dropdownTrigger);

    const promoteButton = await screen.findByText("Promote to Admin");
    fireEvent.click(promoteButton);

    await waitFor(() => {
      expect(groupService.updateMemberRole).toHaveBeenCalledWith(1, 3, "ADMIN");
    });
  });

  it("shows Group Settings only to the Owner", async () => {
    vi.mocked(groupService.getGroup).mockResolvedValue(mockGroup);

    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={testQueryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const membersTab = await screen.findByRole("button", { name: /members/i });
    fireEvent.click(membersTab);

    await waitFor(() => {
      expect(screen.getByText("Group Settings")).toBeInTheDocument();
    });
  });

  it("hides Group Settings from non-Owner members", async () => {
    mockUseAuthStore.mockReturnValue({
      user: { id: "2", username: "otheruser" },
    });

    const groupWithOwner1 = { ...mockGroup, createdBy: 1 };
    vi.mocked(groupService.getGroup).mockResolvedValue(groupWithOwner1);

    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={testQueryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByText("Group Settings")).not.toBeInTheDocument();
    });
  });

  describe("ways out of a group", () => {
    const sharedGroup: Group = {
      ...mockGroup,
      members: [
        { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 2, userId: 2, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 3, userId: 3, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
      ],
    };

    const openMembers = async (group: Group) => {
      vi.mocked(groupService.getGroup).mockResolvedValue(group);
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/groups/1?tab=members"]}>
            <Routes>
              <Route path="/groups/:id" element={<GroupDetails />} />
              <Route path="/groups" element={<p>Groups page</p>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByRole("button", { name: /leave group/i });
    };
    const signInAs = (id: string) =>
      mockUseAuthStore.mockReturnValue({ user: { id, username: "someone" } });
    const openMenuOf = async (name: string) =>
      fireEvent.click(await screen.findByLabelText(`Manage ${name}`));
    const balances = (memberBalance: number) => ({
      groupId: 1,
      balances: [
        { userId: 1, balance: -memberBalance },
        { userId: 3, balance: memberBalance },
      ] as GroupBalanceResponse["balances"],
      simplifiedDebts: [],
    });

    it("lets an owner name a successor and leave in one go", async () => {
      vi.mocked(groupService.transferOwnership).mockResolvedValue({ ...sharedGroup, createdBy: 3 });
      vi.mocked(groupService.removeMember).mockResolvedValue();
      await openMembers(sharedGroup);
      fireEvent.click(screen.getByRole("button", { name: /leave group/i }));

      const dialog = screen.getByRole("dialog");
      const leave = await within(dialog).findByRole("button", { name: "Transfer and leave" });
      expect(leave).toBeDisabled();
      await within(dialog).findByRole("option", { name: "Member User" });
      fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "3" } });
      fireEvent.click(leave);

      expect(await screen.findByText("Groups page")).toBeInTheDocument();
      expect(groupService.transferOwnership).toHaveBeenCalledWith(1, 3);
      expect(groupService.removeMember).toHaveBeenCalledWith(1, 1);
    });

    it("does not leave when the transfer is refused", async () => {
      vi.mocked(groupService.transferOwnership).mockRejectedValue(new Error("refused"));
      await openMembers(sharedGroup);
      fireEvent.click(screen.getByRole("button", { name: /leave group/i }));
      const dialog = screen.getByRole("dialog");
      await within(dialog).findByRole("option", { name: "Member User" });
      fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "3" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Transfer and leave" }));

      await waitFor(() => expect(groupService.getGroup).toHaveBeenCalledTimes(2));
      expect(groupService.removeMember).not.toHaveBeenCalled();
    });

    it("offers an owner who is alone to delete the group instead", async () => {
      vi.mocked(groupService.deleteGroup).mockResolvedValue();
      await openMembers(mockGroup);
      fireEvent.click(screen.getByRole("button", { name: /leave group/i }));
      fireEvent.click(
        await within(screen.getByRole("dialog")).findByRole("button", { name: "Delete group" }),
      );

      const confirmation = screen.getByRole("dialog");
      expect(within(confirmation).getByText("Delete Test Group?")).toBeInTheDocument();
      fireEvent.click(within(confirmation).getByRole("button", { name: "Delete group" }));
      expect(await screen.findByText("Groups page")).toBeInTheDocument();
      expect(groupService.deleteGroup).toHaveBeenCalledWith(1);
    });

    it("transfers ownership from the member menu after a confirmation", async () => {
      vi.mocked(groupService.transferOwnership).mockResolvedValue({ ...sharedGroup, createdBy: 3 });
      await openMembers(sharedGroup);
      await openMenuOf("Member User");
      fireEvent.click(screen.getByText("Make owner"));
      expect(groupService.transferOwnership).not.toHaveBeenCalled();

      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Make owner" }),
      );
      await waitFor(() => expect(groupService.transferOwnership).toHaveBeenCalledWith(1, 3));
    });

    it("keeps ownership and deletion away from an admin who is not the owner", async () => {
      signInAs("2");
      await openMembers(sharedGroup);
      await openMenuOf("Member User");

      expect(screen.getByText("Remove from group")).toBeInTheDocument();
      expect(screen.queryByText("Make owner")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Delete group" })).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Manage Owner User")).not.toBeInTheDocument();
    });

    it("lets a plain member remove another only while the group allows it", async () => {
      signInAs("4");
      const withMember4: Group = {
        ...sharedGroup,
        members: [
          ...sharedGroup.members,
          { id: 4, userId: 4, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
        ],
      };
      await openMembers(withMember4);
      expect(await screen.findByLabelText("Manage Member User")).toBeInTheDocument();
      expect(screen.queryByLabelText("Manage Admin User")).not.toBeInTheDocument();
      cleanup();
      queryClient.clear();

      await openMembers({ ...withMember4, allowMembersToManageMembers: false });
      await screen.findByText("Member User");
      expect(screen.queryByLabelText(/^Manage /)).not.toBeInTheDocument();
    });

    it("removes a settled member after a confirmation", async () => {
      vi.mocked(groupService.removeMember).mockResolvedValue();
      await openMembers(sharedGroup);
      await openMenuOf("Member User");
      fireEvent.click(screen.getByText("Remove from group"));
      const remove = within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" });
      await waitFor(() => expect(remove).toBeEnabled());
      fireEvent.click(remove);

      await waitFor(() => expect(groupService.removeMember).toHaveBeenCalledWith(1, 3));
    });

    it("stops showing an invite link that a removal has turned off", async () => {
      vi.mocked(groupService.removeMember).mockResolvedValue();
      const live = { createdBy: 1, expiresAt: "2099-01-05T12:00:00Z" };
      vi.mocked(inviteService.getLiveInvites).mockResolvedValue([live]);
      vi.mocked(inviteService.createInvite).mockResolvedValue({
        token: "secret",
        expiresAt: live.expiresAt,
      });
      await openMembers(sharedGroup);
      fireEvent.click(await screen.findByRole("button", { name: "Copy invite link" }));
      await screen.findByLabelText("Invite link");
      expect(await screen.findByText(/1 link works right now/)).toBeInTheDocument();

      await openMenuOf("Member User");
      fireEvent.click(screen.getByText("Remove from group"));
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText(/invite links sent so far stop working/i)).toBeInTheDocument();
      const remove = within(dialog).getByRole("button", { name: "Remove" });
      await waitFor(() => expect(remove).toBeEnabled());
      vi.mocked(inviteService.getLiveInvites).mockResolvedValue([]);
      fireEvent.click(remove);

      await waitFor(() => expect(screen.queryByLabelText("Invite link")).not.toBeInTheDocument());
      await waitFor(() => expect(screen.queryByText(/right now/)).not.toBeInTheDocument());
    });

    it.each([
      ["someone owes money", () => vi.mocked(groupService.getBalances).mockResolvedValue(balances(5))],
      ["the balances did not load", () => vi.mocked(groupService.getBalances).mockRejectedValue(new Error())],
    ])("allows neither removal nor deletion when %s", async (_, arrange) => {
      arrange();
      await openMembers(sharedGroup);

      await openMenuOf("Member User");
      fireEvent.click(screen.getByText("Remove from group"));
      expect(await within(screen.getByRole("dialog")).findByText(/balance/i)).toBeInTheDocument();
      expect(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }),
      ).toBeDisabled();
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));

      fireEvent.click(screen.getByRole("button", { name: "Delete group" }));
      expect(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Delete group" }),
      ).toBeDisabled();
    });

    it("stops showing a group that was deleted while the page was open", async () => {
      await openMembers(sharedGroup);
      vi.mocked(groupService.getGroup).mockRejectedValue(
        new AxiosError("gone", undefined, undefined, undefined, { status: 404 } as AxiosResponse),
      );
      await queryClient.invalidateQueries({ queryKey: ["group", 1] });

      expect(await screen.findByText("Group not found")).toBeInTheDocument();
    });
  });

  it("shows self-demotion modal when admin updates their own role to member", async () => {
    mockUseAuthStore.mockReturnValue({
      user: { id: "2", username: "adminuser" },
    });

    const groupWithAdmin: Group = {
      ...mockGroup,
      createdBy: 1,
      members: [
        { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 2, userId: 2, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
      ],
    };
    vi.mocked(groupService.getGroup).mockResolvedValue(groupWithAdmin);
    vi.mocked(groupService.updateMemberRole).mockResolvedValue(groupWithAdmin);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/groups/1"]}>
          <Routes>
            <Route path="/groups/:id" element={<GroupDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const membersTab = await screen.findByRole("button", { name: /members/i });
    fireEvent.click(membersTab);

    // Current user is userId=2 ("You"), who is an ADMIN (not owner).
    const dropdownTrigger = await screen.findByLabelText("Manage You");
    fireEvent.click(dropdownTrigger);

    const demoteButton = await screen.findByText("Demote to Member");
    fireEvent.click(demoteButton);

    await waitFor(() => {
      expect(screen.getByText("Confirm Self-Demotion")).toBeInTheDocument();
    });
  });
});
