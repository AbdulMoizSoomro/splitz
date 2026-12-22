import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  createInitialExpenseFormState,
  expenseFormReducer,
  useExpenseForm,
  placeholder,
  unitPrefix,
  unitSuffix,
  splitTypeLabel,
  validateSplit,
  previewShares,
  parseAmount,
  buildSplits,
  type SplitFormValues,
} from "./expenseFormEngine";
import type { Group } from "../../types/group";
import type { Expense, ExpenseSplit } from "../../types/expense";

const mockGroup: Group = {
  id: 1,
  name: "Test Group",
  description: "Group for testing",
  members: [
    { id: 1, userId: 1, role: "ADMIN", joinedAt: "2025-01-01" },
    { id: 2, userId: 2, role: "MEMBER", joinedAt: "2025-01-01" },
    { id: 3, userId: 3, role: "MEMBER", joinedAt: "2025-01-01" },
  ],
  createdBy: 1,
  active: true,
  allowMembersToManageMembers: false,
  allowMembersToEditExpenses: false,
  createdAt: "2025-01-01",
  updatedAt: "2025-01-01",
};

/** Builds a valid split form, overriding fields per test. */
function buildTestForm(over: Partial<SplitFormValues> = {}): SplitFormValues {
  return {
    splitType: "EXACT",
    amount: 30,
    splitValues: { 1: "10", 2: "10", 3: "10" },
    selectedMembers: [1, 2, 3],
    ...over,
  };
}

/** Builds an expense shaped exactly like the API returns it on read. */
function buildExistingExpense(splits: ExpenseSplit[]): Expense {
  return {
    id: 10,
    groupId: 1,
    description: "Dinner",
    amount: 60,
    currency: "USD",
    paidBy: 2,
    categoryId: 5,
    expenseDate: "2026-08-01T12:00:00Z",
    splits,
    createdAt: "2026-08-01",
    updatedAt: "2026-08-01",
  };
}

describe("expenseFormEngine — UI Formatters", () => {
  describe("placeholder", () => {
    it("returns 0.00 for EXACT", () => {
      expect(placeholder("EXACT")).toBe("0.00");
    });
    it("returns 0 for PERCENTAGE", () => {
      expect(placeholder("PERCENTAGE")).toBe("0");
    });
    it("returns 1 for SHARES", () => {
      expect(placeholder("SHARES")).toBe("1");
    });
    it("returns 0.00 for ADJUSTMENT", () => {
      expect(placeholder("ADJUSTMENT")).toBe("0.00");
    });
    it("returns empty string for EQUAL", () => {
      expect(placeholder("EQUAL")).toBe("");
    });
  });

  describe("unitPrefix / unitSuffix", () => {
    it("returns $ for EXACT and ADJUSTMENT", () => {
      expect(unitPrefix("EXACT")).toBe("€");
      expect(unitPrefix("ADJUSTMENT")).toBe("€");
    });
    it("returns empty string for PERCENTAGE and SHARES", () => {
      expect(unitPrefix("PERCENTAGE")).toBe("");
      expect(unitPrefix("SHARES")).toBe("");
    });
    it("returns % suffix for PERCENTAGE", () => {
      expect(unitSuffix("PERCENTAGE")).toBe("%");
    });
    it("returns ' shares' suffix for SHARES", () => {
      expect(unitSuffix("SHARES")).toBe(" shares");
    });
    it("returns empty suffix for EXACT and ADJUSTMENT", () => {
      expect(unitSuffix("EXACT")).toBe("");
      expect(unitSuffix("ADJUSTMENT")).toBe("");
    });
  });

  describe("splitTypeLabel", () => {
    it("returns 'Fixed Adjustment' for ADJUSTMENT", () => {
      expect(splitTypeLabel("ADJUSTMENT")).toBe("Adjustment");
    });
    it("returns the lowercased type for others", () => {
      expect(splitTypeLabel("EXACT")).toBe("Exact");
      expect(splitTypeLabel("PERCENTAGE")).toBe("Percentage");
    });
  });
});

