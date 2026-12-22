import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { simplificationService } from "../balances/simplificationService";
import { bindInvalidations, invalidations, queryKeys } from "../../lib/queryKeys";
import DashboardLayout from "../../components/layout/DashboardLayout";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

/**
 * Account-level debt simplification preference.
 *
 * An opt-out here is a hard override, not a default: it removes the user from suggested settlement
 * plans in every group they belong to, including groups configured before they opted out. Opting
 * back in here does not re-enable per-group opt-outs they previously set, so group controls still
 * apply independently.
 */
const SettingsPage = () => {
  const invalidate = bindInvalidations(useQueryClient());

  const { data: preference, isLoading } = useQuery({
    queryKey: queryKeys.simplificationPreference,
    queryFn: () => simplificationService.getAccountPreference(),
  });

  const mutation = useMutation({
    mutationFn: (optOut: boolean) => simplificationService.toggleAccountOptOut({ optOut }),
    onSuccess: (updated) => {
      invalidate(queryKeys.simplificationPreference);
      // Every balance now resolves a different effective opt-out set.
      invalidations.moneyChanged(invalidate);
      toast.success(
        updated.accountOptOut
          ? "You are opted out of debt netting in all groups"
          : "You are opted back in to debt netting",
      );
    },
    onError: () => {
      toast.error("Failed to update your debt simplification preference");
    },
  });

  const isOptedOut = preference?.accountOptOut ?? false;

  return (
    <DashboardLayout breadcrumbs={[{ label: "Settings" }]}>
      <div className="mx-auto max-w-3xl space-y-5">
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>

        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">Debt simplification</CardTitle>
            <CardDescription>
              Groups can combine debts so that fewer payments settle everyone up. If Ana owes Ben and
              Ben owes Cleo, Ana pays Cleo directly.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {isLoading ? (
              <div className="flex justify-center p-6" data-testid="preference-loader">
                <Loader2 className="animate-spin text-brand" size={24} />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="account-opt-out"
                      className="cursor-pointer text-sm font-medium"
                    >
                      Opt out of debt netting everywhere
                    </label>
                    <p className="text-sm text-muted-foreground">
                      You only ever pay, or get paid by, the people you shared costs with. Applies to
                      all your groups right away.
                    </p>
                  </div>
                  <Switch
                    id="account-opt-out"
                    data-testid="account-opt-out-switch"
                    checked={isOptedOut}
                    onCheckedChange={(checked) => mutation.mutate(checked)}
                    disabled={mutation.isPending}
                  />
                </div>

                {isOptedOut && (
                  <div
                    className="rounded-lg bg-warning/10 p-3 text-sm"
                    data-testid="account-opt-out-notice"
                  >
                    <p className="font-medium text-warning">Opt-out active on your account</p>
                    <p>
                      Your debts are left alone in every group. Group admins can still simplify debts
                      between everyone else.
                    </p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export { SettingsPage };
export default SettingsPage;