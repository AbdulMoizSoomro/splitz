import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MONEY_TOLERANCE } from "./ledger";
import { recordPayment } from "./settlement";
import { usePaymentRecorder } from "./usePaymentRecorder";
import { CURRENCY_SYMBOL, formatMoney } from "../../lib/money";
import { bindInvalidations, invalidations } from "../../lib/queryKeys";

interface RecordPaymentDialogProps {
  groupId: number;
  currentUserId: number;
  /** The debt being paid. One side of it is the current user. */
  debt: { from: number; to: number; amount: number };
  /** The other person's name. */
  otherName: string;
  onClose: () => void;
}

/** Records a payment inside a group, by whichever side made or received it. */
export function RecordPaymentDialog({
  groupId,
  currentUserId,
  debt,
  otherName,
  onClose,
}: RecordPaymentDialogProps) {
  const [amount, setAmount] = useState(debt.amount.toFixed(2));
  const invalidate = bindInvalidations(useQueryClient());
  const isPayer = debt.from === currentUserId;
  const numAmount = parseFloat(amount) || 0;

  const paymentRecorder = usePaymentRecorder();
  const mutation = useMutation({
    mutationFn: () =>
      recordPayment(paymentRecorder, {
        payerId: debt.from,
        payeeId: debt.to,
        amount: numAmount,
        groupId,
      }),
    onSuccess: () => {
      invalidations.moneyChanged(invalidate);
      toast.success("Payment recorded", {
        description: isPayer ? `${otherName} can now confirm that it arrived.` : undefined,
      });
      onClose();
    },
    onError: () => toast.error("The payment was not saved. Please try again."),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">Record payment</DialogTitle>
          <DialogDescription>
            {isPayer ? `You paid ${otherName}.` : `${otherName} paid you.`} Splitz only keeps the
            record; it does not move any money.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field>
            <FieldLabel htmlFor="payment-amount">Amount ({CURRENCY_SYMBOL})</FieldLabel>
            <Input
              id="payment-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-11 text-lg font-semibold tabular-nums pointer-coarse:h-12 md:text-lg"
              required
            />
          </Field>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {numAmount > debt.amount + MONEY_TOLERANCE
              ? `That is more than the ${formatMoney(debt.amount)} that is open. The rest will show as owed back.`
              : `${formatMoney(debt.amount)} is open. Enter less if only part of it was paid.`}
          </p>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending || numAmount <= 0}>
              {mutation.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Record payment
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
