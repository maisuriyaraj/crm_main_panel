// The Analytics tab's three answers, as the API actually describes them: the
// cross-platform comparison, the live breakdown by dimension, and lead
// attribution.
//
// Three rules run through all three, and each is the API's rule rather than this
// screen's:
//
// 1. **Money is never added or divided across currencies.** Each ad account
//    bills in its own currency and the API does not convert here, so every
//    total arrives as one entry per currency and every row carries the currency
//    its own figures are in. There is no single figure for the whole page to
//    show, which is why these answers carry no converted-currency notice the way
//    the KPI cards do.
// 2. **A figure that is not known says so**, in one shape —
//    `{ value, available, unavailable_reason }` — shared with the KPI cards and
//    the campaigns table. Nobody and nothing-measured are different, so a
//    missing figure is never a zero.
// 3. **The API supplies the wording.** Why a breakdown is missing, why a cost
//    per lead could not be worked out, and why a view is empty all arrive as
//    plain English, so the same reason is never phrased two ways.
//
// The comparison and the attribution read what the hourly sync already stored,
// so both answer whether or not Meta and Google are reachable. The breakdown is
// the only one that reaches a platform live, which is why it alone carries an
// `available` flag.

import type { AdDateRange, AdRangePreset } from "@/lib/ads/format";
import { rangeForPreset } from "@/lib/ads/format";

// ─── Shared shapes ───────────────────────────────────────────────────────────

// The range these three answer over. Two days and nothing else: unlike the KPI
// cards, none of these compares against an earlier period, so there is no
// previous range to carry.
export interface AdAnalyticsRange {
  from: string;
  to: string;
}

// A figure the API could not work out, with its own reason. The same shape the
// KPI cards use, so one way of reading "not available" covers the product.
export interface AdFigure {
  value: number | null;
  available: boolean;
  unavailable_reason: string | null;
}

// Why a figure is missing, in the API's own vocabulary. Kept as a union for the
// cases worth wording ourselves, but every reader falls back to the raw string,
// because a reason this list has not caught up with must still be shown.
export type AdFigureReason =
  | "no_conversion_value"
  | "no_denominator"
  | "no_spend_recorded"
  | "mixed_currency"
  | "no_leads";

export const FIGURE_REASON_TEXT: Record<AdFigureReason, string> = {
  no_conversion_value: "The platform reported no conversion value, so there is nothing to compare the spend with.",
  no_denominator: "There was no spend in this period to work this out against.",
  no_spend_recorded: "No spend has been recorded for this campaign in this period.",
  mixed_currency:
    "This campaign's spend covers more than one currency in this period, and two currencies have no single amount to divide.",
  no_leads: "No lead has been attributed to this campaign in this period, so there is nothing to divide the spend by.",
};

// A reason in words: the shared wording when we know it, else the API's own
// word, so an unexpected reason still reads as something.
export const figureReasonText = (reason: string | null | undefined): string | null => {
  if (!reason) return null;
  return FIGURE_REASON_TEXT[reason as AdFigureReason] ?? reason.replace(/_/g, " ");
};

// Each platform's connection, exactly as every other Ad Manager read reports it,
// so the Analytics tab can say "Meta isn't connected" in the same words as the
// rest of the module.
export interface AdAnalyticsProvider {
  provider: string;
  provider_name: string;
  enabled: boolean;
  in_scope: boolean;
  connection_status: "not_enabled" | "not_connected" | "connected" | string;
  last_synced_at: string | null;
  last_sync_error: string | null;
}

// Why a whole view has nothing in it. A state, not an error: nothing is wrong
// with the request, there is simply nothing yet.
export interface AdAnalyticsEmptyState {
  state: "not_connected" | "no_records" | "no_matches" | string;
  message: string;
}

// The figures the API groups and derives, so two screens cannot add the same
// numbers up differently. `leads` and `conversion_value_minor` stay null until a
// platform reports one — Google reports no lead count of its own, and a null
// must not read as "no leads came in".
export interface AdAnalyticsMetrics {
  impressions: number;
  clicks: number;
  spend_minor: number;
  leads: number | null;
  conversion_value_minor: number | null;
  days: number;
  ctr: number | null;
  cpc_minor: number | null;
  cpm_minor: number | null;
  roas: AdFigure;
}

// ─── Comparison (AD-AN1, the stored half) ────────────────────────────────────

// What the comparison is grouped by. The API does the grouping, so the screen
// asks for one of these rather than regrouping rows itself.
export type AdComparisonGroupBy = "campaign" | "platform" | "date";

export const COMPARISON_GROUP_LABELS: Record<AdComparisonGroupBy, string> = {
  campaign: "By campaign",
  platform: "By platform",
  date: "By day",
};

// Which figure the comparison is drawn by. Spend, impressions and clicks are
// stored for every platform; leads are not reported by Google, so a Google-only
// comparison by leads has gaps rather than zeroes.
export type AdComparisonMetric = "spend" | "impressions" | "clicks" | "leads" | "ctr" | "cpc";

