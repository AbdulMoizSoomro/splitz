import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NewExpenseDialog } from "./NewExpenseDialog";
import { expenseService } from "./expenseService";
import { groupService } from "../groups/groupService";
import { useAuthStore } from "../../store/authStore";
import type { Expense } from "../../types/expense";
import type { Group } from "../../types/group";

vi.mock("./expenseService");
vi.mock("./categoryService", () => ({
  categoryService: { getCategories: vi.fn().mockResolvedValue([]) },
}));
vi.mock("../groups/groupService");
vi.mock("../users/friendService", () => ({
  friendService: { getFriends: vi.fn().mockResolvedValue([]) },
}));
vi.mock("../users/userService", () => ({
  userService: { getUser: vi.fn().mockResolvedValue(undefined) },
}));

const group = (id: number, name: string, userIds: number[]) =>
  ({
    id,
    name,
    createdBy: 1,
    members: userIds.map((userId) => ({ id: userId, userId, role: "MEMBER", joinedAt: "" })),
  }) as Group;

function renderAt(path: string, onClose = vi.fn()) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <NewExpenseDialog onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onClose;
}

const groupField = () => document.querySelector<HTMLSelectElement>("select#group");

describe("NewExpenseDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({ user: { id: "1", username: "ana", email: "ana@example.com" } });
    vi.mocked(groupService.getGroups).mockResolvedValue([
      group(1, "Flat", [1, 2]),
      group(2, "Trip", [1, 3]),
    ]);
    vi.mocked(expenseService.createExpense).mockResolvedValue({ id: 1 } as Expense);
  });

  it("starts with the group whose page is open", async () => {
    renderAt("/groups/2");
    await screen.findByText(/add new expense/i);
    expect(groupField()).toHaveValue("2");
  });

  it("saves to the group that was picked, keeps what was typed, and starts there next time", async () => {
    const onClose = renderAt("/");
    fireEvent.change(await screen.findByLabelText(/description/i), { target: { value: "Taxi" } });
    fireEvent.change(screen.getByLabelText(/amount/i), { target: { value: "12" } });
    fireEvent.change(groupField()!, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /add expense/i }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [groupId, payload] = vi.mocked(expenseService.createExpense).mock.calls[0];
    expect(groupId).toBe(2);
    expect(payload).toMatchObject({ description: "Taxi", amount: 12, paidBy: 1 });
    expect(payload.splits.map((split) => split.userId)).toEqual([1, 3]);

    renderAt("/friends");
    await waitFor(() => expect(groupField()).toHaveValue("2"));
  });

  it("asks for a group first when there is none", async () => {
    vi.mocked(groupService.getGroups).mockResolvedValue([]);
    renderAt("/");
    expect(await screen.findByText(/create new group/i)).toBeInTheDocument();
    expect(screen.getByText(/expenses belong to a group/i)).toBeInTheDocument();
  });

  it("offers to try again when the groups could not be loaded", async () => {
    vi.mocked(groupService.getGroups).mockRejectedValue(new Error("offline"));
    renderAt("/");
    expect(await screen.findByText(/couldn't load your groups/i)).toBeInTheDocument();
    expect(screen.queryByText(/create new group/i)).not.toBeInTheDocument();
  });
});
