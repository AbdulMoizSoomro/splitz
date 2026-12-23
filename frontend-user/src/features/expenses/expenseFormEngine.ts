import { useReducer, useMemo, useCallback } from "react";
import { todayIso } from "../../lib/dates";
import { CURRENCY_SYMBOL, formatMoney, formatSignedMoney } from "../../lib/money";
import type { Group } from "../../types/group";
import type {
  Expense,
  SplitType,
  SplitRequest,
  CreateExpenseRequest,
  UpdateExpenseRequest,
} from "../../types/expense";

// --- Form & Calculation Interfaces ---

export interface SplitFormValues {
  splitType: SplitType;
  /** Parsed numeric amount. */
  amount: number;
  /** Per-member split values, keyed by userId, still in string form. */
  splitValues: Record<number, string>;
  selectedMembers: number[];
}

export interface ValidationResult {
  isValid: boolean;
  message?: string;
  error?: string;
}

interface SplitFormat {
  placeholder: string;
  prefix: string;
  suffix: string;
  label: string;
  /** One line saying what the numbers next to each person mean. */
  hint: string;
}

// --- UI Formatters & Presentation Specs ---

const FORMAT: Record<SplitType, SplitFormat> = {
  EQUAL: {
    placeholder: "",
    prefix: "",
    suffix: "",
    label: "Equal",
    hint: "Everyone selected pays the same.",
  },
  EXACT: {
    placeholder: "0.00",
    prefix: CURRENCY_SYMBOL,
    suffix: "",
    label: "Exact",
    hint: "Enter what each person owes.",
  },
  PERCENTAGE: {
    placeholder: "0",
    prefix: "",
    suffix: "%",
    label: "Percentage",
    hint: "Enter each person's part of the total. It has to add up to 100%.",
  },
  SHARES: {
    placeholder: "1",
    prefix: "",
    suffix: " shares",
    label: "Shares",
    hint: "Two shares pay twice as much as one. Useful for couples or longer stays.",
  },
  ADJUSTMENT: {
    placeholder: "0.00",
    prefix: CURRENCY_SYMBOL,
    suffix: "",
    label: "Adjustment",
    hint: "Start from an equal split, then add or take away per person. The changes have to cancel out.",
  },
};

export function placeholder(splitType: SplitType): string {
  return FORMAT[splitType].placeholder;
}

export function unitPrefix(splitType: SplitType): string {
  return FORMAT[splitType].prefix;
}

export function unitSuffix(splitType: SplitType): string {
  return FORMAT[splitType].suffix;
}

export function splitTypeLabel(splitType: SplitType): string {
  return FORMAT[splitType].label;
}

export function splitTypeHint(splitType: SplitType): string {
  return FORMAT[splitType].hint;
}

// --- Math & Split Calculations ---

/** Coerces a raw input string to a number, treating empty/non-numeric as 0. */
export function parseAmount(amount: string): number {
  return parseFloat(amount) || 0;
}

function totalSplitValue(splitValues: Record<number, string>): number {
  return Object.values(splitValues).reduce(
    (sum, val) => sum + parseAmount(val),
    0,
  );
}

