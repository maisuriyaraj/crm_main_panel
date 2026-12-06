"use client";

import { useEffect, useState } from "react";
import { CircleAlert, Plus, Target, Users } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { formatDay, formatMoneyMinor } from "@/lib/ads/format";
import { describeTargeting, type AdSet } from "@/lib/ads/ad-sets";
import { describeDraftError, type CampaignDraft } from "@/lib/ads/campaign-drafts";
import type { CampaignStepBody } from "@/lib/store/slices/adCampaignDraftsSlice";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetAdSets } from "@/lib/store/slices/adSetsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AdSetFormDialog } from "@/components/ads/ad-set-form-dialog";

// The Audience step.
//
// The targeting is not kept on the campaign: it lives on the campaign's ad
// sets, which is where both Meta and Google put it too. So this step is not a
// second targeting form — it opens the ad set form the Ad Sets tab already
// uses, against this draft campaign, and the step counts as finished once the
// campaign has at least one ad set.
export function CampaignAudienceStep({
  draft,
  onReady,
}: {
  draft: CampaignDraft;
  onReady: (body: CampaignStepBody | null) => void;
}) {
  const dispatch = useAppDispatch();
  const { items, isLoading, error } = useAppSelector((state) => state.adSets);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdSet | null>(null);

  const load = () =>
    dispatch(
      reqToGetAdSets({
        data: { campaignId: draft.id, limit: 50 },
        onFailure: (failure) => notify(describeDraftError(failure, "Couldn't load this campaign's ad sets"), { type: "error" }),
      }),
    );

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.id]);

  // The step saves the ad set that holds the targeting, so the API can check it
  // belongs to this campaign. The first one is the campaign's own audience.
  useEffect(() => {
    onReady(items.length ? { ad_set_id: items[0].id } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Who should see these ads? On both Meta and Google the targeting belongs to an ad set rather
        than to the campaign, so add one here. You can add more later from the Ad Sets tab.
      </p>

      {error ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Couldn&apos;t load this campaign&apos;s ad sets</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {isLoading && !items.length ? <Skeleton className="h-24 w-full" /> : null}

      {items.length ? (
        <ul className="space-y-2">
          {items.map((adSet, index) => (
            <li key={adSet.id}>
              <Card>
                <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div className="min-w-0 space-y-1">
                    <p className="flex items-center gap-2 font-medium">
                      <Target className="size-4 text-primary" aria-hidden /> {adSet.name}
                      {/* The first one is what this step saves against the
                          campaign, so it is worth marking. */}
                      {index === 0 ? <Badge variant="secondary">Campaign audience</Badge> : null}
                    </p>
                    <p className="flex items-start gap-2 text-sm text-muted-foreground">
                      <Users className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span>{describeTargeting(adSet.targeting, { full: true })}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatMoneyMinor(
                        adSet.budget.mode === "daily"
                          ? adSet.budget.daily_budget_minor
                          : adSet.budget.lifetime_budget_minor,
                        adSet.currency ?? draft.currency,
                      )}{" "}
                      {adSet.budget.mode === "daily" ? "a day" : "in total"} · from{" "}
                      {formatDay(adSet.start_date)}
                      {adSet.end_date ? ` to ${formatDay(adSet.end_date)}` : ", no end date"}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditing(adSet);
                      setFormOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}

      {!isLoading && !items.length ? (
        <Alert>
          <CircleAlert aria-hidden />
          <AlertTitle>No audience yet</AlertTitle>
          <AlertDescription>
            Add an ad set to say who these ads are for. Nothing is sent to {draft.provider_name} by
            doing so.
          </AlertDescription>
        </Alert>
      ) : null}

      <Button
        variant="outline"
        onClick={() => {
          setEditing(null);
          setFormOpen(true);
        }}
      >
        <Plus aria-hidden /> Add an ad set
      </Button>

      <AdSetFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        campaign={{
          id: draft.id,
          name: draft.name,
          provider: draft.provider,
          provider_name: draft.provider_name,
          currency: draft.currency,
        }}
        adSet={editing}
        onSaved={() => {
          setFormOpen(false);
          setEditing(null);
          load();
        }}
      />
    </div>
  );
}
