"use client";

import { useMemo } from "react";
import { Cell, Pie, PieChart } from "recharts";

import { formatMoneyMinor, formatPercent } from "@/lib/ads/format";
import type { AdChannelMixResponse } from "@/lib/ads/insights";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { AdApiNotes, AdCurrencyNotes } from "@/components/ads/currency-notice";

// Share of spend per platform, as a donut. Only connected platforms are here:
// the API leaves out anything that isn't, because a platform drawn with a zero
// slice reads as one that is running and spending nothing.
const SLICE_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export function AdChannelMixChart({ data }: { data: AdChannelMixResponse }) {
  const slices = useMemo(
    () =>
      data.channels.map((channel, index) => ({
        key: channel.provider,
        name: channel.provider_name,
        spend: Number(channel.spend_minor) / 100,
        share: channel.share_pct,
        color: SLICE_COLORS[index % SLICE_COLORS.length],
      })),
    [data.channels],
  );

  const config: ChartConfig = useMemo(
    () => Object.fromEntries(slices.map((slice) => [slice.key, { label: slice.name, color: slice.color }])),
    [slices],
  );

  const nothingSpent = data.total_spend_minor === 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Where the spend went</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {slices.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No ad platform is connected, so there is no spend to split up.
          </p>
        ) : nothingSpent ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nothing was spent on any platform in this period.
          </p>
        ) : (
          <>
            <ChartContainer config={config} className="mx-auto h-56 w-full max-w-sm">
              <PieChart>
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      hideLabel
                      formatter={(value, name) =>
                        `${name}: ${formatMoneyMinor(Math.round(Number(value) * 100), data.currency)}`
                      }
                    />
                  }
                />
                <Pie data={slices} dataKey="spend" nameKey="name" innerRadius={55} outerRadius={85} strokeWidth={2}>
                  {slices.map((slice) => (
                    <Cell key={slice.key} fill={slice.color} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>

            {/* The figures in writing beside the donut: a share is hard to read
                off a slice, and someone may be using a screen reader. */}
            <ul className="space-y-1 text-sm">
              {slices.map((slice) => (
                <li key={slice.key} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: slice.color }} aria-hidden />
                    {slice.name}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatMoneyMinor(Math.round(slice.spend * 100), data.currency)}
                    {/* Null, not 0%, when nothing was spent anywhere: a share of
                        an empty total is undefined, not zero. */}
                    {slice.share !== null && ` · ${formatPercent(slice.share)}`}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        <AdCurrencyNotes notice={data} />
        <AdApiNotes notes={data.notes} />
      </CardContent>
    </Card>
  );
}

export function AdChannelMixChartSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Where the spend went</CardTitle>
      </CardHeader>
      <CardContent>
        <Skeleton className="mx-auto h-56 w-full max-w-sm" />
      </CardContent>
    </Card>
  );
}
