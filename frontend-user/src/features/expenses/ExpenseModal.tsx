import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { expenseService } from "./expenseService";
import { categoryService } from "./categoryService";
import { orderedMemberIds, useExpenseForm } from "./expenseFormEngine";
import { bindInvalidations, invalidations, queryKeys } from "../../lib/queryKeys";
import { CURRENCY_SYMBOL, formatMoney } from "../../lib/money";
import type { Group } from "../../types/group";
import type {
  CreateExpenseRequest,
  SplitType,
  UpdateExpenseRequest,
  Expense,
} from "../../types/expense";
import { useAuthStore } from "../../store/authStore";
import { useDisplayNames } from "../../hooks/useDisplayName";

const SPLIT_TYPES: SplitType[] = ["EQUAL", "EXACT", "PERCENTAGE", "SHARES", "ADJUSTMENT"];

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The group the expense belongs to, or the one to start with when there is a choice. */
  group: Group;
  /** Offers a group picker. Leave out where the page already fixes the group. */
  groupChoices?: Group[];
  expense?: Expense;
  onSaved?: (groupId: number) => void;
}

const ExpenseModal = ({
  isOpen,
  onClose,
  group: initialGroup,
  groupChoices = [],
  expense,
  onSaved,
}: ExpenseModalProps) => {
  const isEditing = !!expense;
  const currentUserId = Number(useAuthStore((state) => state.user)?.id ?? 0);
  const invalidate = bindInvalidations(useQueryClient());

  const [groupId, setGroupId] = useState(initialGroup.id);
  const group = groupChoices.find((g) => g.id === groupId) ?? initialGroup;

  const form = useExpenseForm({ group, currentUserId, expense });

  const memberIds = useMemo(
    () => orderedMemberIds(group, currentUserId),
    [group, currentUserId],
  );
  const memberNames = useDisplayNames(memberIds);
  const nameOf = (userId: number) =>
    userId === currentUserId ? "You" : (memberNames[userId] ?? `User ${userId}`);

  const { data: categories } = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: categoryService.getCategories,
    enabled: isOpen,
  });
  const category = categories?.find((c) => c.id === form.state.categoryId);

  const handleSaved = (message: string) => {
    invalidations.moneyChanged(invalidate);
    toast.success(message);
    onSaved?.(group.id);
    onClose();
  };

  const createMutation = useMutation({
    mutationFn: (data: CreateExpenseRequest) =>
      expenseService.createExpense(group.id, data),
    // Name the group only when it was a choice, as a check that it was the right one.
    onSuccess: () =>
      handleSaved(groupChoices.length > 1 ? `Added to ${group.name}` : "Expense added"),
  });

  const updateMutation = useMutation({
    mutationFn: (data: UpdateExpenseRequest) =>
      expenseService.updateExpense(group.id, expense!.id, data),
    onSuccess: () => handleSaved("Expense updated"),
  });

  const handleGroupChange = (nextId: number) => {
    const next = groupChoices.find((g) => g.id === nextId);
    if (!next) return;
    setGroupId(next.id);
    form.changeGroup(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.isReadyToSubmit) return;

    if (isEditing) {
      updateMutation.mutate(form.getUpdatePayload());
    } else {
      createMutation.mutate(form.getCreatePayload());
    }
  };

  const { splitType, selectedMembers } = form.state;
  const isPending = createMutation.isPending || updateMutation.isPending;
  const isError = createMutation.isError || updateMutation.isError;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">
            {isEditing ? "Edit expense" : "Add new expense"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {groupChoices.length > 1 && (
            <Field>
              <FieldLabel htmlFor="group">Group</FieldLabel>
              <Select
                value={group.id.toString()}
                onValueChange={(val) => handleGroupChange(Number(val))}
              >
                <SelectTrigger id="group" className="w-full">
                  <SelectValue>{group.name}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {groupChoices.map((g) => (
                    <SelectItem key={g.id} value={g.id.toString()}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          <div className="grid grid-cols-[1fr_8rem] gap-4 sm:grid-cols-[1fr_10rem]">
            <Field>
              <FieldLabel htmlFor="description">Description</FieldLabel>
              <Input
                id="description"
                value={form.state.description}
                onChange={(e) => form.setDescription(e.target.value)}
                placeholder="e.g. Dinner, groceries"
                autoFocus
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="amount">Amount ({CURRENCY_SYMBOL})</FieldLabel>
              <Input
                id="amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.state.amount}
                onChange={(e) => form.setAmount(e.target.value)}
                placeholder="0.00"
                className="font-semibold tabular-nums"
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="paidBy">Paid by</FieldLabel>
              <Select
                value={form.state.paidBy.toString()}
                onValueChange={(val) => form.setPaidBy(parseInt(val || "0"))}
              >
                <SelectTrigger id="paidBy" className="w-full">
                  <SelectValue placeholder="Select payer">{nameOf(form.state.paidBy)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {memberIds.map((userId) => (
                    <SelectItem key={userId} value={userId.toString()}>
                      {nameOf(userId)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel htmlFor="date">Date</FieldLabel>
              <Input
                id="date"
                type="date"
                value={form.state.expenseDate}
                onChange={(e) => form.setExpenseDate(e.target.value)}
                required
              />
            </Field>

            <Field className="col-span-2 sm:col-span-1">
              <FieldLabel htmlFor="category">Category</FieldLabel>
              <Select
                value={form.state.categoryId?.toString() || ""}
                onValueChange={(val) => form.setCategoryId(val ? parseInt(val) : undefined)}
              >
                <SelectTrigger id="category" className="w-full">
                  <SelectValue>
                    {category ? `${category.icon ?? ""} ${category.name}`.trim() : "None"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {categories?.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id.toString()}>
                      {`${cat.icon ?? ""} ${cat.name}`.trim()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="space-y-2">
            <span id="split-type-label" className="text-sm font-medium text-foreground">
              How to split it
            </span>
            <RadioGroup
              value={splitType}
              onValueChange={(val) => form.setSplitType(val as SplitType)}
              aria-labelledby="split-type-label"
              className="flex flex-wrap gap-1.5"
            >
              {SPLIT_TYPES.map((type) => (
                <label
                  key={type}
                  htmlFor={`split-type-${type}`}
                  className={`flex cursor-pointer items-center gap-2 rounded-full border py-1.5 pr-3 pl-2 text-sm transition-colors ${
                    splitType === type
                      ? "border-brand/50 bg-brand/10 text-foreground"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <RadioGroupItem value={type} id={`split-type-${type}`} />
                  {form.formatters.splitTypeLabel(type)}
                </label>
              ))}
            </RadioGroup>
            <p className="text-sm text-muted-foreground">
              {form.formatters.splitTypeHint(splitType)}
            </p>
          </div>

          <div>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {memberIds.map((userId) => {
                const isSelected = selectedMembers.includes(userId);
                const share = form.shares[userId];
                return (
                  <li key={userId} className="flex min-h-11 items-center gap-3 px-3 py-1.5">
                    <Checkbox
                      id={`member-${userId}`}
                      checked={isSelected}
                      onCheckedChange={() => form.toggleMember(userId)}
                    />
                    <label
                      htmlFor={`member-${userId}`}
                      className="min-w-0 flex-1 cursor-pointer truncate py-1 text-sm text-foreground select-none"
                    >
                      {nameOf(userId)}
                    </label>
                    {splitType !== "EQUAL" && isSelected && (
                      <span className="flex items-center gap-1 text-sm text-muted-foreground">
                        {form.formatters.unitPrefix(splitType)}
                        <Input
                          id={`split-value-${userId}`}
                          type="number"
                          inputMode="decimal"
                          step={splitType === "SHARES" ? "1" : "0.01"}
                          value={form.state.splitValues[userId] || ""}
                          onChange={(e) => form.setSplitValue(userId, e.target.value)}
                          placeholder={form.formatters.placeholder(splitType)}
                          aria-label={`${memberNames[userId] ?? `User ${userId}`} split value`}
                          className="w-20 text-right tabular-nums"
                        />
                        {form.formatters.unitSuffix(splitType)}
                      </span>
                    )}
                    {isSelected && splitType !== "EXACT" && share !== undefined && (
                      <span className="min-w-16 text-right text-sm font-medium tabular-nums">
                        {formatMoney(share)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div aria-live="polite" className="mt-2 min-h-5 text-sm">
              {selectedMembers.length === 0 ? (
                <p className="flex items-center gap-1.5 text-negative">
                  <AlertCircle size={14} aria-hidden />
                  Select at least one member to split with.
                </p>
              ) : (
                splitType !== "EQUAL" &&
                form.state.amount && (
                  <p
                    className={`flex flex-wrap justify-between gap-x-3 ${
                      form.validation.isValid ? "text-positive" : "text-warning"
                    }`}
                  >
                    <span>{form.validation.message}</span>
                    {form.validation.error && <span>{form.validation.error}</span>}
                  </p>
                )
              )}
            </div>
          </div>

          {isError && (
            <p role="alert" className="rounded-lg bg-negative/10 p-3 text-sm text-negative">
              {isEditing
                ? "Your changes were not saved. Please try again."
                : "The expense was not saved. Please try again."}
            </p>
          )}

          {isEditing && expense?.lastModifiedBy && (
            <p className="text-sm text-muted-foreground">
              Last modified by {memberNames[expense.lastModifiedBy] ?? `User ${expense.lastModifiedBy}`}
            </p>
          )}

          <div className="sticky -bottom-4 -mx-4 -mb-4 flex justify-end gap-3 border-t border-border bg-popover p-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !form.isReadyToSubmit}>
              {isPending && <Loader2 className="animate-spin" aria-hidden />}
              {isEditing ? "Save changes" : "Add expense"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ExpenseModal;
