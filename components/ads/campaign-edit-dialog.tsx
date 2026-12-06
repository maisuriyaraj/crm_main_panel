"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleAlert, Loader2, Lock } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { countdownText, formatMoneyMinor } from "@/lib/ads/format";
import { impliedBudgetMinor, minorFromInput } from "@/lib/ads/ad-sets";
import {
  editBudgetError,
  editChangesOf,
  editDraftFrom,
  editNameError,
  editScheduleError,
  hasEditChanges,
  manageFailureOf,
  type CampaignEditBasis,
  type CampaignEditDraft,
  type CampaignManageFailure,
} from "@/lib/ads/campaign-manage";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToEditAdCampaign, type AdCampaignRow } from "@/lib/store/slices/adIntegrationsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Changing a campaign that is already live at Meta or Google.
//
// The same rules as the on/off switch and the publish, because it is the same kind
// of write: the platform is asked, and only what the platform confirms is stored.
// So the Save button disables and spins, nothing in the table moves while it waits,
// and a refusal leaves the row exactly as it was with the reason said plainly.
//
// Three of a campaign's fields can be changed here and three cannot. The objective
// and the ad account are shown but not editable — **neither platform will change
// them on a campaign that exists**, so offering them would mean accepting a change
// here and failing at the platform. They are shown rather than hidden because
// "why can't I change this?" deserves an answer on the screen that raises it.

const DATE_HINT = "yyyy-mm-dd";