export const COMPARISON_METRIC_LABELS: Record<AdComparisonMetric, string> = {
  spend: "Spend",
  impressions: "Impressions",
  clicks: "Clicks",
  leads: "Leads",
  ctr: "CTR",
  cpc: "CPC",
};

// How a comparison figure is formatted, so the chart and the table never
// disagree about whether something is money or a percentage.
export type AdComparisonFormat = "count" | "percent" | "money_minor";

// One group of the comparison. Which identifying fields are present depends on
// the grouping asked for — a platform group has no campaign, a date group has
// neither — so all of them are optional and `label` is always the one to show.
export interface AdComparisonGroup {
  label: string | null;
  // Every group is split by currency as well, so no group ever mixes two.
  currency: string;
  campaign_id?: string;
  name?: string | null;
  objective?: string | null;
  status?: string | null;
  date?: string;
  provider?: string;
  provider_name?: string;
  account?: { id: string; name: string | null } | null;
  metrics: AdAnalyticsMetrics;
}

// The totals across every group, one entry per currency, because a single total
// over two currencies would be a made-up number.
export interface AdComparisonTotal extends AdAnalyticsMetrics {
  currency: string;
  groups: number;
}

export interface AdComparisonResponse {
  range: AdAnalyticsRange;
  group_by: AdComparisonGroupBy;
  platform: string | null;
  providers: AdAnalyticsProvider[];
  last_synced_at: string | null;
  notes: string[];
  data: AdComparisonGroup[];
  totals: AdComparisonTotal[];
  empty_state: AdAnalyticsEmptyState | null;
}

// Reading one metric off a group or a total, so the table and the chart can
// never disagree about which figure a metric is.
export const comparisonValue = (
  row: AdAnalyticsMetrics,
  metric: AdComparisonMetric,
): number | null => {
  switch (metric) {
    case "spend":
      return row.spend_minor;
    case "impressions":
      return row.impressions;
    case "clicks":
      return row.clicks;
    case "leads":
      return row.leads;
    case "ctr":
      return row.ctr;
    case "cpc":
      return row.cpc_minor;
  }
};

export const comparisonFormat = (metric: AdComparisonMetric): AdComparisonFormat =>
  metric === "spend" || metric === "cpc" ? "money_minor" : metric === "ctr" ? "percent" : "count";

// ─── Breakdown (AD-AN1, the live half) ───────────────────────────────────────

// The five the requirement names, in the order it names them.
export type AdBreakdownDimension = "age" | "gender" | "location" | "device" | "placement";

export const BREAKDOWN_DIMENSIONS: AdBreakdownDimension[] = ["age", "gender", "location", "device", "placement"];

export const BREAKDOWN_LABELS: Record<AdBreakdownDimension, string> = {
  age: "Age",
  gender: "Gender",
  location: "Location",
  device: "Device",
  placement: "Placement",
};

// What each dimension splits the figures by, in the member's own words: a
// picker that only says "Placement" leaves somebody guessing.
export const BREAKDOWN_HELP: Record<AdBreakdownDimension, string> = {
  age: "Splits the figures by the age bands the platform reports.",
  gender: "Splits the figures by the gender the platform recorded.",
  location: "Splits the figures by where the people who saw your ads were.",
  device: "Splits the figures by the kind of device your ads were seen on.",
  placement: "Splits the figures by where on the platform your ads appeared.",
};

// Why a breakdown has no figures, in the API's own words. Never phrased as a
// fault: the commonest reasons are a platform that is not connected and a
// platform that does not offer that split at all. Google Ads, for instance,
// reports no placement for a campaign, so asking for one is answered rather
// than drawn as an empty chart.
export type AdBreakdownUnavailableReason =
  | "campaign_not_published"
  | "not_supported"
  | "not_configured"
  | "not_connected"
  | "reconnect_needed"
  | "no_account"
  | "provider_unavailable"
  | "rate_limited";

export const BREAKDOWN_UNAVAILABLE_TEXT: Record<AdBreakdownUnavailableReason, string> = {
  campaign_not_published: "This campaign hasn't been published yet, so the platform has no figures to break down.",
  not_supported: "This platform doesn't report that split for a campaign, so there is nothing to show for it.",
  not_configured: "OrbitOps hasn't been set up with this platform yet, so it can't be asked.",
  not_connected: "That platform isn't connected yet, so there is nothing to break down.",
  reconnect_needed:
    "The platform needs connecting again before it will answer. Your stored figures are unaffected.",
  no_account: "This campaign has no ad account on file, so the platform can't be asked about it.",
  provider_unavailable:
    "The ad platform couldn't be reached just now. Nothing is wrong with your figures — try again in a moment.",
  rate_limited:
    "The ad platform is asking us to slow down, so it wouldn't answer this time. Try again in a few minutes.",
};

// One bucket of a live breakdown. The label is the platform's own word for its
// own bucket — Meta's "25-34" and Google's "AGE_RANGE_25_34" — passed through
// rather than renamed, which the API flags so the screen can say so.
export interface AdBreakdownBucket {
  label: string;
  currency: string;
  metrics: AdAnalyticsMetrics;
}