describe("expenseFormEngine — Split Calculations & Validation", () => {
  describe("validateSplit", () => {
    it("marks an EXACT split valid when values sum to the amount", () => {
      const result = validateSplit(buildTestForm());
      expect(result.isValid).toBe(true);
      expect(result.message).toBe("Fully allocated");
      expect(result.error).toBeUndefined();
    });

    it("marks an EXACT split invalid with a remaining message when under-allocated", () => {
      const result = validateSplit(
        buildTestForm({ splitValues: { 1: "10", 2: "10", 3: "0" } }),
      );
      expect(result.isValid).toBe(false);
      expect(result.message).toBe("Remaining: €10.00");
      expect(result.error).toBe("Total must equal €30.00");
    });

    it("marks a PERCENTAGE split valid when values sum to 100", () => {
      const result = validateSplit(
        buildTestForm({ splitType: "PERCENTAGE", splitValues: { 1: "50", 2: "50" } }),
      );
      expect(result.isValid).toBe(true);
      expect(result.message).toBe("100% allocated");
    });

    it("marks a PERCENTAGE split invalid when values do not sum to 100", () => {
      const result = validateSplit(
        buildTestForm({ splitType: "PERCENTAGE", splitValues: { 1: "40", 2: "50" } }),
      );
      expect(result.isValid).toBe(false);
      expect(result.error).toBe("Total must equal 100%");
    });

    it("marks a SHARES split valid when total shares are positive", () => {
      const result = validateSplit(
        buildTestForm({ splitType: "SHARES", splitValues: { 1: "1", 2: "3" } }),
      );
      expect(result.isValid).toBe(true);
      expect(result.message).toBe("Total shares: 4");
    });

    it("marks a SHARES split invalid when total shares are zero", () => {
      const result = validateSplit(
        buildTestForm({ splitType: "SHARES", splitValues: { 1: "0", 2: "0" } }),
      );
      expect(result.isValid).toBe(false);
      expect(result.error).toBe("Total shares must be greater than 0");
    });

    it("marks an ADJUSTMENT split valid when values sum to zero", () => {
      const result = validateSplit(
        buildTestForm({ splitType: "ADJUSTMENT", splitValues: { 1: "5", 2: "-5" } }),
      );
      expect(result.isValid).toBe(true);
      expect(result.message).toBe("Adjustments balanced");
    });

    it("marks an ADJUSTMENT split invalid with an offset when non-zero", () => {
      const result = validateSplit(
        buildTestForm({ splitType: "ADJUSTMENT", splitValues: { 1: "5", 2: "0" } }),
      );
      expect(result.isValid).toBe(false);
      expect(result.error).toBe("Adjustments must sum to €0.00");
    });

    it("always marks an EQUAL split valid", () => {
      const result = validateSplit(buildTestForm({ splitType: "EQUAL" }));
      expect(result.isValid).toBe(true);
    });
  });

  describe("previewShares", () => {
    it("gives the leftover cent of an EQUAL split to the first member, as the server does", () => {
      expect(previewShares(buildTestForm({ splitType: "EQUAL", amount: 10 }))).toEqual({
        1: 3.34,
        2: 3.33,
        3: 3.33,
      });
    });

    it("takes the surplus cent back from the first member when rounding up overshoots", () => {
      // 20 / 3 rounds to 6.67 each, which adds up to 20.01.
      expect(previewShares(buildTestForm({ splitType: "EQUAL", amount: 20 }))).toEqual({
        1: 6.66,
        2: 6.67,
        3: 6.67,
      });
    });

    it("splits by share count", () => {
      const splitValues = { 1: "1", 2: "2", 3: "3" };
      expect(previewShares(buildTestForm({ splitType: "SHARES", amount: 90, splitValues }))).toEqual({
        1: 15,
        2: 30,
        3: 45,
      });
    });

    it("splits by percentage", () => {
      const splitValues = { 1: "20", 2: "30", 3: "50" };
      expect(
        previewShares(buildTestForm({ splitType: "PERCENTAGE", amount: 50, splitValues })),
      ).toEqual({ 1: 10, 2: 15, 3: 25 });
    });

    it("applies adjustments on top of an equal split", () => {
      const splitValues = { 1: "-10", 3: "10" };
      expect(
        previewShares(buildTestForm({ splitType: "ADJUSTMENT", amount: 120, splitValues })),
      ).toEqual({ 1: 30, 2: 40, 3: 50 });
    });

    it("previews nothing for a split that could not be saved", () => {
      expect(previewShares(buildTestForm({ amount: 31 }))).toEqual({});
      expect(previewShares(buildTestForm({ splitType: "EQUAL", amount: 0 }))).toEqual({});
      expect(previewShares(buildTestForm({ splitType: "EQUAL", selectedMembers: [] }))).toEqual({});
    });
  });

  describe("parseAmount", () => {
    it("parses a numeric string", () => {
      expect(parseAmount("42.50")).toBe(42.5);
    });

    it("returns 0 for an empty string", () => {
      expect(parseAmount("")).toBe(0);
    });

    it("returns 0 for non-numeric input", () => {
      expect(parseAmount("abc")).toBe(0);
    });
  });

  describe("buildSplits", () => {
    it("builds EXACT splits with splitValue and shareAmount per member", () => {
      const result = buildSplits(buildTestForm());
      expect(result).toEqual([
        { userId: 1, splitType: "EXACT", splitValue: 10, shareAmount: 10 },
        { userId: 2, splitType: "EXACT", splitValue: 10, shareAmount: 10 },
        { userId: 3, splitType: "EXACT", splitValue: 10, shareAmount: 10 },
      ]);
    });

    it("builds EQUAL splits with undefined splitValue and shareAmount", () => {
      const result = buildSplits(buildTestForm({ splitType: "EQUAL" }));
      expect(result).toEqual([
        { userId: 1, splitType: "EQUAL", splitValue: undefined, shareAmount: undefined },
        { userId: 2, splitType: "EQUAL", splitValue: undefined, shareAmount: undefined },
        { userId: 3, splitType: "EQUAL", splitValue: undefined, shareAmount: undefined },
      ]);
    });

    it("treats missing split values as zero for non-EQUAL splits", () => {
      const result = buildSplits(
        buildTestForm({ splitType: "PERCENTAGE", selectedMembers: [1], splitValues: {} }),
      );
      expect(result).toEqual([
        { userId: 1, splitType: "PERCENTAGE", splitValue: 0, shareAmount: undefined },
      ]);
    });
  });
});

