import { useEffect, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RouteFallback } from "../../components/layout/RouteFallback";
import { LoadError } from "@/components/load-error";
import { isAxiosError } from "../../lib/axios";
import { queryKeys } from "../../lib/queryKeys";
import { useAuthStore, type SessionUser } from "../../store/authStore";
import { authService } from "../auth/authService";
import type { AuthRouteState } from "../auth/authRouteState";
import { inviteService } from "./inviteService";

/** 404: no such link. 410: a link that no longer works. Any other failure may pass. */
const refusal = (error: unknown) => {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  return status === 404 || status === 410 ? status : null;
};

const Page = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-svh flex-col items-center justify-center p-4">{children}</div>
);

const Message = ({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description: ReactNode;
  children: ReactNode;
}) => (
  <Page>
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-center text-2xl font-bold break-words">
          <h1>{title}</h1>
        </CardTitle>
        <CardDescription className="text-center">{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  </Page>
);

const Invitation = ({ token, user }: { token: string; user: SessionUser | null }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const preview = useQuery({
    queryKey: queryKeys.invitePreview(token),
    queryFn: () => inviteService.previewInvite(token),
    retry: (failures, error) => !refusal(error) && failures < 2,
  });
  const join = useMutation({
    mutationFn: () => inviteService.acceptInvite(token),
    onSuccess: (group) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.groups() });
      toast.success(`You joined ${group.name}`);
      navigate(`/groups/${group.id}`, { replace: true });
    },
    onError: (error) => {
      // The link stopped working while the page was open: asking again makes the page say so.
      if (refusal(error)) void preview.refetch();
      else toast.error("Couldn't join the group. Please try again.");
    },
  });

  const refused = refusal(preview.error);
  if (refused) {
    return (
      <Message
        title={refused === 404 ? "This invite link isn't valid" : "This invite link no longer works"}
        description={
          refused === 404
            ? "Check that you copied the whole link, or ask for a new one."
            : "It has expired or was turned off. Ask someone in the group for a new one."
        }
      >
        <Link to="/" className={buttonVariants({ variant: "outline" })}>
          Go to Splitz
        </Link>
      </Message>
    );
  }
  if (preview.isPending) return <RouteFallback />;
  if (!preview.data) {
    return (
      <Page>
        <LoadError what="this invite" onRetry={() => void preview.refetch()} />
      </Page>
    );
  }

  const { groupName, invitedBy, joinedGroupId } = preview.data;
  if (joinedGroupId) return <Navigate to={`/groups/${joinedGroupId}`} replace />;

  const returnHere: AuthRouteState = { returnTo: `/join/${encodeURIComponent(token)}` };
  return (
    <Message
      title={`Join ${groupName}`}
      description={`${
        invitedBy ? `${invitedBy} invited you` : "You are invited"
      } to share expenses in this group on Splitz.`}
    >
      {user ? (
        <>
          <Button onClick={() => join.mutate()} disabled={join.isPending}>
            {join.isPending ? "Joining..." : "Join group"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            You are signed in as <span className="font-medium">@{user.username}</span>.
          </p>
        </>
      ) : (
        <>
          <Link to="/register" state={returnHere} className={buttonVariants()}>
            Create an account
          </Link>
          <Link to="/login" state={returnHere} className={buttonVariants({ variant: "outline" })}>
            I have an account
          </Link>
        </>
      )}
    </Message>
  );
};

/**
 * Where an invite link leads. It is open to signed-out visitors, so unlike the pages behind
 * `ProtectedRoute` it has to ask for the session itself. Joining always takes a click: opening a
 * link must not put anyone into a group.
 */
const JoinGroupPage = () => {
  const { token = "" } = useParams<{ token: string }>();
  const { status, user } = useAuthStore();

  useEffect(() => {
    if (status === "unknown") void authService.restoreSession();
  }, [status]);

  if (status === "unknown") return <RouteFallback />;
  // Keyed on the user because the answer depends on who asks, and another tab can change that.
  return <Invitation key={user?.id ?? "signed-out"} token={token} user={user} />;
};

export default JoinGroupPage;
