import { Link, useLocation } from "react-router-dom";
import { Activity, Home, Plus, Users, UsersRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { isActivePath } from "@/lib/navigation";

function Tab({ url, label, icon: Icon }: { url: string; label: string; icon: LucideIcon }) {
  const { pathname } = useLocation();
  const isActive = isActivePath(pathname, url);
  return (
    <Link
      to={url}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium",
        isActive ? "text-brand" : "text-muted-foreground",
      )}
    >
      <Icon aria-hidden className="size-5" />
      {label}
    </Link>
  );
}

/** Phone navigation: the main pages within thumb reach, with adding an expense in the middle. */
export function BottomNav({ onNewExpense }: { onNewExpense: () => void }) {
  return (
    <nav
      aria-label="Main"
      className="flex h-16 shrink-0 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]"
    >
      <Tab url="/" label="Home" icon={Home} />
      <Tab url="/groups" label="Groups" icon={UsersRound} />
      <div className="flex flex-1 items-center justify-center">
        <button
          type="button"
          onClick={onNewExpense}
          aria-label="New expense"
          className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px"
        >
          <Plus aria-hidden className="size-6" />
        </button>
      </div>
      <Tab url="/friends" label="Friends" icon={Users} />
      <Tab url="/activity" label="Activity" icon={Activity} />
    </nav>
  );
}
