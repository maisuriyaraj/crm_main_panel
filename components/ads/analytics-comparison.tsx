"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";

import { formatCount, formatMoneyMinor, formatPercent } from "@/lib/ads/format";
import {
  COMPARISON_GROUP_LABELS,
  COMPARISON_METRIC_LABELS,
  comparisonFormat,
  comparisonValue,
  figureReasonText,
  type AdComparisonGroup,
  type AdComparisonGroupBy,
  type AdComparisonMetric,
  type AdComparisonResponse,
} from "@/lib/ads/analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdApiNotes } from "@/components/ads/currency-notice";

// Campaigns, platforms or days compared side by side. Everything here comes from
// what the hourly sync already stored, so this view works with no credentials
// beyond the platforms already connected and answers whether or not Meta and
// Google are reachable now.
//
// Two choices belong to the member. **What to group by**, because "how are we
// doing" means per campaign to one person, per channel to another and per day to
// a third — and the API does the grouping, so the two can never add the same
// figures up differently. **Which figure to compare by**, because "which did
// best" means spend to one person and leads to another: the table shows every
// figure, the chart shows the chosen one, since bars drawn in two units cannot be
// read against each other.
//
// Money is never converted here and never added across currencies. Each ad
// account bills in its own currency, so a group is split by currency as well and
// the totals arrive as one row per currency. That is why every figure is
// formatted with its own row's currency rather than one for the page.

const PLATFORM_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

// How many groups the chart draws. Beyond this the bars are too thin to read,
// and the table below is the better way to see the long tail.
const CHART_ROWS = 12;

const METRIC_CHOICES: AdComparisonMetric[] = ["spend", "impressions", "clicks", "leads", "ctr", "cpc"];
const GROUP_CHOICES: AdComparisonGroupBy[] = ["campaign", "platform", "date"];

// A group's own key. The grouping decides which field identifies it, and every
// group is split by currency too, so the currency is part of what makes it
// unique — two rows for the same campaign in two currencies are two rows.
const groupKey = (group: AdComparisonGroup, index: number) =>
  `${group.campaign_id ?? group.date ?? group.provider ?? index}|${group.currency}`;

