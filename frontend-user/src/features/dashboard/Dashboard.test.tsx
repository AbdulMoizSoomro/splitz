import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Dashboard from "./Dashboard";
import { activityService } from "../activity/activityService";
import { settlementService, type Settlement } from "../balances/settlementService";
import { groupService, type CounterpartyResponse } from "../groups/groupService";
import { friendService } from "../users/friendService";
import { userService } from "../users/userService";
import { useAuthStore } from "../../store/authStore";
import type { Group } from "../../types/group";
import type { User, UserBalanceResponse } from "../../types/user";

vi.mock("../activity/activityService");
vi.mock("../balances/settlementService");
vi.mock("../groups/groupService");
vi.mock("../users/friendService");
vi.mock("../users/userService");

const flat = { id: 7, name: "Flat 4B", members: [{ userId: 1 }, { userId: 2 }] } as Group;
const person = (userId: number, firstName: string, balance: number): CounterpartyResponse => ({
  userId,
  firstName,
  balance,
  groups: [],
});

function renderDashboard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: { id: "1", username: "ana", email: "ana@example.com" } });
    vi.mocked(groupService.getGroups).mockResolvedValue([flat]);
    vi.mocked(groupService.getUserBalances).mockResolvedValue({
      totalBalance: 0,
      groupBalances: [],
    } as unknown as UserBalanceResponse);
    vi.mocked(groupService.getCounterparties).mockResolvedValue([]);
    vi.mocked(friendService.getFriends).mockResolvedValue([]);
    vi.mocked(friendService.getFriendRequests).mockResolvedValue([]);
    vi.mocked(activityService.getGlobalActivity).mockResolvedValue({
      expenses: [],
      settlements: [],
    });
    vi.mocked(userService.getUser).mockResolvedValue({ id: 2, firstName: "Ben" } as User);
  });

  it("shows both directions, not only the difference, and the largest open balance first", async () => {
    vi.mocked(groupService.getCounterparties).mockResolvedValue([
      person(3, "Cleo", -44),
      person(2, "Ben", 100),
    ]);
    renderDashboard();

    expect(await screen.findByText("€100.00")).toBeInTheDocument();
    expect(screen.getByText("€44.00")).toBeInTheDocument();
    expect(screen.getByText("+€56.00")).toBeInTheDocument();
    const settleButtons = screen.getAllByRole("button", { name: /settle up with/i });
    expect(settleButtons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Settle up with Ben",
      "Settle up with Cleo",
    ]);
  });

  it("asks to confirm payments received, and not the ones the user sent", async () => {
    const payment = (id: number, payerId: number, payeeId: number) =>
      ({ id, payerId, payeeId, amount: 25, status: "MARKED_PAID", createdAt: "2026-12-20T10:00:00" }) as Settlement;
    vi.mocked(activityService.getGlobalActivity).mockResolvedValue({
      expenses: [],
      settlements: [payment(1, 2, 1), payment(2, 1, 2)],
    });
    renderDashboard();

    fireEvent.click(await screen.findByRole("button", { name: "Confirm receipt" }));
    await waitFor(() => expect(settlementService.confirmSettlement).toHaveBeenCalledWith(1));
  });

  it("walks a new user through the first step", async () => {
    vi.mocked(groupService.getGroups).mockResolvedValue([]);
    renderDashboard();
    expect(await screen.findByText("Welcome to Splitz")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create group" }));
    expect(await screen.findByLabelText(/group name/i)).toBeInTheDocument();
  });

  it("keeps what is on screen when only a refresh fails", async () => {
    vi.mocked(groupService.getCounterparties).mockResolvedValue([person(2, "Ben", 100)]);
    const queryClient = renderDashboard();
    expect(await screen.findByText("Owes you €100.00")).toBeInTheDocument();

    vi.mocked(groupService.getCounterparties).mockRejectedValue(new Error("offline"));
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ["counterparties"] });
      // React Query tells the screen about the failure in a later tick. Without waiting for that,
      // the assertions below would also pass when the error replaces the page.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(queryClient.getQueryState(["counterparties", 1])?.status).toBe("error");
    expect(screen.getByText("Owes you €100.00")).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load/i)).not.toBeInTheDocument();
  });

  it("reports a failed request instead of greeting the user as if they were new", async () => {
    vi.mocked(groupService.getGroups).mockRejectedValue(new Error("offline"));
    renderDashboard();
    expect(await screen.findByText("Couldn't load your balances")).toBeInTheDocument();
    expect(screen.queryByText("Welcome to Splitz")).not.toBeInTheDocument();

    vi.mocked(groupService.getGroups).mockResolvedValue([flat]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Flat 4B")).toBeInTheDocument();
  });
});
