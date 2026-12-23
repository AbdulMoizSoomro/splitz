import { cn } from "@/lib/utils";

/** "Maya Fischer" becomes "MF"; a single name keeps one letter. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return ((words[0]?.[0] ?? "?") + last).toUpperCase();
}

/** A person's initials. Hidden from screen readers because the name is always written next to it. */
export function PersonAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/15 text-sm font-semibold text-brand select-none",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
