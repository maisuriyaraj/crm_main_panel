"use client";

import { useEffect, useMemo } from "react";
import { Loader2, Users } from "lucide-react";

import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToEstimateAdAudience } from "@/lib/store/slices/adSetsSlice";
import { AD_SET_UNAVAILABLE_TEXT, type AdSetTargeting } from "@/lib/ads/ad-sets";
import { Card, CardContent } from "@/components/ui/card";

// How many people the chosen targeting could reach, beside the targeting form.
//
// It waits half a second after the last change before asking: the figure comes
// from the ad platform, and every keystroke that reached it would be a call on
// the organization's own rate limit there. The API also remembers an identical
// selection for a minute, so dragging a slider back and forth is one call rather
// than dozens.
//
// A platform that cannot be asked is not an error here. The estimate is a help,
// not a gate: the panel says plainly why there is no figure and the ad set can
// still be filled in and saved.

const DEBOUNCE_MS = 500;

export function AdAudienceEstimate({
  campaignId,
  targeting,
  providerName,
}: {
  campaignId: string;
  targeting: AdSetTargeting;
  providerName: string;
}) {
  const dispatch = useAppDispatch();
  const { estimate, estimateLoading, estimateError } = useAppSelector((state) => state.adSets);

  // The targeting as one string, so the effect only runs when something that
  // changes the audience changes — not on every re-render of the form.
  const fingerprint = useMemo(() => JSON.stringify(targeting), [targeting]);
  const ready = targeting.locations.length > 0;

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      dispatch(reqToEstimateAdAudience({ data: { campaignId, targeting: JSON.parse(fingerprint) } }));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [dispatch, campaignId, fingerprint, ready]);

  const reasonText =
    estimate && !estimate.available
      ? estimate.message ??
        (estimate.unavailable_reason ? AD_SET_UNAVAILABLE_TEXT[estimate.unavailable_reason] : undefined) ??
        "No estimate is available."
      : null;

  return (
    <Card>
      <CardContent className="space-y-2 pt-6">
        <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
          <Users className="size-4" aria-hidden /> Estimated audience
        </p>

        {!ready && <p className="text-sm text-muted-foreground">Choose at least one location to see an estimate.</p>}

        {ready && estimateLoading && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Asking {providerName}…
          </p>
        )}

        {ready && !estimateLoading && estimate?.available && (
          <>
            <p className="text-2xl font-semibold">{estimate.label}</p>
            <p className="text-xs text-muted-foreground">
              People {providerName} thinks this targeting could reach
              {estimate.account?.name ? ` in ${estimate.account.name}` : ""}.
              {estimate.cached ? " Worked out moments ago." : ""}
            </p>
          </>
        )}

        {/* "Estimate unavailable" is said in words, with the reason, rather than
            shown as a zero — an audience of nobody and an audience nobody can
            measure are very different things. */}
        {ready && !estimateLoading && estimate && !estimate.available && (
          <>
            <p className="text-sm font-medium">Estimate unavailable</p>
            <p className="text-xs text-muted-foreground">{reasonText}</p>
          </>
        )}

        {ready && !estimateLoading && !estimate && estimateError && (
          <>
            <p className="text-sm font-medium">Estimate unavailable</p>
            <p className="text-xs text-muted-foreground">{estimateError}</p>
          </>
        )}

        <p className="text-xs text-muted-foreground">
          An estimate is the ad platform&apos;s own guess and never blocks saving an ad set.
        </p>
      </CardContent>
    </Card>
  );
}
