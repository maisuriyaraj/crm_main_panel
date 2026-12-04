"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { formatMoneyMinor } from "@/lib/ads/format";
import {
  AD_SET_MIN_AGE,
  describeAdSetError,
  impliedBudgetMinor,
  inputFromMinor,
  minorFromInput,
  type AdSet,
  type AdSetBudgetMode,
  type AdSetTargeting,
} from "@/lib/ads/ad-sets";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  adSetFormClosed,
  reqToCreateAdSet,
  reqToUpdateAdSet,
  type AdSetWriteBody,
} from "@/lib/store/slices/adSetsSlice";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdSetTargetingFields } from "@/components/ads/ad-set-targeting-fields";
import { AdAudienceEstimate } from "@/components/ads/audience-estimate";

// The ad set form: who it is aimed at, what it may spend and when it runs.
//
// Saving puts the ad set in OrbitOps and nowhere else. That is the whole shape
// of this screen: nothing here reaches Meta or Google, so the form works in full
// with no ad account connected, and publishing is a separate, deliberate step
// taken afterwards from the list.
//
// The budget has two modes and only ever one typed figure. The other is worked
// out and shown as a read-only line, with the same sum the API uses when it
// saves — so the number on screen is the number that gets stored.

const today = () => new Date().toISOString().slice(0, 10);

const emptyTargeting = (): AdSetTargeting => ({
  locations: [],
  age_min: AD_SET_MIN_AGE,
  // Null is the "65+" end of the slider: an ad set with no upper age limit is
  // the sensible starting point, not one that stops at 65.
  age_max: null,
  gender: "all",
  interests: [],
  languages: [],
});

