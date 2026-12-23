import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { simplificationService } from "./simplificationService";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { UpdateSimplificationSettingsRequest } from "../../types/simplification";
import { bindInvalidations, invalidations, queryKeys } from "../../lib/queryKeys";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

interface SimplificationSettingsCardProps {
  groupId: number;
  isAdminOrOwner: boolean;
  currentUserId: number;
}

export const SimplificationSettingsCard = ({
  groupId,
  isAdminOrOwner,
  currentUserId,
}: SimplificationSettingsCardProps) => {
  const invalidate = bindInvalidations(useQueryClient());
  const refresh = () => {
    invalidate(queryKeys.simplificationSettings(groupId));
    invalidations.moneyChanged(invalidate);
  };

  const { data: settings, isLoading } = useQuery({
    queryKey: queryKeys.simplificationSettings(groupId),
    queryFn: () => simplificationService.getSimplificationSettings(groupId),
  });

  const { data: accountPreference } = useQuery({
    queryKey: queryKeys.simplificationPreference,
    queryFn: () => simplificationService.getAccountPreference(),
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (
      data: UpdateSimplificationSettingsRequest,
    ) =>
      simplificationService.updateSimplificationSettings(groupId, data),
    onSuccess: () => {
      refresh();
      toast.success("Debt simplification settings updated");
    },
    onError: () => {
      toast.error("Failed to update simplification settings");
    },
  });

  const optOutMutation = useMutation({
    mutationFn: (optOut: boolean) =>
      simplificationService.toggleUserOptOut(groupId, { optOut }),
    onSuccess: (_, optOut) => {
      refresh();
      toast.success(
        optOut
          ? "You have opted out of debt simplification for this group"
          : "You have opted back in to debt simplification",
      );
    },
    onError: () => {
      toast.error("Failed to update opt-out status");
    },
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex justify-center p-6" data-testid="settings-loader">
          <Loader2 className="animate-spin text-brand" size={24} />
        </CardContent>
      </Card>
    );
  }

  if (!settings) return null;

  // An account-level opt-out is a hard override, so it makes the user opted out here regardless of
  // what this group configured. The group toggle still reports this group's own setting so the user
  // can see where the exclusion actually came from.
  const isOptedOutInGroup = settings.optOutUserIds?.includes(currentUserId) ?? false;
  const isOptedOutAccountWide = accountPreference?.accountOptOut ?? false;
  const isOptedOut = isOptedOutInGroup || isOptedOutAccountWide;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">Debt simplification</CardTitle>
        <p className="text-sm text-muted-foreground">
          Fewer payments for the same balances. If Ana owes Ben and Ben owes Cleo, Ana pays Cleo
          directly.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {isAdminOrOwner && (
          <div className="space-y-4 border-b border-border pb-5">
            <div className="flex items-center justify-between gap-4">
              <label
                className="cursor-pointer text-sm font-medium text-foreground"
                htmlFor="enable-simplification"
              >
                Simplify debts in this group
              </label>
              <Switch
                id="enable-simplification"
                data-testid="enable-simplification-switch"
                checked={settings.simplificationEnabled}
                onCheckedChange={(checked) =>
                  updateSettingsMutation.mutate({
                    simplificationEnabled: checked,
                    simplificationScope: settings.simplificationScope,
                  })
                }
                disabled={updateSettingsMutation.isPending}
              />
            </div>

            {settings.simplificationEnabled && (
              <div role="group" aria-label="Which debts to combine" className="flex flex-wrap gap-2">
                {(
                  [
                    ["INTRA_GROUP", "This group only"],
                    ["CROSS_GROUP", "All groups"],
                  ] as const
                ).map(([scope, label]) => (
                  <Button
                    key={scope}
                    type="button"
                    size="sm"
                    variant={settings.simplificationScope === scope ? "secondary" : "outline"}
                    aria-pressed={settings.simplificationScope === scope}
                    onClick={() =>
                      updateSettingsMutation.mutate({
                        simplificationEnabled: settings.simplificationEnabled,
                        simplificationScope: scope,
                      })
                    }
                    disabled={updateSettingsMutation.isPending}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <div>
            <label
              className="cursor-pointer text-sm font-medium text-foreground"
              htmlFor="user-opt-out"
            >
              Leave my debts as they are
            </label>
            <p className="text-sm text-muted-foreground">
              You only ever pay, or get paid by, the people you shared costs with.
            </p>
          </div>
          <Switch
            id="user-opt-out"
            data-testid="user-opt-out-switch"
            checked={isOptedOut}
            onCheckedChange={(checked) => optOutMutation.mutate(checked)}
            disabled={optOutMutation.isPending}
          />
        </div>

        {isOptedOut && (
          <div className="rounded-lg bg-warning/10 p-3 text-sm">
            <p className="font-medium text-warning">Opt-out active</p>
            <p className="text-foreground">
              {isOptedOutAccountWide && !isOptedOutInGroup
                ? "You opted out account-wide in Settings, so this group leaves your debts alone too. To change that here, turn the account-wide opt-out off first."
                : "This group leaves your debts alone. You settle directly with the people you shared costs with."}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
