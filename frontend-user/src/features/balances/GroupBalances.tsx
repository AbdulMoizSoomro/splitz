import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/load-error";
import { settlementService } from "./settlementService";
import { balanceInGroup } from "./ledger";
import { confirmPayment, isGlobalPayment } from "./settlement";
import { groupService } from "../groups/groupService";
import { useAuthStore } from "../../store/authStore";
import type { Debt } from "../../types/group";
import { formatMoney } from "../../lib/money";
import { bindInvalidations, invalidations, queryKeys } from "../../lib/queryKeys";
import { GroupDebtsCard } from "./GroupDebtsCard";
import { RecordPaymentDialog } from "./RecordPaymentDialog";
import { SimplificationSettingsCard } from "./SimplificationSettingsCard";

interface GroupBalancesProps {
  groupId: number;
  memberNames: Record<number, string>;
}

const GroupBalances = ({ groupId, memberNames }: GroupBalancesProps) => {
  const { user } = useAuthStore();
  const currentUserId = Number(user?.id);
  const invalidate = bindInvalidations(useQueryClient());
  const [debtToPay, setDebtToPay] = useState<Debt | null>(null);

  const { data: group } = useQuery({
    queryKey: queryKeys.group(groupId),
    queryFn: () => groupService.getGroup(groupId),
  });

  const { data: balances, isLoading, isLoadingError, refetch } = useQuery({
    queryKey: queryKeys.groupBalances(groupId),
    queryFn: () => groupService.getBalances(groupId),
  });

  const { data: settlements, isLoading: isLoadingSettlements } = useQuery({
    queryKey: queryKeys.groupSettlements(groupId),
    queryFn: () => settlementService.getSettlementsByGroup(groupId),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: number) => confirmPayment(settlementService, id),
    onSuccess: () => {
      invalidations.moneyChanged(invalidate);
      toast.success("Payment confirmed");
    },
    onError: () => toast.error("Couldn't confirm the payment. Please try again."),
  });

  if (isLoading || isLoadingSettlements) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="animate-spin text-brand" />
      </div>
    );
  }

  if (isLoadingError) {
    return <LoadError what="this group's balances" onRetry={() => void refetch()} />;
  }

  const isOwner = group?.createdBy === currentUserId;
  const currentMember = group?.members?.find((m) => m.userId === currentUserId);
  const isAdminOrOwner = isOwner || currentMember?.role === "ADMIN";
  const nameOf = (userId: number) => memberNames[userId] ?? `User ${userId}`;

  const unconfirmed = (settlements ?? []).filter(
    (s) => s.status === "MARKED_PAID" && !isGlobalPayment(s),
  );
  const incoming = unconfirmed.filter((s) => s.payeeId === currentUserId);
  const outgoing = unconfirmed.filter((s) => s.payerId === currentUserId);
  const otherPerson = debtToPay?.from === currentUserId ? debtToPay.to : debtToPay?.from;

  return (
    <div className="space-y-6">
      {incoming.length + outgoing.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Clock aria-hidden className="size-4.5 text-warning" />
              Unconfirmed payments
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="-my-3 divide-y divide-border">
              {incoming.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">
                      {nameOf(s.payerId)} paid you {formatMoney(s.amount)}
                    </p>
                    <p className="text-muted-foreground">Waiting for your confirmation</p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => confirmMutation.mutate(s.id)}
                    disabled={confirmMutation.isPending}
                  >
                    Confirm receipt
                  </Button>
                </li>
              ))}
              {outgoing.map((s) => (
                <li key={s.id} className="py-3">
                  <p className="font-medium">
                    You paid {nameOf(s.payeeId)} {formatMoney(s.amount)}
                  </p>
                  <p className="text-muted-foreground">
                    Waiting for confirmation. It already counts toward your balance.
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <GroupDebtsCard
        groupId={groupId}
        currentUserId={currentUserId}
        debts={balances?.simplifiedDebts ?? []}
        currentUserBalance={balanceInGroup(balances?.balances ?? [], currentUserId)}
        memberNames={memberNames}
        onRecordPayment={setDebtToPay}
      />

      <SimplificationSettingsCard
        groupId={groupId}
        isAdminOrOwner={isAdminOrOwner}
        currentUserId={currentUserId}
      />

      {debtToPay && otherPerson !== undefined && (
        <RecordPaymentDialog
          groupId={groupId}
          currentUserId={currentUserId}
          debt={debtToPay}
          otherName={nameOf(otherPerson)}
          onClose={() => setDebtToPay(null)}
        />
      )}
    </div>
  );
};

export default GroupBalances;