export interface AdBreakdownResponse {
  campaign: { id: string; name: string | null; provider: string; provider_name: string };
  dimension: AdBreakdownDimension;
  range: AdAnalyticsRange;
  // Which dimensions this campaign's own platform can actually answer, so the
  // picker can mark the rest rather than offering a dead choice.
  supported_dimensions: AdBreakdownDimension[];
  // True when the answer came from the short-lived cache rather than a fresh
  // call, so a picker flipped back and forth is one call rather than dozens.
  cached: boolean;
  available: boolean;
  unavailable_reason: AdBreakdownUnavailableReason | string | null;
  // The API's own wording, which wins over the table above when it is sent.
  message: string | null;
  // Present only on an available answer: one platform, so one currency.
  currency?: string;
  data: AdBreakdownBucket[];
  totals: (AdAnalyticsMetrics & { currency: string }) | null;
  labels_are_provider_words?: boolean;
}

// Why a breakdown is empty, said once: the API's own wording first, then the
// shared text for the reason it gave, then a last resort.
export const breakdownReasonText = (data: AdBreakdownResponse): string =>
  data.message ??
  (data.unavailable_reason
    ? BREAKDOWN_UNAVAILABLE_TEXT[data.unavailable_reason as AdBreakdownUnavailableReason]
    : undefined) ??
  "No breakdown is available for this period.";

// A bucket's share of the range's impressions. The API does not send a share,
// because a share only means anything against the totals of the same answer —
// so it is worked out here, against those totals, and is null when there were
// no impressions to divide by.
export const breakdownShare = (bucket: AdBreakdownBucket, totals: AdBreakdownResponse["totals"]): number | null => {
  const total = totals?.impressions ?? 0;
  if (!total) return null;
  return Number(((bucket.metrics.impressions / total) * 100).toFixed(2));
};

// ─── Lead attribution (AD-AN2) ───────────────────────────────────────────────

// One CRM stage a campaign's leads have reached. The stage's own name comes from
// the tenant's pipeline, and its lifecycle is the same reading the Leads screen
// makes of the same stage, so this reads as the member's own pipeline.
export type AdLeadLifecycle = "active" | "closed" | "dead";

export const LIFECYCLE_LABELS: Record<AdLeadLifecycle, string> = {
  active: "Open",
  closed: "Won",
  dead: "Lost",
};

export interface AdAttributionStage {
  // Null when these leads sit on no stage at all.
  stage_id: string | null;
  name: string;
  leads: number;
  lifecycle: AdLeadLifecycle;
}

// One campaign's spend, per currency. Normally one entry; more than one means
// the campaign billed in two currencies over this range, and then there is no
// single cost per lead to give.
export interface AdAttributionSpend {
  currency: string;
  spend_minor: number;
}

export interface AdAttributionRow {
  campaign_id: string;
  name: string | null;
  objective: string | null;
  status: string | null;
  provider: string;
  provider_name: string;
  account: { id: string; name: string | null } | null;
  // Null when the campaign's spend covers more than one currency.
  currency: string | null;
  spend_minor: number | null;
  spend_by_currency: AdAttributionSpend[];
  leads: number;
  // Never a bare number: the reason beside it says why there is none.
  cost_per_lead_minor: AdFigure;
  lifecycle: Record<AdLeadLifecycle, number>;
  stages: AdAttributionStage[];
}

// The totals, one entry per currency, with the same per-currency rule: a cost
// per lead across two currencies is not a number anyone can use.
export interface AdAttributionTotal {
  currency: string;
  campaigns: number;
  leads: number;
  spend_minor: number;
  cost_per_lead_minor: AdFigure;
}

// How much of the organization's leads the caller may see. The lead counts here
// are narrowed to that, while spend is the whole ad account's — so a member who
// may see only their own leads can read a high cost per lead, and the view says
// so rather than letting the figure mislead.
export type AdLeadScope = "own" | "team" | "all" | string;

export interface AdAttributionResponse {
  range: AdAnalyticsRange;
  platform: string | null;
  providers: AdAnalyticsProvider[];
  last_synced_at: string | null;
  lead_scope: AdLeadScope;
  notes: string[];
  data: AdAttributionRow[];
  totals: AdAttributionTotal[];
  // Campaigns left out of the totals because their spend covers two currencies,
  // named rather than quietly folded in.
  excluded_from_totals: { campaign_id: string; name: string | null }[];
  empty_state: AdAnalyticsEmptyState | null;
}

// Whether the pipeline breakdown is worth drawing at all for a row.
export const hasStages = (row: AdAttributionRow) => row.stages.some((stage) => stage.leads > 0);

// ─── Asking the API for a range ──────────────────────────────────────────────

// The analytics routes take two days and nothing else — they have no preset
// names and no `range` key, and they refuse a parameter they do not know. So
// whatever the header's preset is, it is resolved to its two days here.
export const analyticsRangeParams = (preset: AdRangePreset, range: AdDateRange): AdAnalyticsRange => {
  const days = preset === "custom" ? range : rangeForPreset(preset);
  return { from: days.from, to: days.to };
};
