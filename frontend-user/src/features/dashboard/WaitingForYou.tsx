import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { activityService } from "../activity/activityService";
import { confirmPayment } from "../balances/settlement";
import { settlementService } from "../balances/settlementService";
import FriendRequestItem from "../users/FriendRequestItem";
import { friendService } from "../users/friendService";
import { useDisplayNames } from "../../hooks/useDisplayName";
import { formatDay } from "../../lib/dates";
import { formatMoney } from "../../lib/money";
import { bindInvalidations, invalidations, queryKeys } from "../../lib/queryKeys";
import { useAuthStore } from "../../store/authStore";

/** Payments to confirm and friend requests to answer: what other people are waiting on you for. */
export function WaitingForYou() {
  const currentUserId = Number(useAuthStore((state) => state.user)?.id);
  const invalidate = bindInvalidations(useQueryClient());

  const { data: activity } = useQuery({
    queryKey: queryKeys.globalActivity(),
    queryFn: activityService.getGlobalActivity,
  });
  const { data: requests = [] } = useQuery({
    queryKey: queryKeys.friendRequests(currentUserId, "INCOMING"),
    queryFn: () => friendService.getFriendRequests(currentUserId, "INCOMING"),
    enabled: !!currentUserId,
  });

  const payments = useMemo(
    () =>
      (activity?.settlements ?? []).filter(
        (payment) => payment.payeeId === currentUserId && payment.status === "MARKED_PAID",
      ),
    [activity, currentUserId],
  );
  const payerIds = useMemo(() => payments.map((payment) => payment.payerId), [payments]);
  const names = useDisplayNames(payerIds);

  const confirmMutation = useMutation({
    mutationFn: (id: number) => confirmPayment(settlementService, id),
    onSuccess: () => {
      invalidations.moneyChanged(invalidate);
      toast.success("Payment confirmed");
    },
    onError: () => toast.error("Couldn't confirm the payment. Please try again."),
  });

  if (payments.length === 0 && requests.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Clock aria-hidden className="size-4.5 text-warning" />
          Waiting for you
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {payments.map((payment) => (
          <div
            key={payment.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
          >
            <p className="text-sm">
              <span className="font-medium">{names[payment.payerId]}</span> paid you{" "}
              <span className="font-medium">{formatMoney(payment.amount)}</span> on{" "}
              {formatDay(payment.createdAt)}. Did you get it?
            </p>
            <Button
              size="sm"
              onClick={() => confirmMutation.mutate(payment.id)}
              disabled={confirmMutation.isPending}
            >
              Confirm receipt
            </Button>
          </div>
        ))}
        {requests.map((request) => (
          <FriendRequestItem key={request.id} request={request} />
        ))}
      </CardContent>
    </Card>
  );
}
