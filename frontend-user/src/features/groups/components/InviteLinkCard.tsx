import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDay } from "../../../lib/dates";
import { queryKeys } from "../../../lib/queryKeys";
import { inviteService } from "../inviteService";
import { CopyInviteLink } from "./CopyInviteLink";

/** Invite links for those who may add members: make one, and turn off the ones that still work. */
export function InviteLinkCard({ groupId }: { groupId: number }) {
  const queryClient = useQueryClient();
  const [timesTurnedOff, setTimesTurnedOff] = useState(0);
  const { data: live = [], isError } = useQuery({
    queryKey: queryKeys.groupInvites(groupId),
    queryFn: () => inviteService.getLiveInvites(groupId),
  });
  const turnOff = useMutation({
    mutationFn: () => inviteService.turnOffInvites(groupId),
    onSuccess: () => {
      setTimesTurnedOff((times) => times + 1);
      queryClient.setQueryData(queryKeys.groupInvites(groupId), []);
      toast.success("Invite links turned off");
    },
    onError: () => {
      toast.error("Couldn't turn off the invite links");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Invite people</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Anyone with the link can join for 7 days and see every expense in this group.
        </p>
        {/* A new key after turning links off, so the link on screen goes away with them. */}
        <CopyInviteLink key={timesTurnedOff} groupId={groupId} />
        {(live.length > 0 || isError) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">
              {isError
                ? "Couldn't check which links still work."
                : `${live.length === 1 ? "1 link works" : `${live.length} links work`} right now, until ${formatDay(live[0].expiresAt)}${live.length === 1 ? "" : " at the latest"}.`}
            </p>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => turnOff.mutate()}
              disabled={turnOff.isPending}
            >
              {live.length === 1 ? "Turn off link" : "Turn off all links"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
