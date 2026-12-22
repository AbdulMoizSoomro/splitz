import { Loader2 } from "lucide-react";

/** Full-page loader, shown while a lazy route loads or while the session is being confirmed. */
export function RouteFallback() {
  return (
    <div
      className="flex flex-col items-center justify-center min-h-screen gap-3"
      data-testid="route-loader"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="animate-spin text-blue-600" size={32} />
      <p className="text-sm text-muted-foreground">Loading...</p>
    </div>
  );
}