export function validateSplit(form: SplitFormValues): ValidationResult {
  const { splitType, amount } = form;
  const total = totalSplitValue(form.splitValues);

  switch (splitType) {
    case "EQUAL":
      return { isValid: true };
    case "EXACT": {
      const isExactValid = Math.abs(total - amount) < 0.01;
      return {
        isValid: isExactValid,
        message: isExactValid
          ? "Fully allocated"
          : total > amount
            ? `Over by ${formatMoney(total - amount)}`
            : `Remaining: ${formatMoney(amount - total)}`,
        error:
          !isExactValid && amount > 0
            ? `Total must equal ${formatMoney(amount)}`
            : undefined,
      };
    }
    case "PERCENTAGE": {
      const isPercentValid = Math.abs(total - 100) < 0.01;
      return {
        isValid: isPercentValid,
        message: isPercentValid
          ? "100% allocated"
          : `Total: ${total.toFixed(1)}%`,
        error: !isPercentValid ? "Total must equal 100%" : undefined,
      };
    }
    case "SHARES": {
      const hasShares = total > 0;
      return {
        isValid: hasShares,
        message: `Total shares: ${total}`,
        error: !hasShares ? "Total shares must be greater than 0" : undefined,
      };
    }
    case "ADJUSTMENT": {
      const isAdjValid = Math.abs(total) < 0.01;
      return {
        isValid: isAdjValid,
        message: isAdjValid
          ? "Adjustments balanced"
          : `Off by ${formatSignedMoney(total)}`,
        error: !isAdjValid ? `Adjustments must sum to ${formatMoney(0)}` : undefined,
      };
    }
    default:
      return { isValid: true };
  }
}

/**
 * What each selected member will be charged, worked out the way the server does it: every share is
 * rounded to the cent and the leftover cents go to the first member. Empty while the split is not
 * valid, so the form never previews an amount that would not be saved.
 *
 * Works in whole cents, and in ten-thousandths for typed percentages and share counts, so floating
 * point cannot move a result across a rounding boundary.
 */
export function previewShares(form: SplitFormValues): Record<number, number> {
  const { amount, selectedMembers, splitType, splitValues } = form;
  if (amount <= 0 || selectedMembers.length === 0 || !validateSplit(form).isValid) {
    return {};
  }

  const totalCents = Math.round(amount * 100);
  const scaled = (userId: number, scale: number) =>
    Math.round(parseAmount(splitValues[userId] ?? "") * scale);
  const equalCents = Math.round(totalCents / selectedMembers.length);
  const allShares = selectedMembers.reduce((sum, id) => sum + scaled(id, 10_000), 0);

  const centsFor = (userId: number): number => {
    switch (splitType) {
      case "EQUAL":
        return equalCents;
      case "EXACT":
        return scaled(userId, 100);
      case "PERCENTAGE":
        return Math.round((totalCents * scaled(userId, 10_000)) / 1_000_000);
      case "SHARES":
        return Math.round((totalCents * scaled(userId, 10_000)) / allShares);
      case "ADJUSTMENT":
        return equalCents + scaled(userId, 100);
    }
  };

  const cents = selectedMembers.map(centsFor);
  if (splitType !== "EXACT") {
    cents[0] += totalCents - cents.reduce((sum, c) => sum + c, 0);
  }
  return Object.fromEntries(selectedMembers.map((id, i) => [id, cents[i] / 100]));
}

export function buildSplits(form: SplitFormValues): SplitRequest[] {
  const { selectedMembers, splitType, splitValues } = form;
  return selectedMembers.map((userId) => ({
    userId,
    splitType,
    splitValue:
      splitType !== "EQUAL"
        ? parseAmount(splitValues[userId] || "0")
        : undefined,
    shareAmount:
      splitType === "EXACT"
        ? parseAmount(splitValues[userId] || "0")
        : undefined,
  }));
}

// --- Form State & Reducer ---

export interface ExpenseFormState {
  description: string;
  amount: string;
  paidBy: number;
  categoryId: number | undefined;
  expenseDate: string;
  selectedMembers: number[];
  splitType: SplitType;
  splitValues: Record<number, string>;
}

export type ExpenseFormAction =
  | { type: "SET_DESCRIPTION"; payload: string }
  | { type: "SET_AMOUNT"; payload: string }
  | { type: "SET_PAID_BY"; payload: number }
  | { type: "SET_CATEGORY_ID"; payload: number | undefined }
  | { type: "SET_EXPENSE_DATE"; payload: string }
  | { type: "SET_SPLIT_TYPE"; payload: SplitType }
  | { type: "TOGGLE_MEMBER"; payload: number }
  | { type: "SET_SPLIT_VALUE"; payload: { userId: number; value: string } }
  | { type: "CHANGE_GROUP"; payload: { group: Group; currentUserId: number } }
  | {
      type: "RESET_FORM";
      payload: { group: Group; currentUserId: number; expense?: Expense };
    };

