"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CircleAlert, Loader2, Lock, Trash2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { formatDay } from "@/lib/ads/format";
import {
  DRAFT_STATUS_LABEL,
  STEP_LABELS,
  describeDraftError,
  objectiveLabel,
  type AdProviderKey,
  type CampaignDraft,
} from "@/lib/ads/campaign-drafts";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetAdIntegrations, type AdAccount } from "@/lib/store/slices/adIntegrationsSlice";
import {
  reqToCreateAdCampaignDraft,
  reqToDeleteAdCampaignDraft,
  reqToGetAdCampaignDrafts,
} from "@/lib/store/slices/adCampaignDraftsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

// Step 1, and the door into the wizard.
//
// Two things happen here. Any draft already open is offered first, because
// starting over on a nine-step form that was half filled in is the worst
// possible default. Then the platform and the ad account, which are the only
// two choices a draft cannot be talked out of afterwards: they decide whose
// money the campaign spends, so the API refuses to change them and this screen
// says so before anything is created rather than after.

export function AdCampaignWizardStart({
  onOpened,
  canManage,
}: {
  // A draft now exists (new or resumed) and the wizard should open it.
  onOpened: (draft: CampaignDraft) => void;
  canManage: boolean;
}) {
  const dispatch = useAppDispatch();
  const { providers, isLoaded: providersLoaded, error: providersError } = useAppSelector(
    (state) => state.adIntegrations,
  );
  const { items: drafts, isLoading: draftsLoading, error: draftsError, isSaving } = useAppSelector(
    (state) => state.adCampaignDrafts,
  );

  const [provider, setProvider] = useState<AdProviderKey | "">("");
  const [accountId, setAccountId] = useState("");
  const [pendingDelete, setPendingDelete] = useState<CampaignDraft | null>(null);
  const [discarding, setDiscarding] = useState(false);

  useEffect(() => {
    dispatch(reqToGetAdCampaignDrafts({ data: { limit: 50 } }));
    dispatch(reqToGetAdIntegrations({ data: null }));
  }, [dispatch]);

  // Only a platform that is on the plan, has OrbitOps' credentials and is
  // connected right now: the API refuses a draft on any other, so offering one
  // would be offering a dead end.
  const usable = useMemo(
    () =>
      providers.filter(
        (entry) =>
          entry.enabled &&
          entry.configured &&
          entry.status === "connected" &&
          (entry.connection?.accounts ?? []).some((account) => account.selected && !account.is_manager),
      ),
    [providers],
  );

  const chosen = usable.find((entry) => entry.provider === provider) ?? null;
  // Only the accounts this organization actually chose to use, and never a
  // manager account: a manager holds other accounts rather than spending
  // itself. The API refuses anything else, so offering it would be a dead end.
  const accounts: AdAccount[] = (chosen?.connection?.accounts ?? []).filter(
    (account) => account.selected && !account.is_manager,
  );

  useEffect(() => {
    // One usable account is not a choice; pre-pick it.
    setAccountId(accounts.length === 1 ? accounts[0].id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, accounts.length]);

  const start = () => {
    if (!provider || !accountId) return;
    dispatch(
      reqToCreateAdCampaignDraft({
        data: { provider, account_id: accountId },
        onSuccess: (draft) => onOpened(draft),
        onFailure: (error) => notify(describeDraftError(error, "Couldn't start a campaign draft"), { type: "error" }),
      }),
    );
  };

  const discard = () => {
    if (!pendingDelete) return;
    setDiscarding(true);
    dispatch(
      reqToDeleteAdCampaignDraft({
        data: { id: pendingDelete.id },
        onSuccess: () => {
          setDiscarding(false);
          setPendingDelete(null);
          notify("Draft discarded", { type: "success" });
        },
        onFailure: (error) => {
          setDiscarding(false);
          setPendingDelete(null);
          notify(describeDraftError(error, "Couldn't discard this draft"), { type: "error" });
        },
      }),
    );
  };

  return (
    <div className="space-y-6">
      {/* Picked up where it was left, rather than started again. */}
      {draftsLoading && !drafts.length ? (
        <div className="space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : null}

      {draftsError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Couldn&apos;t load your saved drafts</AlertTitle>
          <AlertDescription>{draftsError}</AlertDescription>
        </Alert>
      ) : null}

      {drafts.length > 0 ? (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Continue a draft</h2>
            <p className="text-sm text-muted-foreground">
              These campaigns are saved in OrbitOps and have not been sent to any ad platform yet.
            </p>
          </div>
          <ul className="space-y-2">
            {drafts.map((draft) => (
              <li key={draft.id}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{draft.name || "Untitled campaign"}</p>
                      <p className="text-sm text-muted-foreground">
                        {draft.provider_name}
                        {draft.account?.name ? ` · ${draft.account.name}` : ""}
                        {draft.objective ? ` · ${objectiveLabel(draft.provider, draft.objective)}` : ""}
                        {" · "}
                        {DRAFT_STATUS_LABEL[draft.draft_status]}, up to {STEP_LABELS[draft.wizard.reached]}
                        {draft.updated_at ? ` · last saved ${formatDay(draft.updated_at)}` : ""}
                      </p>
                      {draft.publish_failed_reason ? (
                        <p className="mt-1 text-sm text-destructive">{draft.publish_failed_reason}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {draft.can_delete && canManage ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Discard ${draft.name || "this draft"}`}
                          onClick={() => setPendingDelete(draft)}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      ) : null}
                      <Button variant="outline" onClick={() => onOpened(draft)}>
                        Continue <ArrowRight aria-hidden />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Step 1. Both choices are permanent, which is the one thing worth
          saying before they are made. */}
      <Card>
        <CardHeader>
          <CardTitle>Start a new campaign</CardTitle>
          <CardDescription className="flex items-start gap-2">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              The platform and the ad account are fixed once the draft is created — they decide which
              account the campaign spends from. Everything else can be changed while it is a draft.
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {providersError ? (
            <Alert>
              <CircleAlert aria-hidden />
              <AlertTitle>Couldn&apos;t list your ad accounts</AlertTitle>
              <AlertDescription>
                {providersError} Reading the connected ad accounts needs permission to manage
                organization settings as well as ads. Ask an owner or admin to start the draft, or to
                give you that permission.
              </AlertDescription>
            </Alert>
          ) : null}

          {!providersLoaded && !providersError ? (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : null}

          {providersLoaded && usable.length === 0 ? (
            <Alert>
              <CircleAlert aria-hidden />
              <AlertTitle>No ad account is ready</AlertTitle>
              <AlertDescription>
                A campaign needs a connected platform with at least one ad account chosen. Connect
                Meta or Google in Ads Manager first.
              </AlertDescription>
            </Alert>
          ) : null}

          {usable.length > 0 ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="wizard-provider">Platform</Label>
                <Select value={provider} onValueChange={(value) => setProvider(value as AdProviderKey)}>
                  <SelectTrigger id="wizard-provider" className="w-full sm:w-72">
                    <SelectValue placeholder="Choose a platform" />
                  </SelectTrigger>
                  <SelectContent>
                    {usable.map((entry) => (
                      <SelectItem key={entry.provider} value={entry.provider}>
                        {entry.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wizard-account">Ad account</Label>
                <Select value={accountId} onValueChange={setAccountId} disabled={!provider}>
                  <SelectTrigger id="wizard-account" className="w-full sm:w-72">
                    <SelectValue placeholder={provider ? "Choose an ad account" : "Choose a platform first"} />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name || account.id}
                        {account.currency ? ` · ${account.currency}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {provider && accounts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    This connection has no spending ad account chosen. Pick one in Ads Manager&apos;s
                    integration settings.
                  </p>
                ) : null}
              </div>

              <Button onClick={start} disabled={!provider || !accountId || isSaving || !canManage}>
                {isSaving ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Start the draft <ArrowRight aria-hidden />
              </Button>
              {!canManage ? (
                <p className="text-sm text-muted-foreground">
                  You can see drafts but not create or change them.
                </p>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{pendingDelete?.name || "Untitled campaign"}&rdquo; and everything filled in for it
              will be removed. Nothing was ever sent to {pendingDelete?.provider_name ?? "the platform"},
              so nothing there changes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={discarding}>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={discard} disabled={discarding}>
              {discarding ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