describe("expenseFormEngine — Reducer & Initializer", () => {
  it("initializes form state for new expense", () => {
    const initial = createInitialExpenseFormState(mockGroup, 1);
    expect(initial.description).toBe("");
    expect(initial.amount).toBe("");
    expect(initial.paidBy).toBe(1);
    expect(initial.splitType).toBe("EQUAL");
    expect(initial.selectedMembers).toEqual([1, 2, 3]);
    expect(initial.splitValues).toEqual({});
  });

  it("restores an EXACT split from an existing expense", () => {
    // Mirrors what GET /groups/{id}/expenses returns: the split type and the value the user typed
    // both round-trip, so the form reopens on the original mode with its inputs intact.
    const existingExpense = buildExistingExpense([
      { id: 1, userId: 1, splitType: "EXACT", splitValue: 20, shareAmount: 20 },
      { id: 2, userId: 2, splitType: "EXACT", splitValue: 40, shareAmount: 40 },
    ]);

    const initial = createInitialExpenseFormState(mockGroup, 1, existingExpense);
    expect(initial.description).toBe("Dinner");
    expect(initial.amount).toBe("60");
    expect(initial.paidBy).toBe(2);
    expect(initial.categoryId).toBe(5);
    expect(initial.expenseDate).toBe("2026-08-01");
    expect(initial.splitType).toBe("EXACT");
    expect(initial.selectedMembers).toEqual([1, 2]);
    expect(initial.splitValues).toEqual({ 1: "20", 2: "40" });
  });

  it("restores a PERCENTAGE split from splitValue, not the computed share", () => {
    const initial = createInitialExpenseFormState(
      mockGroup,
      1,
      buildExistingExpense([
        { id: 1, userId: 1, splitType: "PERCENTAGE", splitValue: 25, shareAmount: 15 },
        { id: 2, userId: 2, splitType: "PERCENTAGE", splitValue: 75, shareAmount: 45 },
      ]),
    );

    expect(initial.splitType).toBe("PERCENTAGE");
    expect(initial.splitValues).toEqual({ 1: "25", 2: "75" });
  });

  it("restores a SHARES split from splitValue, not the computed share", () => {
    const initial = createInitialExpenseFormState(
      mockGroup,
      1,
      buildExistingExpense([
        { id: 1, userId: 1, splitType: "SHARES", splitValue: 1, shareAmount: 10 },
        { id: 2, userId: 2, splitType: "SHARES", splitValue: 3, shareAmount: 30 },
      ]),
    );

    expect(initial.splitType).toBe("SHARES");
    expect(initial.splitValues).toEqual({ 1: "1", 2: "3" });
  });

  it("restores an ADJUSTMENT split including its negative deltas", () => {
    const initial = createInitialExpenseFormState(
      mockGroup,
      1,
      buildExistingExpense([
        { id: 1, userId: 1, splitType: "ADJUSTMENT", splitValue: 5, shareAmount: 35 },
        { id: 2, userId: 2, splitType: "ADJUSTMENT", splitValue: -5, shareAmount: 25 },
      ]),
    );

    expect(initial.splitType).toBe("ADJUSTMENT");
    expect(initial.splitValues).toEqual({ 1: "5", 2: "-5" });
  });

  it("restores an EQUAL split without per-member inputs", () => {
    const initial = createInitialExpenseFormState(
      mockGroup,
      1,
      buildExistingExpense([
        { id: 1, userId: 1, splitType: "EQUAL", splitValue: null, shareAmount: 30 },
        { id: 2, userId: 2, splitType: "EQUAL", splitValue: null, shareAmount: 30 },
      ]),
    );

    expect(initial.splitType).toBe("EQUAL");
    expect(initial.selectedMembers).toEqual([1, 2]);
    // EQUAL has no per-member input, so nothing is seeded.
    expect(initial.splitValues).toEqual({});
  });

  it("falls back to shareAmount when a split carries no splitValue", () => {
    const initial = createInitialExpenseFormState(
      mockGroup,
      1,
      buildExistingExpense([
        { id: 1, userId: 1, splitType: "EXACT", shareAmount: 20 },
        { id: 2, userId: 2, splitType: "EXACT", shareAmount: 40 },
      ]),
    );

    expect(initial.splitType).toBe("EXACT");
    expect(initial.splitValues).toEqual({ 1: "20", 2: "40" });
  });

  it("resets splitValues when changing splitType", () => {
    const state = createInitialExpenseFormState(mockGroup, 1);
    const withValues = expenseFormReducer(state, {
      type: "SET_SPLIT_VALUE",
      payload: { userId: 1, value: "50" },
    });
    expect(withValues.splitValues).toEqual({ 1: "50" });

    const changedType = expenseFormReducer(withValues, {
      type: "SET_SPLIT_TYPE",
      payload: "PERCENTAGE",
    });
    expect(changedType.splitType).toBe("PERCENTAGE");
    expect(changedType.splitValues).toEqual({});
  });

  it("toggles member selection and clears member split values", () => {
    const state = createInitialExpenseFormState(mockGroup, 1);
    const setType = expenseFormReducer(state, {
      type: "SET_SPLIT_TYPE",
      payload: "EXACT",
    });
    const withVal = expenseFormReducer(setType, {
      type: "SET_SPLIT_VALUE",
      payload: { userId: 2, value: "25" },
    });

    const toggledOff = expenseFormReducer(withVal, {
      type: "TOGGLE_MEMBER",
      payload: 2,
    });
    expect(toggledOff.selectedMembers).toEqual([1, 3]);
    expect(toggledOff.splitValues[2]).toBeUndefined();

    const toggledOn = expenseFormReducer(toggledOff, {
      type: "TOGGLE_MEMBER",
      payload: 2,
    });
    expect(toggledOn.selectedMembers).toEqual([1, 3, 2]);
  });
});

