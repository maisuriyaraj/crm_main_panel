"use client";

import { useEffect, useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { formatDay, formatMoneyMinor } from "@/lib/ads/format";
import { GENDER_LABELS, ageLabel, countryName, describeAdSetError, type AdSet } from "@/lib/ads/ad-sets";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToPublishAdSet } from "@/lib/store/slices/adSetsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

// Publishing an ad set. This is the only thing in the Ad Manager that creates
// something new at an ad platform, and once credentials are in place it creates
// real spending — so the dialog's whole job is to show, in full, exactly what
// will go live before anybody can agree to it.
//
// Nothing is shortened here: every location and every interest is listed, not
// "and 4 more". A summary that hides part of the targeting is the one thing this
// dialog must not do.
//
// By default the ad set is created **paused** at the platform. Starting it has
// to be ticked on purpose, because a mis-aimed ad set that starts spending
// before anyone has looked at it is the worst outcome here.

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}

export function AdSetPublishDialog({
  adSet,
  onOpenChange,
  onPublished,
}: {
  // Null closes the dialog; an ad set opens it for that one.
  adSet: AdSet | null;
  onOpenChange: (open: boolean) => void;
  onPublished: () => void;
}) {
  const dispatch = useAppDispatch();
  const publishingId = useAppSelector((state) => state.adSets.publishingId);
  const [activate, setActivate] = useState(false);

  // Each ad set opens with "start it running" unticked, however the last one was
  // published.
  useEffect(() => {
    setActivate(false);
  }, [adSet?.id]);

  if (!adSet) return null;

  const busy = publishingId === adSet.id;
  const provider = adSet.campaign?.provider_name ?? "the ad platform";
  const budget = adSet.budget;
  const typed = budget.set_figure === "daily" ? budget.daily_budget_minor : budget.lifetime_budget_minor;
  const worked = budget.set_figure === "daily" ? budget.lifetime_budget_minor : budget.daily_budget_minor;

  const publish = () => {
    dispatch(
      reqToPublishAdSet({
        data: { id: adSet.id, activate },
        onSuccess: (result) => {
          notify(
            result.activated
              ? `${provider} confirmed: the ad set is live and running.`
              : `${provider} confirmed: the ad set exists and is paused there.`,
            { type: "success" },
          );
          onOpenChange(false);
          onPublished();
        },
        onFailure: (error) => {
          notify(describeAdSetError(error, "Nothing was published."), { type: "error" });
          // The record may now carry an error of its own, so the list is read
          // again either way rather than assumed unchanged.
          onPublished();
        },
      }),
    );
  };

  return (
    <Dialog open onOpenChange={(open) => (busy ? undefined : onOpenChange(open))}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Publish &ldquo;{adSet.name}&rdquo; to {provider}?</DialogTitle>
          <DialogDescription>
            This creates the ad set at {provider}. Check every line below: once it exists there, it is
            changed in {provider} and not in OrbitOps.
          </DialogDescription>
        </DialogHeader>

        <div className="divide-y rounded-lg border px-4 py-2">
          <Row label="Campaign">{adSet.campaign?.name || adSet.campaign?.external_id || "—"}</Row>
          <Row label="Locations">
            {adSet.targeting.locations.length === 0
              ? "None"
              : adSet.targeting.locations
                  .map((location) =>
                    location.type === "country"
                      ? countryName(location.key)
                      : `${location.name || location.key} (${location.type} ${location.key})`,
                  )
                  .join(", ")}
          </Row>
          <Row label="Age">{ageLabel(adSet.targeting.age_min, adSet.targeting.age_max)} years</Row>
          <Row label="Gender">{GENDER_LABELS[adSet.targeting.gender]}</Row>
          <Row label="Interests">
            {adSet.targeting.interests.length === 0
              ? "Any — no interest narrowing"
              : adSet.targeting.interests.map((interest) => interest.name).join(", ")}
          </Row>
          <Row label="Languages">
            {adSet.targeting.languages.length === 0 ? "Any language" : adSet.targeting.languages.join(", ")}
          </Row>
          <Row label={budget.set_figure === "daily" ? "Budget per day" : "Budget for the run"}>
            <span className="font-medium">{formatMoneyMinor(typed, adSet.currency)}</span>
            {worked !== null && (
              <span className="text-muted-foreground">
                {" "}
                ·{" "}
                {budget.set_figure === "daily"
                  ? `${formatMoneyMinor(worked, adSet.currency)} over ${budget.days} day${budget.days === 1 ? "" : "s"}`
                  : `about ${formatMoneyMinor(worked, adSet.currency)} a day`}
              </span>
            )}
          </Row>
          <Row label="Runs">
            {formatDay(adSet.start_date)} —{" "}
            {adSet.end_date ? formatDay(adSet.end_date) : "no end date, until it is paused"}
          </Row>
        </div>

        <div className="flex items-start gap-3 rounded-lg border p-3">
          <Checkbox
            id="ad-set-activate"
            checked={activate}
            onCheckedChange={(checked) => setActivate(checked === true)}
            disabled={busy}
          />
          <div className="space-y-1">
            <Label htmlFor="ad-set-activate" className="font-medium">
              Start it running straight away
            </Label>
            <p className="text-xs text-muted-foreground">
              Left unticked, the ad set is created paused at {provider}, so you can check it there before
              any money is spent. Ticked, it starts spending as soon as {provider} accepts it.
            </p>
          </div>
        </div>

        {activate && (
          <Alert variant="destructive" role="status">
            <TriangleAlert aria-hidden />
            <AlertTitle>This will spend money</AlertTitle>
            <AlertDescription>
              <p>
                {provider} will start showing these ads and charging the ad account at the budget above.
              </p>
            </AlertDescription>
          </Alert>
        )}

        <p className="text-xs text-muted-foreground">
          OrbitOps waits for {provider} to confirm the ad set exists before marking it published. If
          {" "}{provider} refuses, nothing is created and the draft stays here.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={publish} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {activate ? "Publish and start it" : "Publish, paused"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
