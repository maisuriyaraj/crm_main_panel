"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useAdManagerQuery } from "@/hooks/useAdManagerQuery";
import { describeAgo } from "@/lib/ads/format";
import {
  analyticsRangeParams,
  type AdBreakdownDimension,
  type AdComparisonGroupBy,
} from "@/lib/ads/analytics";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToGetAdAttribution,
  reqToGetAdBreakdown,
  reqToGetAdComparison,
  type AdAnalyticsPlatform,
} from "@/lib/store/slices/adAnalyticsSlice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdAnalyticsComparison, AdAnalyticsComparisonSkeleton } from "@/components/ads/analytics-comparison";
import { AdAnalyticsBreakdown } from "@/components/ads/analytics-breakdown";
import { AdAnalyticsAttribution, AdAnalyticsAttributionSkeleton } from "@/components/ads/analytics-attribution";

// The Analytics tab: how the platforms compare, who the ads reached, and what
// the leads they brought in have been worth.
//
// Which platform and which date range come from the Ad Manager header through
// the URL, like every other tab, so this and the campaign table can never be
// showing different periods. These three routes take two explicit days rather
// than a preset name, so the header's preset is resolved before it is sent.
//
// The three views are fetched separately and only when opened. The comparison
// and the attribution read stored figures, so they cost nothing but a database
// read; the breakdown calls the ad platform, so asking for it before anybody has
// opened it would spend the organization's own rate limit at that platform on a
// view nobody is looking at.
//
// A breakdown is about one campaign, and the attribution read already lists
// every campaign with figures in this period — so the campaign picker is filled
// from it rather than fetching a second list. That is why opening Breakdown also
// asks for the attribution: it is a stored read, and it is what makes the picker
// possible.

type AnalyticsSection = "comparison" | "breakdown" | "attribution";