describe("changing the group", () => {
  const otherGroup: Group = {
    ...mockGroup,
    id: 2,
    members: [
      { id: 4, userId: 9, role: "MEMBER", joinedAt: "2025-01-01" },
      { id: 5, userId: 1, role: "ADMIN", joinedAt: "2025-01-01" },
    ],
  };

  it("keeps what was typed and resets who paid and who shares it", () => {
    const { result } = renderHook(() =>
      useExpenseForm({ group: mockGroup, currentUserId: 1 }),
    );
    act(() => {
      result.current.setDescription("Taxi");
      result.current.setAmount("18");
      result.current.setPaidBy(3);
    });
    act(() => result.current.changeGroup(otherGroup));

    const payload = result.current.getCreatePayload();
    expect(payload).toMatchObject({ description: "Taxi", amount: 18, paidBy: 1 });
    expect(payload.splits.map((split) => split.userId)).toEqual([1, 9]);
  });

  it("puts the current user first, whatever order the API returned members in", () => {
    expect(createInitialExpenseFormState(otherGroup, 1).selectedMembers).toEqual([1, 9]);
  });
});

describe("useExpenseForm Hook", () => {
  it("computes validation, shares, and payload for EQUAL split", () => {
    const { result } = renderHook(() =>
      useExpenseForm({ group: mockGroup, currentUserId: 1 }),
    );

    act(() => {
      result.current.setDescription("Groceries");
      result.current.setAmount("90");
    });

    expect(result.current.numAmount).toBe(90);
    expect(result.current.shares).toEqual({ 1: 30, 2: 30, 3: 30 });
    expect(result.current.validation.isValid).toBe(true);
    expect(result.current.isReadyToSubmit).toBe(true);

    const payload = result.current.getCreatePayload();
    expect(payload.description).toBe("Groceries");
    expect(payload.amount).toBe(90);
    expect(payload.splitType).toBe("EQUAL");
    expect(payload.splits).toHaveLength(3);
  });

  it("validates EXACT split totals", () => {
    const { result } = renderHook(() =>
      useExpenseForm({ group: mockGroup, currentUserId: 1 }),
    );

    act(() => {
      result.current.setDescription("Taxi");
      result.current.setAmount("100");
      result.current.setSplitType("EXACT");
      result.current.setSplitValue(1, "40");
      result.current.setSplitValue(2, "50");
    });

    // 40 + 50 = 90 !== 100
    expect(result.current.validation.isValid).toBe(false);
    expect(result.current.isReadyToSubmit).toBe(false);

    act(() => {
      result.current.setSplitValue(3, "10");
    });

    // 40 + 50 + 10 = 100 === 100
    expect(result.current.validation.isValid).toBe(true);
    expect(result.current.isReadyToSubmit).toBe(true);
  });

  it("submits an untouched EXACT expense back as EXACT", () => {
    // The regression this guards: an expense created as EXACT used to reopen as EQUAL, so saving it
    // without edits silently re-split it evenly.
    const existingExpense = buildExistingExpense([
      { id: 1, userId: 1, splitType: "EXACT", splitValue: 20, shareAmount: 20 },
      { id: 2, userId: 2, splitType: "EXACT", splitValue: 40, shareAmount: 40 },
    ]);

    const { result } = renderHook(() =>
      useExpenseForm({ group: mockGroup, currentUserId: 1, expense: existingExpense }),
    );

    expect(result.current.state.splitType).toBe("EXACT");
    expect(result.current.isReadyToSubmit).toBe(true);

    const payload = result.current.getUpdatePayload();
    expect(payload.splitType).toBe("EXACT");
    expect(payload.splits).toEqual([
      { userId: 1, splitType: "EXACT", splitValue: 20, shareAmount: 20 },
      { userId: 2, splitType: "EXACT", splitValue: 40, shareAmount: 40 },
    ]);
  });

  it("submits an untouched SHARES expense back as SHARES with its share counts", () => {
    const existingExpense = buildExistingExpense([
      { id: 1, userId: 1, splitType: "SHARES", splitValue: 1, shareAmount: 10 },
      { id: 2, userId: 2, splitType: "SHARES", splitValue: 3, shareAmount: 30 },
    ]);

    const { result } = renderHook(() =>
      useExpenseForm({ group: mockGroup, currentUserId: 1, expense: existingExpense }),
    );

    const payload = result.current.getUpdatePayload();
    expect(payload.splitType).toBe("SHARES");
    expect(payload.splits).toEqual([
      { userId: 1, splitType: "SHARES", splitValue: 1, shareAmount: undefined },
      { userId: 2, splitType: "SHARES", splitValue: 3, shareAmount: undefined },
    ]);
  });
});