export function AdSetFormDialog({
  open,
  onOpenChange,
  campaign,
  adSet,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: { id: string; name: string | null; provider: "meta" | "google"; provider_name: string; currency: string | null };
  // Null when a new ad set is being made.
  adSet: AdSet | null;
  onSaved: () => void;
}) {
  const dispatch = useAppDispatch();
  const { isSaving } = useAppSelector((state) => state.adSets);

  const [name, setName] = useState("");
  const [targeting, setTargeting] = useState<AdSetTargeting>(emptyTargeting);
  const [mode, setMode] = useState<AdSetBudgetMode>("daily");
  const [amount, setAmount] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState("");

  // The form is filled from the ad set each time it opens, so a cancelled edit
  // leaves nothing behind for the next one.
  useEffect(() => {
    if (!open) return;
    if (adSet) {
      setName(adSet.name);
      setTargeting(adSet.targeting);
      setMode(adSet.budget.mode);
      setAmount(
        inputFromMinor(
          adSet.budget.set_figure === "daily" ? adSet.budget.daily_budget_minor : adSet.budget.lifetime_budget_minor,
        ),
      );
      setStartDate(adSet.start_date);
      setEndDate(adSet.end_date ?? "");
      return;
    }
    setName("");
    setTargeting(emptyTargeting());
    setMode("daily");
    setAmount("");
    setStartDate(today());
    setEndDate("");
  }, [open, adSet]);

  const amountMinor = minorFromInput(amount);
  const implied = useMemo(
    () => impliedBudgetMinor({ mode, amountMinor, startDate, endDate: endDate || null }),
    [mode, amountMinor, startDate, endDate],
  );

  const close = (next: boolean) => {
    if (!next) dispatch(adSetFormClosed());
    onOpenChange(next);
  };

  // Checked here as well as in the API, so a mistake is caught in the form
  // beside the field rather than after a round trip.
  const problem = (): string | null => {
    if (!name.trim()) return "Give this ad set a name.";
    if (targeting.locations.length === 0) return "Choose at least one location.";
    if (amountMinor === null) return mode === "daily" ? "Enter a daily budget." : "Enter a lifetime budget.";
    if (!startDate) return "Choose a start date.";
    if (endDate && endDate < startDate) return "The end date must be on or after the start date.";
    if (mode === "lifetime" && !endDate) return "A lifetime budget needs an end date, so there is a run to spread it over.";
    return null;
  };

  const save = () => {
    const wrong = problem();
    if (wrong) {
      notify(wrong, { type: "error" });
      return;
    }

    const body: AdSetWriteBody = {
      name: name.trim(),
      targeting,
      budget_mode: mode,
      // Only the figure that was typed travels. The API works the other one out
      // itself, so the two can never be stored disagreeing with each other.
      ...(mode === "daily" ? { daily_budget_minor: amountMinor } : { lifetime_budget_minor: amountMinor }),
      start_date: startDate,
      end_date: endDate || null,
    };

    const done = (message: string) => {
      notify(message, { type: "success" });
      close(false);
      onSaved();
    };
    const failed = (error: unknown) => notify(describeAdSetError(error, "The ad set wasn't saved."), { type: "error" });

    if (adSet) {
      dispatch(
        reqToUpdateAdSet({
          data: { id: adSet.id, changes: body },
          onSuccess: () => done("Ad set saved. It is still a draft until you publish it."),
          onFailure: failed,
        }),
      );
      return;
    }
    dispatch(
      reqToCreateAdSet({
        data: { ...body, campaign_id: campaign.id },
        onSuccess: () => done("Ad set saved as a draft. Nothing has been sent to the ad platform yet."),
        onFailure: failed,
      }),
    );
  };

  const impliedLine =
    implied.minor === null
      ? null
      : mode === "daily"
        ? `That comes to ${formatMoneyMinor(implied.minor, campaign.currency)} over ${implied.days} day${implied.days === 1 ? "" : "s"}.`
        : `That is about ${formatMoneyMinor(implied.minor, campaign.currency)} a day over ${implied.days} day${implied.days === 1 ? "" : "s"}.`;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{adSet ? "Edit ad set" : "New ad set"}</DialogTitle>
          <DialogDescription>
            In {campaign.name || "this campaign"} on {campaign.provider_name}. Saving keeps this in OrbitOps
            only — nothing reaches the ad platform until you publish it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="ad-set-name">Ad set name</Label>
            <Input
              id="ad-set-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Surat buyers, 25–45"
              maxLength={255}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
            <section className="space-y-4">
              <h3 className="text-sm font-semibold">Who it is aimed at</h3>
              <AdSetTargetingFields
                targeting={targeting}
                onChange={setTargeting}
                provider={campaign.provider}
                disabled={isSaving}
              />
            </section>

            {/* The estimate sits beside the targeting, not under it, so the
                number moves while the choices are being made. */}
            <aside className="space-y-3 lg:sticky lg:top-0 lg:self-start">
              <AdAudienceEstimate
                campaignId={campaign.id}
                targeting={targeting}
                providerName={campaign.provider_name}
              />
            </aside>
          </div>

          <section className="space-y-4">
            <h3 className="text-sm font-semibold">Budget and schedule</h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ad-set-budget-mode">Budget type</Label>
                <Select value={mode} onValueChange={(value) => setMode(value as AdSetBudgetMode)} disabled={isSaving}>
                  <SelectTrigger id="ad-set-budget-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">Daily budget</SelectItem>
                    <SelectItem value="lifetime">Lifetime budget</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {mode === "daily"
                    ? "Spent and started again each day. It can run with no end date."
                    : "A total spread over the run, so it needs an end date."}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ad-set-budget-amount">
                  {mode === "daily" ? "Amount per day" : "Total for the whole run"}
                  {campaign.currency ? ` (${campaign.currency})` : ""}
                </Label>
                <Input
                  id="ad-set-budget-amount"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  inputMode="decimal"
                  placeholder="0.00"
                  disabled={isSaving}
                />
                {/* The figure that was not typed, worked out with the same sum
                    the API uses, so the form shows what will actually be
                    stored rather than a second opinion. */}
                <p className="text-xs text-muted-foreground">
                  {impliedLine ??
                    (mode === "daily"
                      ? "Add an end date to see the total this comes to."
                      : "Add a start and end date to see what this is per day.")}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ad-set-start">Start date</Label>
                <Input
                  id="ad-set-start"
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ad-set-end">
                  End date {mode === "daily" && <span className="text-muted-foreground">(optional)</span>}
                </Label>
                <Input
                  id="ad-set-end"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) => setEndDate(event.target.value)}
                  disabled={isSaving}
                />
                <p className="text-xs text-muted-foreground">
                  {mode === "daily" && !endDate
                    ? "With no end date this ad set keeps running until it is paused."
                    : ""}
                </p>
              </div>
            </div>
          </section>

          <Alert role="status">
            <AlertDescription>
              <p>
                Saving does not start any spending. The ad set stays a draft in OrbitOps until it is
                published, and publishing is a separate step that asks you to confirm first.
              </p>
            </AlertDescription>
          </Alert>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={isSaving}>
            {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {adSet ? "Save changes" : "Save as draft"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
