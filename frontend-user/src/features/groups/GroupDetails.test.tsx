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
import type { Group } from "../../types/group";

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
    vi.mocked(groupService.getGroup).mockResolvedValue(mockGroup);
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
    const dropdownTrigger = screen.getByLabelText("Manage role");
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

  it("blocks owner from leaving multi-member group without transferring ownership", async () => {
    const multiMemberGroup: Group = {
      ...mockGroup,
      createdBy: 1,
      members: [
        { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01T10:00:00Z" },
        { id: 2, userId: 2, role: "MEMBER", joinedAt: "2025-01-01T10:00:00Z" },
      ],
    };
    vi.mocked(groupService.getGroup).mockResolvedValue(multiMemberGroup);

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
          /must transfer ownership to another member before leaving/i,
        ),
      ).toBeInTheDocument();
      expect(
        within(modal).getByRole("button", { name: /^leave group$/i }),
      ).toBeDisabled();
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
    const dropdownTrigger = await screen.findByLabelText("Manage role");
    fireEvent.click(dropdownTrigger);

    const demoteButton = await screen.findByText("Demote to Member");
    fireEvent.click(demoteButton);

    await waitFor(() => {
      expect(screen.getByText("Confirm Self-Demotion")).toBeInTheDocument();
    });
  });
});
