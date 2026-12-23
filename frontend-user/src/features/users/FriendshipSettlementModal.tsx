import React, { useState } from "react";
import { Loader2, ChevronDown, ChevronUp, AlertCircle } from "lucide-react";
import { AxiosError } from "axios";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { friendService } from "./friendService";
import type { CreateSettlementRequest } from "../balances/settlementService";
import { isGroupRefusal, usePaymentRecorder } from "../balances/usePaymentRecorder";
import { MONEY_TOLERANCE } from "../balances/ledger";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidations, bindInvalidations, queryKeys } from "../../lib/queryKeys";
import { CURRENCY_SYMBOL, formatMoney } from "../../lib/money";
import { useAuthStore } from "../../store/authStore";
import type { User } from "../../types/user";

import {
  autoAllocateSettlement,
  validateSettlementAllocation,
  buildSettlementPayload,
} from "./interpersonal";

interface FriendshipSettlementModalProps {
  isOpen: boolean;
  onClose: () => void;
  friend: Pick<User, "id" | "firstName">;
  /** What is open between the two: negative when the current user owes the friend. */
  suggestedAmount: number;
}

const FriendshipSettlementModal: React.FC<FriendshipSettlementModalProps> = ({
  isOpen,
  onClose,
  friend,
  suggestedAmount,
}) => {
  const currentUserId = Number(useAuthStore((state) => state.user)?.id);
  const [amount, setAmount] = useState(
    Math.abs(suggestedAmount) > MONEY_TOLERANCE
      ? Math.abs(suggestedAmount).toFixed(2)
      : "",
  );
  const [type, setType] = useState<"PAY" | "RECEIVE">(
    suggestedAmount < 0 ? "PAY" : "RECEIVE",
  );
  const [isAllocating, setIsAllocating] = useState(false);
  const [typedAllocations, setAllocations] = useState<Record<number, string>>({});

  const invalidate = bindInvalidations(useQueryClient());

  const { data: balanceData } = useQuery({
    queryKey: queryKeys.friendBalance(currentUserId, friend.id),
    queryFn: () => friendService.getNetBalance(currentUserId, friend.id),
    enabled: isOpen,
  });

  const sharedGroups = balanceData?.groupBalances ?? [];
  // A group can be deleted while this is open. Its amount must not linger where nobody can see it.
  const allocations = Object.fromEntries(
    Object.entries(typedAllocations).filter(([groupId]) =>
      sharedGroups.some((group) => group.groupId === Number(groupId)),
    ),
  );
  const numAmount = parseFloat(amount) || 0;

  const { totalAllocated, isValid: isAllocationValid } = validateSettlementAllocation({
    amount: numAmount,
    isAllocating,
    allocations,
  });

  const toggleAllocating = () => {
    if (!isAllocating) {
      // Start from what would have happened automatically, so there is something to adjust.
      const suggested = autoAllocateSettlement({
        amount: numAmount,
        type,
        groupBalances: sharedGroups,
      });
      setAllocations(
        Object.fromEntries(
          Object.entries(suggested).map(([groupId, value]) => [groupId, value.toFixed(2)]),
        ),
      );
    }
    setIsAllocating(!isAllocating);
  };

  const paymentRecorder = usePaymentRecorder();
  const createMutation = useMutation({
    // Identify the attempt by what was entered, never by what the balances make of it: those can
    // change after a lost response, and a new key could then save the same payment twice.
    mutationFn: (data: CreateSettlementRequest) =>
      paymentRecorder.createSettlement(
        data,
        JSON.stringify({
          currentUserId,
          friendId: friend.id,
          amount,
          type,
          isAllocating,
          typedAllocations,
        }),
      ),
    onSuccess: () => {
      invalidations.moneyChanged(invalidate);
      toast.success("Settlement recorded successfully", {
        description:
          type === "PAY" ? `${friend.firstName} can now confirm that it arrived.` : undefined,
      });
      onClose();
    },
    onError: (error: Error | AxiosError) => {
      if (isGroupRefusal(error)) invalidations.moneyChanged(invalidate);
      const message =
        error instanceof AxiosError
          ? error.response?.data?.detail || error.response?.data?.message
          : error.message;
      toast.error(message || "The payment was not saved. Please try again.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(
      buildSettlementPayload({
        currentUserId,
        friendId: friend.id,
        type,
        amount: numAmount,
        isAllocating,
        allocations,
        sharedGroups,
      }),
    );
  };

  const directions = [
    { value: "PAY" as const, label: `I paid ${friend.firstName}` },
    { value: "RECEIVE" as const, label: `${friend.firstName} paid me` },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">
            Settle up with {friend.firstName}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div role="group" aria-label="Who paid" className="flex gap-1 rounded-lg bg-muted p-1">
            {directions.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={type === value}
                className={`min-h-9 flex-1 cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
                  type === value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setType(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <Field>
            <FieldLabel htmlFor="settlement-amount">Amount ({CURRENCY_SYMBOL})</FieldLabel>
            <Input
              id="settlement-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
              className="h-11 text-lg font-semibold tabular-nums pointer-coarse:h-12 md:text-lg"
            />
          </Field>

          {sharedGroups.length > 0 && (
            <div className="space-y-2">
              {!isAllocating && (
                <p className="text-sm text-muted-foreground">
                  This clears what is open between you in your shared groups first. Anything beyond
                  that counts toward your direct balance.
                </p>
              )}
              <div className="overflow-hidden rounded-lg border border-border">
                <button
                  type="button"
                  aria-expanded={isAllocating}
                  className="flex w-full cursor-pointer items-center justify-between p-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  onClick={toggleAllocating}
                >
                  Allocate to group debts myself
                  {isAllocating ? (
                    <ChevronUp size={18} aria-hidden />
                  ) : (
                    <ChevronDown size={18} aria-hidden />
                  )}
                </button>

                {isAllocating && (
                  <div className="space-y-3 border-t border-border p-3">
                    {sharedGroups.map((group) => (
                      <div key={group.groupId} className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{group.groupName}</p>
                          <p className="text-sm text-muted-foreground">
                            {group.balance < -MONEY_TOLERANCE
                              ? `You owe ${formatMoney(-group.balance)}`
                              : group.balance > MONEY_TOLERANCE
                                ? `Owes you ${formatMoney(group.balance)}`
                                : "Settled up"}
                          </p>
                        </div>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={allocations[group.groupId] || ""}
                          onChange={(e) =>
                            setAllocations((prev) => ({
                              ...prev,
                              [group.groupId]: e.target.value,
                            }))
                          }
                          className="w-28 text-right tabular-nums"
                          aria-label={`Allocate to ${group.groupName}`}
                        />
                      </div>
                    ))}

                    <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
                      <span className="font-medium">Allocated</span>
                      <span
                        className={`font-semibold tabular-nums ${isAllocationValid ? "text-positive" : "text-negative"}`}
                      >
                        {formatMoney(totalAllocated)} of {formatMoney(numAmount)}
                      </span>
                    </div>

                    {!isAllocationValid && (
                      <p className="flex items-start gap-2 text-sm text-muted-foreground">
                        <AlertCircle size={16} aria-hidden className="mt-0.5 shrink-0 text-negative" />
                        These have to add up to the full amount. To put part of it on your direct
                        balance, close this section and let Splitz allocate it.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={onClose} type="button">
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createMutation.isPending || numAmount <= 0 || !isAllocationValid}
            >
              {createMutation.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Save settlement
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default FriendshipSettlementModal;