/**
 * Everyone in the group, the current user first. The API returns members in no particular order,
 * and the first person selected takes the odd cent, so without this it would land on someone else
 * each time.
 */
export function orderedMemberIds(group: Group, currentUserId: number): number[] {
  return group.members
    .map((member) => member.userId)
    .sort((a, b) => Number(b === currentUserId) - Number(a === currentUserId) || a - b);
}

/**
 * Creates the initial state for an expense form.
 */
export function createInitialExpenseFormState(
  group: Group,
  currentUserId: number,
  expense?: Expense,
): ExpenseFormState {
  if (expense) {
    // Every split carries the type it was written with, so the first one names the expense's mode.
    // Seed the inputs from `splitValue` (what the user originally typed); fall back to the computed
    // `shareAmount` when a split has no value of its own, as EQUAL splits do.
    const splitType: SplitType = expense.splits?.[0]?.splitType ?? "EQUAL";

    const splitsMap: Record<number, string> = {};
    expense.splits?.forEach((s) => {
      splitsMap[s.userId] = (s.splitValue ?? s.shareAmount).toString();
    });

    return {
      description: expense.description || "",
      amount: expense.amount?.toString() || "",
      paidBy: expense.paidBy || currentUserId,
      categoryId: expense.categoryId,
      expenseDate:
        expense.expenseDate?.split("T")[0] || todayIso(),
      selectedMembers:
        expense.splits?.map((s) => s.userId) || orderedMemberIds(group, currentUserId),
      splitType,
      splitValues: splitType !== "EQUAL" ? splitsMap : {},
    };
  }

  return {
    description: "",
    amount: "",
    paidBy: currentUserId,
    categoryId: undefined,
    expenseDate: todayIso(),
    selectedMembers: orderedMemberIds(group, currentUserId),
    splitType: "EQUAL",
    splitValues: {},
  };
}

/**
 * Pure reducer managing atomic state transitions for the expense form.
 */
export function expenseFormReducer(
  state: ExpenseFormState,
  action: ExpenseFormAction,
): ExpenseFormState {
  switch (action.type) {
    case "SET_DESCRIPTION":
      return { ...state, description: action.payload };
    case "SET_AMOUNT":
      return { ...state, amount: action.payload };
    case "SET_PAID_BY":
      return { ...state, paidBy: action.payload };
    case "SET_CATEGORY_ID":
      return { ...state, categoryId: action.payload };
    case "SET_EXPENSE_DATE":
      return { ...state, expenseDate: action.payload };
    case "SET_SPLIT_TYPE":
      return {
        ...state,
        splitType: action.payload,
        splitValues: {}, // Clear split values on split mode change
      };
    case "TOGGLE_MEMBER": {
      const userId = action.payload;
      const isSelected = state.selectedMembers.includes(userId);
      const nextMembers = isSelected
        ? state.selectedMembers.filter((id) => id !== userId)
        : [...state.selectedMembers, userId];

      const nextValues = { ...state.splitValues };
      if (isSelected && state.splitType !== "EQUAL") {
        delete nextValues[userId];
      }

      return {
        ...state,
        selectedMembers: nextMembers,
        splitValues: nextValues,
      };
    }
    case "SET_SPLIT_VALUE":
      return {
        ...state,
        splitValues: {
          ...state.splitValues,
          [action.payload.userId]: action.payload.value,
        },
      };
    case "CHANGE_GROUP": {
      // What was typed about the expense stays; who paid and who shares it only make sense within
      // one group.
      const { paidBy, selectedMembers, splitValues } = createInitialExpenseFormState(
        action.payload.group,
        action.payload.currentUserId,
      );
      return { ...state, paidBy, selectedMembers, splitValues };
    }
    case "RESET_FORM":
      return createInitialExpenseFormState(
        action.payload.group,
        action.payload.currentUserId,
        action.payload.expense,
      );
    default:
      return state;
  }
}

