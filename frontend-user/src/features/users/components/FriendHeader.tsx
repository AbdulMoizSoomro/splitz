import { ArrowLeft, UserPlus, UserMinus } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { PersonAvatar } from "@/components/person-avatar";
import type { User } from "../../../types/user";

interface FriendHeaderProps {
  friend: User;
  hasLoadedStatus: boolean;
  isConfirmedFriend: boolean;
  isPendingOutgoing: boolean;
  onOpenAddFriendModal: () => void;
  onOpenCancelRequestModal: () => void;
}

export function FriendHeader({
  friend,
  hasLoadedStatus,
  isConfirmedFriend,
  isPendingOutgoing,
  onOpenAddFriendModal,
  onOpenCancelRequestModal,
}: FriendHeaderProps) {
  const name = `${friend.firstName} ${friend.lastName ?? ""}`.trim();

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Link
        to="/friends"
        aria-label="Back to friends"
        className={buttonVariants({ variant: "ghost", size: "icon" })}
      >
        <ArrowLeft aria-hidden />
      </Link>
      <PersonAvatar name={name} className="size-14 text-xl" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-bold text-foreground">{name}</h1>
        <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
          <span>@{friend.username}</span>
          {friend.email && <span className="break-all">{friend.email}</span>}
        </p>
      </div>
      {hasLoadedStatus && !isConfirmedFriend && (
        isPendingOutgoing ? (
          <Button variant="outline" onClick={onOpenCancelRequestModal}>
            <UserMinus aria-hidden />
            Cancel request
          </Button>
        ) : (
          <Button variant="outline" onClick={onOpenAddFriendModal}>
            <UserPlus aria-hidden />
            Add friend
          </Button>
        )
      )}
    </div>
  );
}
