import React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Users,
  UserPlus,
  UserMinus,
  Clock,
  MoreVertical,
  ArrowUpRight,
  ArrowDownLeft,
  ExternalLink,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { UnifiedConnection } from "../friendsLedger";
import { MONEY_TOLERANCE } from "../../balances/ledger";
import { PersonAvatar } from "@/components/person-avatar";
import { formatMoney } from "../../../lib/money";

interface FriendConnectionCardProps {
  connection: UnifiedConnection;
  onSettleUp: (conn: UnifiedConnection) => void;
  onAddFriend: (conn: UnifiedConnection) => void;
  onRemoveFriend: (conn: UnifiedConnection) => void;
  onCancelRequest?: (conn: UnifiedConnection) => void;
  isAddFriendPending?: boolean;
  isRemoveFriendPending?: boolean;
}

export const FriendConnectionCard: React.FC<FriendConnectionCardProps> = ({
  connection,
  onSettleUp,
  onAddFriend,
  onRemoveFriend,
  onCancelRequest,
  isAddFriendPending = false,
  isRemoveFriendPending = false,
}) => {
  const {
    userId,
    name,
    username,
    isFriend,
    isPendingOutgoing,
    balance,
    groups,
  } = connection;

  const navigate = useNavigate();
  const hasBalance = Math.abs(balance) > MONEY_TOLERANCE;
  const isOwed = balance > MONEY_TOLERANCE;
  const youOwe = balance < -MONEY_TOLERANCE;

  const topGroups = groups.slice(0, 2);
  const remainingGroupsCount = Math.max(0, groups.length - 2);
  const remainingGroupNames = groups.slice(2).map((g) => g.name).join(", ");

  const cardClasses = !isFriend
    ? "p-4 rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/30 dark:bg-orange-900/10 shadow-xs hover:shadow-sm transition-all"
    : "p-4 rounded-xl border border-border bg-card hover:border-border/80 shadow-xs hover:shadow-sm transition-all";

  return (
    <div className={cardClasses}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left: Avatar & Info */}
        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
          <Link
            to={`/friends/${userId}`}
            className="relative flex-shrink-0"
            tabIndex={-1}
            aria-hidden
          >
            <PersonAvatar
              name={name}
              className={`size-12 text-base ${
                isFriend
                  ? ""
                  : "bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-300"
              }`}
            />
            {!isFriend && (
              <div
                title="Temporary Friends"
                className="absolute -bottom-1 -right-1 bg-orange-500 text-white rounded-full p-0.5"
              >
                <Users size={12} />
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                to={`/friends/${userId}`}
                className="font-semibold text-foreground hover:underline truncate text-base"
              >
                {name}
              </Link>

              {!isFriend && (
                <Badge
                  variant="outline"
                  className="font-medium bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800/50"
                >
                  Temporary Friends
                </Badge>
              )}
            </div>

            <p className="text-sm text-muted-foreground truncate">
              @{username}
            </p>

            {/* Net Balance indicator */}
            <div className="flex items-center gap-1.5 text-sm pt-0.5">
              {isOwed && (
                <span className="flex items-center gap-1 font-semibold text-positive">
                  <ArrowDownLeft size={15} />
                  Owes you {formatMoney(balance)}
                </span>
              )}
              {youOwe && (
                <span className="flex items-center gap-1 font-semibold text-negative">
                  <ArrowUpRight size={15} />
                  You owe {formatMoney(-balance)}
                </span>
              )}
              {!hasBalance && (
                <span className="text-muted-foreground font-medium">
                  Settled up
                </span>
              )}
            </div>

            {/* Shared Groups Breakdown Badges */}
            {groups.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                {topGroups.map((g) => (
                  <Badge
                    key={g.id}
                    variant="secondary"
                    className="font-normal text-muted-foreground"
                  >
                    {g.name}
                  </Badge>
                ))}
                {remainingGroupsCount > 0 && (
                  <Badge
                    variant="outline"
                    title={`Also in: ${remainingGroupNames}`}
                    className="cursor-help text-muted-foreground"
                  >
                    +{remainingGroupsCount} more
                  </Badge>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center justify-end gap-2 flex-shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50">
          {/* Settle Up Action */}
          {hasBalance && (
            <Button
              size="sm"
              variant={youOwe ? "default" : "outline"}
              onClick={() => onSettleUp(connection)}
            >
              Settle up
            </Button>
          )}

          {/* Non-friend add/cancel friend CTA */}
          {!isFriend && (
            <>
              {isPendingOutgoing ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-negative"
                  onClick={() => onCancelRequest?.(connection)}
                  disabled={isAddFriendPending}
                >
                  <Clock size={14} />
                  <span>Cancel Request</span>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="border-orange-200 dark:border-orange-800/50 text-foreground"
                  onClick={() => onAddFriend(connection)}
                  disabled={isAddFriendPending}
                >
                  <UserPlus size={14} className="text-orange-600 dark:text-orange-400" />
                  <span>Add Friend</span>
                </Button>
              )}
            </>
          )}

          {/* Confirmed friend: 3-dot dropdown menu containing View Details and Remove Friend */}
          {isFriend && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
                aria-label="More options"
              >
                <MoreVertical size={16} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  onClick={() => navigate(`/friends/${userId}`)}
                  className="flex items-center gap-2 cursor-pointer"
                >
                  <ExternalLink size={14} />
                  <span>View Details</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onRemoveFriend(connection)}
                  disabled={isRemoveFriendPending}
                  variant="destructive"
                  title="Remove Friend"
                  className="flex items-center gap-2 cursor-pointer"
                >
                  <UserMinus size={14} />
                  <span>Remove Friend</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </div>
  );
};
