"use client";

import { useCallback, useEffect } from "react";

import { useAdManagerQuery } from "@/hooks/useAdManagerQuery";
import { describeAgo } from "@/lib/ads/format";
import { insightsRangeParams } from "@/lib/ads/insights";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToGetAdChannelMix,
  reqToGetAdKpis,
  reqToGetAdPerformanceChart,
  type AdInsightsPlatform,
} from "@/lib/store/slices/adInsightsSlice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AdChannelMixChart, AdChannelMixChartSkeleton } from "@/components/ads/channel-mix-chart";
import { AdCurrencyNotes, AdApiNotes } from "@/components/ads/currency-notice";
import { AdKpiCards, AdKpiCardsSkeleton } from "@/components/ads/kpi-cards";
import { AdPerformanceChart, AdPerformanceChartSkeleton } from "@/components/ads/performance-chart";

// The numbers at the top of the Ad Manager: the nine KPI cards and the two
// charts. Which platform and which date range they cover come from the header
// through the URL, so these and the campaign table below can never be showing
// different periods.
//
// Each of the three answers is fetched on its own, so a chart that fails does
// not take the cards down with it — and each one can be retried by itself.
export function AdInsightsPanel() {
  const dispatch = useAppDispatch();
  const { platform, preset, range } = useAdManagerQuery();
  const {
    kpis,
    kpisLoading,
    kpisError,
    performance,
    performanceLoading,
    performanceError,
    channelMix,
    channelMixLoading,
    channelMixError,
  } = useAppSelector((state) => state.adInsights);

  // WhatsApp is not a platform of its own: Click-to-WhatsApp ads are Meta ads,
  // so choosing it reads Meta's figures. "All" sends no platform at all.
  const asked: AdInsightsPlatform = platform === "all" ? undefined : platform === "whatsapp" ? "meta" : platform;

  const query = { ...insightsRangeParams(preset, range), platform: asked };

  const loadKpis = useCallback(
    () => dispatch(reqToGetAdKpis({ data: query })),
    // The query object is rebuilt each render, so the three values it is made of
    // are what this really depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispatch, preset, range.from, range.to, asked],
  );
  const loadPerformance = useCallback(
    () => dispatch(reqToGetAdPerformanceChart({ data: query })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispatch, preset, range.from, range.to, asked],
  );
  const loadChannelMix = useCallback(
    () => dispatch(reqToGetAdChannelMix({ data: query })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispatch, preset, range.from, range.to, asked],
  );

  useEffect(() => {
    loadKpis();
    loadPerformance();
    loadChannelMix();
  }, [loadKpis, loadPerformance, loadChannelMix]);

  return (
    <div className="space-y-4">
      {kpisError ? (
        <Failed message={kpisError} onRetry={loadKpis} />
      ) : kpisLoading && !kpis ? (
        <AdKpiCardsSkeleton />
      ) : kpis ? (
        <div className="space-y-3">
          <AdKpiCards cards={kpis.kpis} />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              {/* The currency warning and the API's own notes sit under the
                  cards, where the figures they are about are. */}
              <AdCurrencyNotes notice={kpis} />
              <AdApiNotes notes={kpis.notes} />
            </div>
            <p className="text-xs text-muted-foreground">Figures last updated {describeAgo(kpis.last_synced_at)}</p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {performanceError ? (
          <Failed message={performanceError} onRetry={loadPerformance} />
        ) : performanceLoading && !performance ? (
          <AdPerformanceChartSkeleton />
        ) : performance ? (
          <AdPerformanceChart data={performance} />
        ) : null}

        {channelMixError ? (
          <Failed message={channelMixError} onRetry={loadChannelMix} />
        ) : channelMixLoading && !channelMix ? (
          <AdChannelMixChartSkeleton />
        ) : channelMix ? (
          <AdChannelMixChart data={channelMix} />
        ) : null}
      </div>
    </div>
  );
}

// One failure, with the way out of it. Each of the three parts gets its own, so
// retrying the chart that failed does not re-fetch the two that worked.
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
