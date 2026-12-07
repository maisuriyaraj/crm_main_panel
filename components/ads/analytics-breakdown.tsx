"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Loader2 } from "lucide-react";

import { formatCount, formatMoneyMinor, formatPercent } from "@/lib/ads/format";
import {
  BREAKDOWN_DIMENSIONS,
  BREAKDOWN_HELP,
  BREAKDOWN_LABELS,
  breakdownReasonText,
  breakdownShare,
  type AdBreakdownDimension,
  type AdBreakdownResponse,
} from "@/lib/ads/analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

// Who saw one campaign's ads, split the way the member asks for: by age, gender,
// location, device or placement — the five the requirement names.
//
// This is the one view in the tab that reaches an ad platform while the page is
// open, so it behaves the way every other live lookup in this panel does: a
// platform that cannot be asked is not an error. The view says plainly why there
// is no split and the rest of the tab is unaffected, exactly as the audience
// estimate does beside the targeting form.
//
// A breakdown is about **one campaign**, not a whole period: the platform is
// asked about that campaign's own figures, so a campaign has to be chosen before
// there is anything to ask for. And the splits a platform can answer differ — a
// Google campaign has no placement to report at all — so the picker marks what
// the chosen campaign's platform actually offers rather than offering a choice
// that can only come back refused.

const chartConfig: ChartConfig = {
  impressions: { label: "Impressions", color: "var(--chart-1)" },
};

export function AdAnalyticsBreakdown({
  data,
  dimension,
  onDimensionChange,
  campaigns,
  campaignId,
  onCampaignChange,
  isLoading,
  providerName,
}: {
  data: AdBreakdownResponse | null;
  dimension: AdBreakdownDimension;
  onDimensionChange: (next: AdBreakdownDimension) => void;
  // The campaigns there are figures for in this period, from the attribution
  // read, so no second list has to be fetched to fill this picker.
  campaigns: { id: string; name: string | null; providerName: string }[];
  campaignId: string | null;
  onCampaignChange: (next: string) => void;
  isLoading: boolean;
  providerName: string;
}) {
  const buckets = useMemo(
    () =>
      (data?.data ?? []).map((bucket) => ({
        key: bucket.label,
        name: bucket.label,
        impressions: bucket.metrics.impressions,
      })),
    [data?.data],
  );

  // Which splits the chosen campaign's platform can answer. Before an answer has
  // arrived there is nothing to go on, so every split stays offered.
  const supported = data?.supported_dimensions ?? null;
  const unavailable = !!data && !data.available;
  const reason = data && unavailable ? breakdownReasonText(data) : null;
  const empty = !!data && data.available && data.data.length === 0;
  const shownName = data?.campaign.provider_name ?? providerName;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Audience breakdown</h2>
          <p className="text-xs text-muted-foreground">{BREAKDOWN_HELP[dimension]}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="ads-breakdown-campaign">Campaign</Label>
            <Select value={campaignId ?? undefined} onValueChange={onCampaignChange}>
              <SelectTrigger id="ads-breakdown-campaign" className="w-56">
                <SelectValue placeholder="Choose a campaign" />
              </SelectTrigger>
              <SelectContent>
                {campaigns.length === 0 ? (
                  <SelectItem value="none" disabled>
                    No campaign ran in this period
                  </SelectItem>
                ) : (
                  campaigns.map((campaign) => (
                    <SelectItem key={campaign.id} value={campaign.id}>
                      {campaign.name ?? "Untitled campaign"} · {campaign.providerName}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ads-breakdown-dimension">Break down by</Label>
            <Select value={dimension} onValueChange={(value) => onDimensionChange(value as AdBreakdownDimension)}>
              <SelectTrigger id="ads-breakdown-dimension" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BREAKDOWN_DIMENSIONS.map((key) => {
                  // Still offered, not hidden: somebody looking for Placement
                  // should learn that this platform has none, not wonder where
                  // the option went.
                  const offered = !supported || supported.includes(key);
                  return (
                    <SelectItem key={key} value={key}>
                      {BREAKDOWN_LABELS[key]}
                      {!offered && ` · not on ${shownName}`}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            {BREAKDOWN_LABELS[dimension]}
            {data?.campaign.name ? ` · ${data.campaign.name}` : ""}
            {data?.campaign.provider_name ? ` · ${data.campaign.provider_name}` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Nothing is asked for until a campaign is chosen, because the
              platform is asked about one campaign's figures. */}
          {!campaignId && !isLoading && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Choose a campaign above to see who its ads reached.
            </p>
          )}

          {isLoading && (
            <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Asking {shownName}…
            </p>
          )}

          {/* "Not available", with the reason, in words — never a chart of
              zeroes. A split nobody can measure and a split where nothing
              happened are very different things. */}
          {!isLoading && unavailable && (
            <div className="space-y-1 py-6">
              <p className="text-sm font-medium">Breakdown unavailable</p>
              <p className="text-xs text-muted-foreground">{reason}</p>
            </div>
          )}

          {!isLoading && empty && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {shownName} reported no {BREAKDOWN_LABELS[dimension].toLowerCase()} figures for this period.
            </p>
          )}

          {!isLoading && data?.available && data.data.length > 0 && (
            <>
              <ChartContainer config={chartConfig} className="h-72 w-full">
                <BarChart data={buckets} margin={{ left: 4, right: 4 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="name"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="impressions" radius={4} fill="var(--color-impressions)" />
                </BarChart>
              </ChartContainer>

              {/* The figures in writing as well as drawn: a share is hard to
                  read off a bar, and somebody may be using a screen reader. */}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{BREAKDOWN_LABELS[dimension]}</TableHead>
                      <TableHead className="text-right">Impressions</TableHead>
                      <TableHead className="text-right">Share</TableHead>
                      <TableHead className="text-right">Clicks</TableHead>
                      <TableHead className="text-right">CTR</TableHead>
                      <TableHead className="text-right">Spend</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.data.map((bucket) => (
                      <TableRow key={bucket.label}>
                        <TableCell className="font-medium">{bucket.label}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatCount(bucket.metrics.impressions)}
                        </TableCell>
                        {/* Null share, not 0%: a share of an empty total is
                            undefined rather than zero. */}
                        <TableCell className="text-right tabular-nums">
                          {formatPercent(breakdownShare(bucket, data.totals))}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatCount(bucket.metrics.clicks)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPercent(bucket.metrics.ctr)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoneyMinor(bucket.metrics.spend_minor, bucket.currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* The bands are the platform's own words, not ours, so a label
                  that reads oddly is not a bug in this screen. */}
              {data.labels_are_provider_words && (
                <p className="text-xs text-muted-foreground">
                  The bands above are {shownName}&apos;s own, shown exactly as it reports them.
                </p>
              )}

              {data.cached && (
                <p className="text-xs text-muted-foreground">
                  Worked out moments ago, so flipping between splits doesn&apos;t call {shownName} again
                  each time.
                </p>
              )}
            </>
          )}

          <p className="text-xs text-muted-foreground">
            A breakdown comes from the ad platform as the page is open, so it covers one campaign at a
            time and can be unavailable without anything being wrong with your stored figures.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
