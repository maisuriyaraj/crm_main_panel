// The Ad Manager's KPI cards and its two charts, as the API describes them.
//
// Three things about this contract shape every screen that reads it:
//
// 1. **A card can be unavailable.** Reach is not stored at all, and ROAS has no
//    conversion value behind it yet. Those cards say so; they never show zero,
//    and they are not an error either — the rest of the page is fine.
// 2. **Whether a change is good news comes from the API**, as
//    `favorable_direction`. Nothing here decides that a falling CPC is green:
//    that would put the same rule in two places and let them drift apart.
// 3. **Money may have been converted.** When the ad accounts bill in more than
//    one currency the API converts into the organization's own, and says which
//    rates it used and how old they are. Rates are typed by OrbitOps staff, not
//    fetched, so "as of" is a real date a person set and is always shown.

import type { AdDateRange, AdRangePreset } from "@/lib/ads/format";
import { rangeForPreset } from "@/lib/ads/format";

export type AdMetricKey =
  | "reach"
  | "impressions"
  | "clicks"
  | "ctr"
  | "cpc"
  | "cpm"
  | "roas"
  | "spend"
  | "average_roas";

export type AdMetricFormat = "count" | "percent" | "money_minor" | "ratio";
export type AdFavorableDirection = "higher_is_better" | "lower_is_better" | "neutral";
export type AdChangeDirection = "up" | "down" | "flat";

export type AdUnavailableReason =
  | "reach_not_tracked"
  | "no_conversion_value"
  | "no_denominator"
  | "no_data";

export interface AdKpiCard {
  metric: AdMetricKey;
  format: AdMetricFormat;
  currency: string | null;
  available: boolean;
  unavailable_reason: AdUnavailableReason | null;
  favorable_direction: AdFavorableDirection;
  value: number | null;
  previous: number | null;
  change_abs: number | null;
  change_pct: number | null;
  direction: AdChangeDirection | null;
  comparable: boolean;
}

// Which exchange rate a converted figure leaned on. `applied_as: "inverted"`
// means the pair was stored the other way round and used upside down, which is
// worth saying: it is the same rate, read backwards.
export interface AdFxRateUsed {
  from_currency: string;
  to_currency: string;
  rate: string;
  applied_as: "direct" | "inverted";
  updated_at: string | null;
}

// An ad account left out of a converted total because nothing could convert it.
export interface AdExcludedAccounts {
  currency: string | null;
  reason: string;
  accounts: { id: string; name: string | null; currency: string | null }[];
}

// The currency block every one of the three answers carries, so one component
// can explain it wherever it appears.
export interface AdCurrencyNotice {
  currency: string | null;
  converted: boolean;
  rates_used: AdFxRateUsed[];
  rates_as_of: string | null;
  excluded_accounts: AdExcludedAccounts[];
  notes: string[];
}

export interface AdInsightsRange {
  key: string;
  from: string;
  to: string;
  days: number;
  previous: { from: string; to: string };
  ends_today: boolean;
}

export interface AdKpiResponse extends AdCurrencyNotice {
  range: AdInsightsRange;
  last_synced_at: string | null;
  kpis: Record<AdMetricKey, AdKpiCard>;
}

export interface AdPerformanceSeries {
  key: "spend" | "leads";
  label: string;
  axis: "left" | "right";
  format: AdMetricFormat;
  currency?: string | null;
}

export interface AdPerformanceResponse extends AdCurrencyNotice {
  range: AdInsightsRange;
  last_synced_at: string | null;
  series: AdPerformanceSeries[];
  points: { date: string; spend_minor: number; leads: number | null }[];
}

export interface AdChannelMixResponse extends AdCurrencyNotice {
  range: AdInsightsRange;
  last_synced_at: string | null;
  total_spend_minor: number;
  channels: { provider: string; provider_name: string; spend_minor: number; share_pct: number | null }[];
}

// ─── Labels and help text ────────────────────────────────────────────────────

export const METRIC_LABELS: Record<AdMetricKey, string> = {
  reach: "Reach",
  impressions: "Impressions",
  clicks: "Clicks",
  ctr: "CTR",
  cpc: "CPC",
  cpm: "CPM",
  roas: "ROAS",
  spend: "Total spend",
  average_roas: "Average ROAS",
};