/**
 * Deep Expense Form Engine Hook.
 * Encapsulates form inputs, split mode state, validation, and request payload assembly.
 */
export function useExpenseForm(params: {
  group: Group;
  currentUserId: number;
  expense?: Expense;
}) {
  const { group, currentUserId, expense } = params;

  const [state, dispatch] = useReducer(
    expenseFormReducer,
    { group, currentUserId, expense },
    (init) =>
      createInitialExpenseFormState(
        init.group,
        init.currentUserId,
        init.expense,
      ),
  );

  const numAmount = useMemo(() => parseAmount(state.amount), [state.amount]);

  const splitFormValues: SplitFormValues = useMemo(
    () => ({
      splitType: state.splitType,
      amount: numAmount,
      splitValues: state.splitValues,
      selectedMembers: state.selectedMembers,
    }),
    [state.splitType, numAmount, state.splitValues, state.selectedMembers],
  );

  const validation: ValidationResult = useMemo(
    () => validateSplit(splitFormValues),
    [splitFormValues],
  );

  const shares = useMemo(
    () => previewShares(splitFormValues),
    [splitFormValues],
  );

  const isReadyToSubmit = useMemo(
    () =>
      Boolean(state.description.trim()) &&
      numAmount > 0 &&
      state.selectedMembers.length > 0 &&
      validation.isValid,
    [
      state.description,
      numAmount,
      state.selectedMembers.length,
      validation.isValid,
    ],
  );

  const getCreatePayload = useCallback((): CreateExpenseRequest => {
    return {
      description: state.description,
      amount: numAmount,
      paidBy: state.paidBy,
      categoryId: state.categoryId,
      expenseDate: state.expenseDate,
      splitType: state.splitType,
      splits: buildSplits(splitFormValues),
    };
  }, [state, numAmount, splitFormValues]);

  const getUpdatePayload = useCallback((): UpdateExpenseRequest => {
    return {
      description: state.description,
      amount: numAmount,
      paidBy: state.paidBy,
      categoryId: state.categoryId,
      expenseDate: state.expenseDate,
      splitType: state.splitType,
      splits: buildSplits(splitFormValues),
    };
  }, [state, numAmount, splitFormValues]);

  return {
    state,
    numAmount,
    validation,
    shares,
    isReadyToSubmit,

    // Action dispatchers
    setDescription: (val: string) =>
      dispatch({ type: "SET_DESCRIPTION", payload: val }),
    setAmount: (val: string) =>
      dispatch({ type: "SET_AMOUNT", payload: val }),
    setPaidBy: (val: number) =>
      dispatch({ type: "SET_PAID_BY", payload: val }),
    setCategoryId: (val: number | undefined) =>
      dispatch({ type: "SET_CATEGORY_ID", payload: val }),
    setExpenseDate: (val: string) =>
      dispatch({ type: "SET_EXPENSE_DATE", payload: val }),
    setSplitType: (val: SplitType) =>
      dispatch({ type: "SET_SPLIT_TYPE", payload: val }),
    toggleMember: (userId: number) =>
      dispatch({ type: "TOGGLE_MEMBER", payload: userId }),
    setSplitValue: (userId: number, value: string) =>
      dispatch({ type: "SET_SPLIT_VALUE", payload: { userId, value } }),
    changeGroup: (next: Group) =>
      dispatch({ type: "CHANGE_GROUP", payload: { group: next, currentUserId } }),
    resetForm: () =>
      dispatch({
        type: "RESET_FORM",
        payload: { group, currentUserId, expense },
      }),

    getCreatePayload,
    getUpdatePayload,

    // UI Formatting Helpers
    formatters: {
      placeholder,
      unitPrefix,
      unitSuffix,
      splitTypeLabel,
      splitTypeHint,
    },
  };
}