export function AdAnalyticsView() {
  const dispatch = useAppDispatch();
  const { platform, preset, range } = useAdManagerQuery();
  const {
    comparison,
    comparisonLoading,
    comparisonError,
    breakdown,
    breakdownLoading,
    breakdownError,
    attribution,
    attributionLoading,
    attributionError,
  } = useAppSelector((state) => state.adAnalytics);

  const [section, setSection] = useState<AnalyticsSection>("comparison");
  const [groupBy, setGroupBy] = useState<AdComparisonGroupBy>("campaign");
  const [dimension, setDimension] = useState<AdBreakdownDimension>("age");
  const [campaignId, setCampaignId] = useState<string | null>(null);

  // WhatsApp is not a platform of its own: Click-to-WhatsApp ads are Meta ads,
  // so choosing it reads Meta's figures. "All" sends no platform at all.
  const asked: AdAnalyticsPlatform = platform === "all" ? undefined : platform === "whatsapp" ? "meta" : platform;
  const days = analyticsRangeParams(preset, range);

  const loadComparison = useCallback(
    () => dispatch(reqToGetAdComparison({ data: { ...days, platform: asked, group_by: groupBy } })),
    // The params object is rebuilt each render, so these are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispatch, days.from, days.to, asked, groupBy],
  );

  const loadAttribution = useCallback(
    () => dispatch(reqToGetAdAttribution({ data: { ...days, platform: asked } })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispatch, days.from, days.to, asked],
  );

  const loadBreakdown = useCallback(() => {
    if (!campaignId) return;
    dispatch(reqToGetAdBreakdown({ data: { ...days, campaign_id: campaignId, dimension } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, days.from, days.to, campaignId, dimension]);

  // Each view is asked for when it is the one on screen, and again when the
  // header's platform or range changes under it.
  useEffect(() => {
    if (section === "comparison") loadComparison();
  }, [section, loadComparison]);

  useEffect(() => {
    if (section === "attribution") loadAttribution();
  }, [section, loadAttribution]);

  // The campaign picker is filled from the attribution read, so opening
  // Breakdown asks for that first. It is a stored read, so this costs nothing at
  // the platform.
  useEffect(() => {
    if (section === "breakdown" && !attribution && !attributionLoading) loadAttribution();
  }, [section, attribution, attributionLoading, loadAttribution]);

  useEffect(() => {
    if (section === "breakdown") loadBreakdown();
  }, [section, loadBreakdown]);

  // The campaigns there are figures for, from the attribution read. Narrowed to
  // the platform asked for, because the header's choice applies here too.
  const campaigns = useMemo(
    () =>
      (attribution?.data ?? [])
        .filter((row) => !asked || row.provider === asked)
        .map((row) => ({ id: row.campaign_id, name: row.name, providerName: row.provider_name })),
    [attribution?.data, asked],
  );

  // The first campaign is chosen for the member, so the view has something to
  // show the moment it opens. A choice that is no longer in the list — the range
  // or the platform changed under it — is dropped rather than kept and refused.
  useEffect(() => {
    if (!campaigns.length) {
      if (campaignId !== null) setCampaignId(null);
      return;
    }
    if (!campaignId || !campaigns.some((campaign) => campaign.id === campaignId)) {
      setCampaignId(campaigns[0].id);
    }
  }, [campaigns, campaignId]);

  // Who the breakdown says it is asking, before an answer has named the
  // campaign's own platform.
  const platformName = asked === "google" ? "Google Ads" : asked === "meta" ? "Meta" : "the ad platform";

  return (
    <Tabs value={section} onValueChange={(value) => setSection(value as AnalyticsSection)} className="space-y-4">
      <TabsList>
        <TabsTrigger value="comparison">Comparison</TabsTrigger>
        <TabsTrigger value="breakdown">Breakdown</TabsTrigger>
        <TabsTrigger value="attribution">Lead attribution</TabsTrigger>
      </TabsList>

      <TabsContent value="comparison" className="space-y-4">
        {comparisonError ? (
          <Failed message={comparisonError} onRetry={loadComparison} />
        ) : comparisonLoading && !comparison ? (
          <AdAnalyticsComparisonSkeleton />
        ) : comparison ? (
          <>
            <AdAnalyticsComparison data={comparison} groupBy={groupBy} onGroupByChange={setGroupBy} />
            <p className="text-xs text-muted-foreground">
              Figures last updated {describeAgo(comparison.last_synced_at)} · updated automatically every hour.
            </p>
          </>
        ) : null}
      </TabsContent>

      <TabsContent value="breakdown" className="space-y-4">
        {/* A failed request is shown here and not inside the view, because a
            breakdown the platform declined is not a failure: that case comes
            back as a normal answer with a reason, and the view says so itself. */}
        {breakdownError ? (
          <Failed message={breakdownError} onRetry={loadBreakdown} />
        ) : (
          <AdAnalyticsBreakdown
            data={breakdown}
            dimension={dimension}
            onDimensionChange={setDimension}
            campaigns={campaigns}
            campaignId={campaignId}
            onCampaignChange={setCampaignId}
            isLoading={breakdownLoading || (!!campaignId && !breakdown)}
            providerName={platformName}
          />
        )}
      </TabsContent>

      <TabsContent value="attribution" className="space-y-4">
        {attributionError ? (
          <Failed message={attributionError} onRetry={loadAttribution} />
        ) : attributionLoading && !attribution ? (
          <AdAnalyticsAttributionSkeleton />
        ) : attribution ? (
          <>
            <AdAnalyticsAttribution data={attribution} />
            <p className="text-xs text-muted-foreground">
              Spend figures last updated {describeAgo(attribution.last_synced_at)} · lead counts are live.
            </p>
          </>
        ) : null}
      </TabsContent>
    </Tabs>
  );
}

// One failure, with the way out of it. Each view gets its own, so retrying the
// one that failed does not re-fetch the two that worked — and a breakdown that
// called a platform is never retried just because a stored read went wrong.
function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="space-y-3">
      <Alert variant="destructive" role="status">
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