// The order the product asks for the cards in.
export const METRIC_ORDER: AdMetricKey[] = [
  "reach",
  "impressions",
  "clicks",
  "ctr",
  "cpc",
  "cpm",
  "roas",
  "spend",
  "average_roas",
];

// What each card means, in the member's own words. Shown as the card's help
// text, because "CPM" and "ROAS" are not plain English to everyone who opens
// this page.
export const METRIC_HELP: Record<AdMetricKey, string> = {
  reach: "How many different people saw your ads.",
  impressions: "How many times your ads were shown.",
  clicks: "How many times someone clicked an ad.",
  ctr: "Clicks as a share of the times your ads were shown.",
  cpc: "What you paid, on average, for one click.",
  cpm: "What you paid for every thousand times your ads were shown.",
  roas: "Money earned for every unit you spent, across all your spend.",
  spend: "What your campaigns cost over this period.",
  average_roas: "The average of each campaign's own return, so one big campaign doesn't drown out the rest.",
};

// Why a card has no number, said plainly. Never phrased as a fault: nothing is
// broken, the figure simply does not exist for this period.
export const UNAVAILABLE_TEXT: Record<AdUnavailableReason, string> = {
  reach_not_tracked:
    "OrbitOps doesn't collect reach from the ad platforms yet. It isn't the same as impressions, so nothing here stands in for it.",
  no_conversion_value:
    "The ad platforms haven't reported what your conversions were worth, so there is nothing to compare against your spend.",
  no_denominator: "There were no clicks or impressions in this period to work this out from.",
  no_data: "No figures have arrived for this period yet.",
};

// ─── Reading a card ──────────────────────────────────────────────────────────

// Whether a change should read as good, bad or neither. Taken entirely from the
// API's `favorable_direction`, so this never has to know which metric it is.
export type AdChangeTone = "good" | "bad" | "neutral";

export const changeTone = (card: AdKpiCard): AdChangeTone => {
  if (!card.comparable || !card.direction || card.direction === "flat") return "neutral";
  if (card.favorable_direction === "neutral") return "neutral";
  const rising = card.direction === "up";
  return (card.favorable_direction === "higher_is_better") === rising ? "good" : "bad";
};

// The value a card shows, in the unit the API said it is in. `null` is "—", not
// zero: an empty period and a period that cost nothing are different things.
export const formatMetricValue = (
  card: AdKpiCard,
  helpers: {
    money: (minor: number | null | undefined, currency: string | null | undefined) => string;
    count: (value: number | null | undefined) => string;
    percent: (value: number | null | undefined) => string;
  },
) => {
  if (!card.available || card.value === null) return "—";
  switch (card.format) {
    case "money_minor":
      return helpers.money(card.value, card.currency);
    case "percent":
      return helpers.percent(card.value);
    case "ratio":
      // A return of 4.2 is read as "4.2×", which is how everyone says it.
      return `${Number(card.value).toFixed(2)}×`;
    default:
      return helpers.count(card.value);
  }
};

// "+12.4%" / "-3%". Null when there is nothing to compare, and null when the
// earlier figure was zero — the API sends `change_pct: null` there rather than
// an infinite jump, and the card says "new" instead.
export const formatChangePct = (card: AdKpiCard) => {
  if (!card.comparable || card.change_pct === null) return null;
  const sign = card.change_pct > 0 ? "+" : "";
  return `${sign}${card.change_pct}%`;
};

export const isNewSinceLastPeriod = (card: AdKpiCard) =>
  card.comparable && card.change_pct === null && card.previous === 0;

// ─── Asking the API for a range ──────────────────────────────────────────────

// The header offers "This month", which the API's range keys don't have, and
// the API works out the period before whatever it is given. So a preset it
// knows is sent by name, and anything else is sent as the two days — which the
// API treats as a custom range and still compares with the equal period before.
export const insightsRangeParams = (preset: AdRangePreset, range: AdDateRange) => {
  if (preset === "7d" || preset === "30d") return { range: preset };
  const days = preset === "custom" ? range : rangeForPreset(preset);
  return { range: "custom", from: days.from, to: days.to };
};
