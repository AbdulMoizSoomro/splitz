import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay } from "../../../lib/dates";
import { queryKeys } from "../../../lib/queryKeys";
import { inviteService } from "../inviteService";

async function copyLink(link: string) {
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Invite link copied");
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates an invite link and copies it. The link stays on screen afterwards, because a browser may
 * refuse to copy once a request has come between the click and the copying, and the server cannot
 * show the same link a second time.
 */
export function CopyInviteLink({ groupId }: { groupId: number }) {
  const field = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const createInvite = useMutation({
    mutationFn: async () => {
      const { token, expiresAt } = await inviteService.createInvite(groupId);
      return { link: `${window.location.origin}/join/${token}`, expiresAt };
    },
    onSuccess: async ({ link }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.groupInvites(groupId) });
      if (!(await copyLink(link))) toast.info("Your invite link is ready to copy");
    },
    onError: () => {
      toast.error("Couldn't create an invite link");
    },
  });

  if (!createInvite.data) {
    return (
      <Button
        variant="outline"
        onClick={() => createInvite.mutate()}
        disabled={createInvite.isPending}
      >
        <Link2 aria-hidden />
        {createInvite.isPending ? "Creating link..." : "Copy invite link"}
      </Button>
    );
  }

  const { link, expiresAt } = createInvite.data;
  return (
    <div className="w-full max-w-md space-y-2 text-left">
      <div className="flex gap-2">
        <Input
          ref={field}
          readOnly
          value={link}
          aria-label="Invite link"
          onFocus={(e) => e.target.select()}
        />
        <Button
          variant="outline"
          onClick={async () => {
            // Focusing selects the link, which leaves it one key press away from being copied.
            if (!(await copyLink(link))) field.current?.focus();
          }}
        >
          <Copy aria-hidden />
          Copy
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Anyone with this link can join until {formatDay(expiresAt)}.
      </p>
    </div>
  );
}