export function AdAnalyticsComparison({
  data,
  groupBy,
  onGroupByChange,
}: {
  data: AdComparisonResponse;
  groupBy: AdComparisonGroupBy;
  onGroupByChange: (next: AdComparisonGroupBy) => void;
}) {
  const [metric, setMetric] = useState<AdComparisonMetric>("spend");

  // One colour per platform, so a group's bar and its platform are the same
  // colour throughout. A date grouping names no platform, so those fall back to
  // the first chart colour.
  const colorOf = useMemo(() => {
    const map = new Map<string, string>();
    data.data.forEach((group) => {
      if (group.provider && !map.has(group.provider)) {
        map.set(group.provider, PLATFORM_COLORS[map.size % PLATFORM_COLORS.length]);
      }
    });
    return map;
  }, [data.data]);

  const format = comparisonFormat(metric);

  // Money is handed to Recharts in whole units, as the other ad charts do, and
  // every label still goes back through the shared formatter so the currency is
  // never dropped.
  const scale = (value: number | null) =>
    value === null ? null : format === "money_minor" ? Number(value) / 100 : Number(value);

  const show = (value: number | null, currency: string | null) =>
    format === "money_minor"
      ? formatMoneyMinor(value, currency)
      : format === "percent"
        ? formatPercent(value)
        : formatCount(value);

  // Drawn biggest first, because the question being asked of a comparison is
  // almost always "which did best" — except by day, which the API already sends
  // in time order and which reads wrong in any other. A group the platform
  // reports nothing for is left out of the chart rather than drawn as a zero.
  const chartRows = useMemo(() => {
    const picked = data.data
      .map((group, index) => ({
        key: groupKey(group, index),
        name: group.label ?? "—",
        provider: group.provider ?? "",
        providerName: group.provider_name ?? "",
        currency: group.currency,
        raw: comparisonValue(group.metrics, metric),
      }))
      .filter((row) => row.raw !== null);
    const ranked =
      groupBy === "date" ? picked : [...picked].sort((a, b) => Number(b.raw) - Number(a.raw));
    return ranked.slice(0, CHART_ROWS).map((row) => ({ ...row, value: scale(row.raw) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data, metric, format, groupBy]);

  const chartConfig: ChartConfig = useMemo(
    () => ({ value: { label: COMPARISON_METRIC_LABELS[metric] } }),
    [metric],
  );

  // An axis tick shows a scaled number, so it comes back through the shared
  // formatter. There is no single currency for an axis, so money ticks are drawn
  // as plain amounts and each row's own currency is shown in the table and the
  // totals instead.
  const axisLabel = (value: number) =>
    show(format === "money_minor" ? Math.round(value * 100) : value, null);

  const hidden = data.data.length - chartRows.length;
  const noneReported = data.data.length > 0 && chartRows.length === 0;
  // What the first column is called depends on what the rows are.
  const groupHeading = groupBy === "platform" ? "Platform" : groupBy === "date" ? "Day" : "Campaign";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Campaign comparison</h2>
          <p className="text-xs text-muted-foreground">
            Everything that ran in this period, across the platforms you have connected.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="ads-compare-group">Group by</Label>
            <Select value={groupBy} onValueChange={(value) => onGroupByChange(value as AdComparisonGroupBy)}>
              <SelectTrigger id="ads-compare-group" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUP_CHOICES.map((key) => (
                  <SelectItem key={key} value={key}>
                    {COMPARISON_GROUP_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ads-compare-metric">Compare by</Label>
            <Select value={metric} onValueChange={(value) => setMetric(value as AdComparisonMetric)}>
              <SelectTrigger id="ads-compare-metric" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METRIC_CHOICES.map((key) => (
                  <SelectItem key={key} value={key}>
                    {COMPARISON_METRIC_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* The totals, one card per currency. Kept above the chart because "what
          did this period cost" is the question this tab exists for, and kept
          apart by currency because one figure over two currencies would be
          invented rather than measured. */}
      {data.totals.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.totals.map((total) => (
            <Card key={total.currency}>
              <CardContent className="space-y-1 pt-6 text-sm">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {total.currency} · {total.groups} {total.groups === 1 ? "row" : "rows"}
                </p>
                <p className="text-xl font-semibold">{show(comparisonValue(total, metric), total.currency)}</p>
                <p className="text-muted-foreground">
                  {formatMoneyMinor(total.spend_minor, total.currency)} spent ·{" "}
                  {formatCount(total.impressions)} impressions · {formatCount(total.clicks)} clicks
                  {/* Null, not 0: Google reports no lead count of its own, and a
                      missing count must not read as "no leads came in". */}
                  {total.leads !== null && ` · ${formatCount(total.leads)} leads`}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            {COMPARISON_METRIC_LABELS[metric]} {groupBy === "date" ? "by day" : `by ${groupBy}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* An empty view is a state, not a failure, and the API words it:
              nothing connected, nothing synced yet, or nothing matching. */}
          {data.data.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {data.empty_state?.message ?? "Nothing ran on any connected platform in this period."}
            </p>
          ) : noneReported ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Nothing has a {COMPARISON_METRIC_LABELS[metric].toLowerCase()} figure for this period.
              {metric === "leads" &&
                " Google Ads doesn't report a lead count of its own, so a Google-only period shows none."}
            </p>
          ) : (
            <>
              {/* Horizontal, because campaign names are long and vertical bars
                  would turn every label on its side. Each bar is coloured by its
                  own platform, so the config names only the one series the
                  tooltip reads. */}
              <ChartContainer config={chartConfig} className="h-80 w-full">
                <BarChart data={chartRows} layout="vertical" margin={{ left: 8, right: 24, top: 8, bottom: 8 }}>
                  <CartesianGrid horizontal={false} />
                  <XAxis
                    type="number"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    tickFormatter={(value: number) => axisLabel(value)}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    width={160}
                    interval={0}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelKey="name"
                        formatter={(value, _name, item) => {
                          const row = item?.payload as { providerName?: string; currency?: string };
                          const shown = show(
                            format === "money_minor" ? Math.round(Number(value) * 100) : Number(value),
                            row?.currency ?? null,
                          );
                          return row?.providerName ? `${row.providerName}: ${shown}` : shown;
                        }}
                      />
                    }
                  />
                  <Bar dataKey="value" radius={4}>
                    {chartRows.map((row) => (
                      <Cell key={row.key} fill={colorOf.get(row.provider) ?? "var(--chart-1)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
              {hidden > 0 && (
                <p className="text-xs text-muted-foreground">
                  The {CHART_ROWS} highest are drawn. All {data.data.length} rows are in the table below.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {data.data.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Everything in this period</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{groupHeading}</TableHead>
                    {groupBy !== "platform" && <TableHead>Platform</TableHead>}
                    <TableHead>Currency</TableHead>
                    <TableHead className="text-right">Spend</TableHead>
                    <TableHead className="text-right">Impressions</TableHead>
                    <TableHead className="text-right">Clicks</TableHead>
                    <TableHead className="text-right">CTR</TableHead>
                    <TableHead className="text-right">CPC</TableHead>
                    <TableHead className="text-right">Leads</TableHead>
                    <TableHead className="text-right">ROAS</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((group, index) => (
                    <TableRow key={groupKey(group, index)}>
                      <TableCell className="font-medium">
                        {group.label ?? "—"}
                        {group.account?.name && (
                          <span className="block text-xs text-muted-foreground">{group.account.name}</span>
                        )}
                      </TableCell>
                      {groupBy !== "platform" && (
                        <TableCell>
                          {group.provider_name ? (
                            <span className="flex items-center gap-2">
                              <span
                                className="size-2.5 rounded-full"
                                style={{ backgroundColor: colorOf.get(group.provider ?? "") }}
                                aria-hidden
                              />
                              {group.provider_name}
                            </span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      )}
                      <TableCell className="text-xs text-muted-foreground">{group.currency}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoneyMinor(group.metrics.spend_minor, group.currency)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCount(group.metrics.impressions)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatCount(group.metrics.clicks)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(group.metrics.ctr)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoneyMinor(group.metrics.cpc_minor, group.currency)}
                      </TableCell>
                      {/* "—" rather than 0 wherever the platform reported no
                          count, which the shared formatter already does. */}
                      <TableCell className="text-right tabular-nums">{formatCount(group.metrics.leads)}</TableCell>
                      {/* A return the platform did not report is not a zero
                          return, so the reason it gives is shown instead. */}
                      <TableCell
                        className="text-right tabular-nums"
                        title={figureReasonText(group.metrics.roas.unavailable_reason) ?? undefined}
                      >
                        {group.metrics.roas.available && group.metrics.roas.value !== null
                          ? `${group.metrics.roas.value.toFixed(2)}×`
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <AdApiNotes notes={data.notes} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function AdAnalyticsComparisonSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
      <Card>
        <CardContent className="pt-6">
          <Skeleton className="h-80 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}