export function AdCampaignEditDialog({
  row,
  open,
  onOpenChange,
  onSaved,
}: {
  row: AdCampaignRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Called once the platform has confirmed, so the table can read itself back.
  onSaved: () => void;
}) {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const org = params?.orgnization ?? "";
  const editingId = useAppSelector((state) => state.adIntegrations.editingId);
  const busy = editingId === row.id;

  const original = useMemo(() => editDraftFrom(row), [row]);
  const [draft, setDraft] = useState<CampaignEditDraft>(original);
  const [touched, setTouched] = useState(false);
  const [failure, setFailure] = useState<CampaignManageFailure | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);

  // Reopening shows what the row says now, not what was typed last time and
  // abandoned.
  useEffect(() => {
    if (!open) return;
    setDraft(original);
    setTouched(false);
    setFailure(null);
  }, [open, original]);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const set = (changes: Partial<CampaignEditDraft>) => {
    setTouched(true);
    setDraft((current) => ({ ...current, ...changes }));
  };

  const nameError = editNameError(draft.name);
  const budgetError = editBudgetError(draft);
  const scheduleError = editScheduleError(draft);
  const changed = hasEditChanges(draft, original);

  // The other budget figure, from the ad set form's own sum — the same one the API
  // uses, so the two cannot disagree about what a lifetime total means per day.
  const { minor: implied, days } = useMemo(
    () =>
      impliedBudgetMinor({
        mode: draft.basis,
        amountMinor: minorFromInput(draft.amount),
        startDate: draft.startsAt,
        endDate: draft.endsAt || null,
      }),
    [draft.basis, draft.amount, draft.startsAt, draft.endsAt],
  );

  const cooling = waitSeconds > 0;
  const blocked = !!(nameError || budgetError || scheduleError);
  // An untouched form is not submitted: the API refuses a change of nothing with
  // NOTHING_TO_UPDATE, and that refusal would be the screen's own fault.
  const canSave = !busy && !cooling && !blocked && changed;

  const save = () => {
    if (!canSave) return;
    setFailure(null);
    dispatch(
      reqToEditAdCampaign({
        data: { id: row.id, body: editChangesOf(draft, original) },
        onSuccess: (result) => {
          notify(
            `${result.provider_name ?? row.provider_name} confirmed the change to "${result.campaign.name}".`,
            { type: "success" },
          );
          onOpenChange(false);
          onSaved();
        },
        onFailure: (error) => {
          const next = manageFailureOf(error, "The campaign was not changed.");
          setFailure(next);
          if (next.retryAfterSeconds) setWaitSeconds(next.retryAfterSeconds);
        },
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit campaign</DialogTitle>
          <DialogDescription>
            This changes the campaign at {row.provider_name}. Nothing here is saved until the
            platform confirms it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {failure ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertTitle>Nothing was changed</AlertTitle>
              <AlertDescription className="space-y-2">
                <p>
                  {failure.message}
                  {failure.advice ? ` ${failure.advice}` : ""}
                </p>
                {failure.code === "RECONNECT_REQUIRED" || failure.code === "NOT_CONNECTED" ? (
                  <p>
                    <Link className="underline" href={buildOrgRoute(org, pageRoutes.adsManager)}>
                      Connect again in Ads Manager
                    </Link>
                  </p>
                ) : null}
                {failure.providerReason ? (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help text-xs underline decoration-dotted">
                          {row.provider_name}&apos;s own reason
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{failure.providerReason}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {/* The two fields neither platform will change after a campaign exists.
              Shown, so the question answers itself, with no input to try. */}
          <div className="space-y-2 rounded-md border bg-muted/40 p-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Lock className="size-3.5" aria-hidden />
              Fixed for the life of this campaign
            </div>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Objective</dt>
                <dd>{row.objective ? row.objective.replace(/_/g, " ") : "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Ad account</dt>
                <dd className="truncate">{row.account?.name || row.account?.id || row.provider_name}</dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              {row.provider_name} does not change a campaign&apos;s objective or which account it
              bills to once the campaign exists. To use a different one, duplicate this campaign
              and publish the copy.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="campaign-edit-name">Campaign name</Label>
            <Input
              id="campaign-edit-name"
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
              disabled={busy}
              maxLength={255}
            />
            {touched && nameError ? <FieldError>{nameError}</FieldError> : null}
            {failure?.fieldErrors.name ? <FieldError>{failure.fieldErrors.name}</FieldError> : null}
          </div>

          <div className="space-y-2">
            <Label>Budget</Label>
            <RadioGroup
              value={draft.basis}
              onValueChange={(value) => set({ basis: value as CampaignEditBasis })}
              disabled={busy}
              className="grid gap-2 sm:grid-cols-2"
            >
              {(["daily", "lifetime"] as const).map((basis) => (
                <Label
                  key={basis}
                  htmlFor={`campaign-edit-basis-${basis}`}
                  className="flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary/40"
                >
                  <RadioGroupItem id={`campaign-edit-basis-${basis}`} value={basis} className="mt-0.5" />
                  <span>
                    {basis === "daily" ? "Daily" : "Lifetime"}
                    <span className="block text-xs text-muted-foreground">
                      {basis === "daily"
                        ? "An amount spent each day the campaign runs."
                        : "One total for the whole run, which needs an end date."}
                    </span>
                  </span>
                </Label>
              ))}
            </RadioGroup>

            <Input
              aria-label={draft.basis === "daily" ? "Daily budget" : "Total budget"}
              value={draft.amount}
              onChange={(event) => set({ amount: event.target.value })}
              disabled={busy}
              inputMode="decimal"
              placeholder="0.00"
            />
            {implied !== null && days ? (
              <p className="text-xs text-muted-foreground">
                About {formatMoneyMinor(implied, row.currency)}{" "}
                {draft.basis === "daily" ? "in total" : "a day"} over {days} {days === 1 ? "day" : "days"}.
              </p>
            ) : null}
            {touched && budgetError ? <FieldError>{budgetError}</FieldError> : null}
            {failure?.fieldErrors.budget_basis ? (
              <FieldError>{failure.fieldErrors.budget_basis}</FieldError>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="campaign-edit-start">Starts</Label>
              <Input
                id="campaign-edit-start"
                type="date"
                value={draft.startsAt}
                onChange={(event) => set({ startsAt: event.target.value })}
                disabled={busy}
                placeholder={DATE_HINT}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="campaign-edit-end">Ends</Label>
              <Input
                id="campaign-edit-end"
                type="date"
                value={draft.endsAt}
                onChange={(event) => set({ endsAt: event.target.value })}
                disabled={busy}
                placeholder={DATE_HINT}
              />
              <p className="text-xs text-muted-foreground">
                {/* Clearing it is a real change, not a blank field: it is the only
                    way to turn a dated run into an open-ended one. */}
                Leave this empty for a campaign with no end date. A lifetime budget needs one.
              </p>
            </div>
          </div>
          {touched && scheduleError && scheduleError !== budgetError ? (
            <FieldError>{scheduleError}</FieldError>
          ) : null}
          {failure?.fieldErrors.schedule_ends_at ? (
            <FieldError>{failure.fieldErrors.schedule_ends_at}</FieldError>
          ) : null}
        </div>

        <DialogFooter>
          {cooling ? (
            <span className="mr-auto text-xs text-muted-foreground">
              Just changed. You can try again in {countdownText(waitSeconds)}.
            </span>
          ) : !changed && touched ? (
            <span className="mr-auto text-xs text-muted-foreground">Nothing has changed yet.</span>
          ) : null}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!canSave}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {busy ? `Waiting for ${row.provider_name}…` : "Save at the platform"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <Alert variant="destructive" className="py-2">
      <AlertDescription className="text-xs">{children}</AlertDescription>
    </Alert>
  );
}
