import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Shown when a request failed. Without it the screen falls through to its empty state, and an
 * outage reads as "you have no groups".
 */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-border px-6 py-10 text-center"
    >
      <CloudOff aria-hidden className="mb-2 size-9 text-muted-foreground" />
      <p className="text-base font-medium text-foreground">Couldn't load {what}</p>
      <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
