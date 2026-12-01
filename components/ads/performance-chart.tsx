"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import { formatCount, formatMoneyMinor } from "@/lib/ads/format";
import type { AdPerformanceResponse } from "@/lib/ads/insights";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { AdApiNotes, AdCurrencyNotes } from "@/components/ads/currency-notice";

// Spend against leads, day by day, on two axes: money and a count share no
// scale, so one axis for both would flatten whichever is smaller into the floor.
//
// The second series is **leads**, not "conversions". The product asks for
// conversions, but the lead count is the only conversion-side figure the sync
// reliably stores, so it is labelled for what it actually is. The API sends the
// labels and the axes, so this chart does not decide either.
export function AdPerformanceChart({ data }: { data: AdPerformanceResponse }) {
  const spendSeries = data.series.find((entry) => entry.key === "spend");
  const leadSeries = data.series.find((entry) => entry.key === "leads");

  const config: ChartConfig = useMemo(
    () => ({
      spend: { label: spendSeries?.label ?? "Spend", color: "var(--chart-1)" },
      leads: { label: leadSeries?.label ?? "Leads", color: "var(--chart-2)" },
    }),
    [spendSeries?.label, leadSeries?.label],
  );

  // Recharts works in plain numbers, so money is given to it in whole units;
  // every label and tooltip still goes back through the shared formatter so the
  // currency is never dropped.
  const points = useMemo(
    () =>
      data.points.map((point) => ({
        date: point.date,
        label: new Date(`${point.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
        spend: Number(point.spend_minor) / 100,
        // Null, not 0: Google reports no lead count of its own, and a gap must
        // not read as a day with no leads.
        leads: point.leads,
      })),
    [data.points],
  );

  const anyLeads = data.points.some((point) => point.leads !== null);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Spend and leads over time</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ChartContainer config={config} className="h-72 w-full">
          <LineChart data={points} margin={{ left: 4, right: 4 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={24} />
            <YAxis
              yAxisId="left"
              tickLine={false}
              axisLine={false}
              fontSize={12}
              width={72}
              tickFormatter={(value: number) => formatMoneyMinor(Math.round(value * 100), data.currency)}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tickLine={false}
              axisLine={false}
              fontSize={12}
              allowDecimals={false}
              width={48}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  formatter={(value, name) =>
                    name === "spend"
                      ? formatMoneyMinor(Math.round(Number(value) * 100), data.currency)
                      : formatCount(value as number)
                  }
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Line yAxisId="left" type="monotone" dataKey="spend" stroke="var(--color-spend)" strokeWidth={2} dot={false} />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="leads"
              stroke="var(--color-leads)"
              strokeWidth={2}
              dot={false}
              // A day the platform reports no lead count for leaves a gap rather
              // than being joined through as if it were zero.
              connectNulls={false}
            />
          </LineChart>
        </ChartContainer>

        {!anyLeads && (
          <p className="text-xs text-muted-foreground">
            No lead counts have arrived for this period. Google Ads doesn&apos;t report a lead count of
            its own, so a Google-only range shows spend alone.
          </p>
        )}
        <AdCurrencyNotes notice={data} />
        <AdApiNotes notes={data.notes} />
      </CardContent>
    </Card>
  );
}

export function AdPerformanceChartSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Spend and leads over time</CardTitle>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-72 w-full" />
      </CardContent>
    </Card>
  );
}
