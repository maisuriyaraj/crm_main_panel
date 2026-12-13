// A/B tests: the shapes the API sends, and the words the cards show.
//
// Three things run through all of it:
//
//   - **A variant is an ad set.** A test names ad sets that already exist in the
//     campaign, so the whole form works with no ad platform connected.
//   - **A figure that is not known says so.** Every metric value arrives with
//     `metric_available` beside it and a reason when it is false. A missing figure is
//     never 0, because a zero CTR reads as a variant nobody clicked rather than one
//     nothing has been read for.
//   - **The Winner badge does not move.** Once the API has stored a winner it keeps
//     answering with that one, so a badge never changes under somebody who has already
//     paused their other ad sets because of it.

export type AdTestVariable = "headline" | "creative" | "cta" | "audience";
export type AdTestMetric = "ctr" | "cpc" | "conversions";
export type AdTestStatus = "draft" | "running" | "completed" | "cancelled";
export type AdTestAppliedStatus = "applied" | "partial" | "failed" | "skipped";
// `significant` is a finding, `test_ended` is the clock running out, and
// `chosen_by_member` is a person's own call. The card never shows one as another.
export type AdTestDecidedReason = "significant" | "test_ended" | "chosen_by_member";

export interface AdTestVariantFigures {
  impressions: number | null;
  clicks: number | null;
  spend_minor: number | null;
  conversions: number | null;
}

export interface AdTestVariant {
  id: string;
  label: string;
  // What this variant uses for the one thing under test — the headline itself, the
  // button's words, the audience's name.
  value: string | null;
  sort_order: number;
  ad_set: {
    id: string;
    name: string;
    status: string;
    live_at_platform: boolean;
    daily_budget_minor: number | null;
  } | null;
  creative_id: string | null;
  figures: AdTestVariantFigures | null;
  // CTR as a fraction, CPC in the account's minor units, conversions as a count.
  metric_value: number | null;
  metric_available: boolean;
  metric_unavailable_reason: string | null;
  // This variant's bar length, 0 to 1, already scaled by the API so every bar on a card
  // is to one scale and the best variant always has the longest bar — including for cost
  // per click, where a lower figure is the good one.
  share: number | null;
  is_winner: boolean;
  // What applying the winner did to this variant's ad set.
  applied_action: "paused" | "kept" | null;
}

export interface AdTest {
  id: string;
  campaign_id: string;
  campaign: {
    id: string;
    name: string | null;
    provider: "meta" | "google";
    provider_name: string;
    currency: string | null;
  } | null;
  name: string;
  variable: AdTestVariable;
  variable_label: string;
  success_metric: AdTestMetric;
  success_metric_label: string;
  // Which way the figure reads, decided by the API so no screen carries the rule that a
  // lower cost per click is the good kind.
  higher_is_better: boolean;
  status: AdTestStatus;
  status_label: string;
  starts_on: string;
  ends_on: string;
  days: number | null;
  // How far through its run the test is, 0 to 1 — the test's own progress bar, which is
  // a different thing from each variant's share.
  progress: number | null;
  has_started: boolean;
  has_ended: boolean;
  auto_apply_winner: boolean;
  variants: AdTestVariant[];
  window: { from: string; to: string } | null;
  figures_available: boolean;
  figures_unavailable_reason: string | null;
  figures_unavailable_message: string | null;
  // The Winner badge. Stored once by the API, so it never moves.
  winner: {
    variant_id: string;
    reason: AdTestDecidedReason | null;
    message: string | null;
    confidence: number | null;
    decided_at: string | null;
  } | null;
  // While there is no winner: who is ahead, and how sure of it we are. Shown as
  // "leading", never as a result.
  leading: {
    variant_id: string;
    confidence: number | null;
    significant: boolean;
    reason: string | null;
    message: string | null;
  } | null;
  confidence_required: number;
  applied: { status: AdTestAppliedStatus; at: string | null; note: string | null } | null;
  can_edit: boolean;
  can_start: boolean;
  can_cancel: boolean;
  can_apply: boolean;
  can_delete: boolean;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdTestVariantInput {
  ad_set_id: string;
  label: string;
  value?: string | null;
  creative_id?: string | null;
}

export interface AdTestWriteBody {
  name: string;
  variable: AdTestVariable;
  success_metric: AdTestMetric;
  starts_on: string;
  ends_on: string;
  auto_apply_winner?: boolean;
  variants: AdTestVariantInput[];
}

export interface AdTestApplyResult {
  status: AdTestAppliedStatus;
  reason: string | null;
  message: string | null;
  paused: string[];
  test: AdTest;
}

// ─── The words ──────────────────────────────────────────────────────────────

export const VARIABLE_LABELS: Record<AdTestVariable, string> = {
  headline: "Headline",
  creative: "Creative",
  cta: "Call to action",
  audience: "Audience",
};

// What testing each variable actually means, in the member's own terms, for the form.
export const VARIABLE_HELP: Record<AdTestVariable, string> = {
  headline: "The same ad with a different headline, to see which wording gets more interest.",
  creative: "The same words with a different image or video, to see which one people respond to.",
  cta: "The same ad with a different button, like \"Shop now\" against \"Learn more\".",
  audience: "The same ad shown to different groups of people, to see which group responds best.",
};

export const METRIC_LABELS: Record<AdTestMetric, string> = {
  ctr: "Click-through rate",
  cpc: "Cost per click",
  conversions: "Conversions",
};

export const METRIC_HELP: Record<AdTestMetric, string> = {
  ctr: "How many people who saw the ad clicked it. Higher is better.",
  cpc: "What each click cost. Lower is better.",
  conversions: "How many people went on to do what the ad asked. Higher is better.",
};

export const STATUS_BADGES: Record<AdTestStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "border-transparent bg-muted text-muted-foreground" },
  running: { label: "Running", className: "border-transparent bg-chart-1/15 text-chart-1" },
  completed: { label: "Completed", className: "border-transparent bg-chart-2/15 text-chart-2" },
  cancelled: { label: "Cancelled", className: "border-transparent bg-muted text-muted-foreground" },
};

export const APPLIED_BADGES: Record<AdTestAppliedStatus, { label: string; className: string }> = {
  applied: { label: "Winner applied", className: "border-transparent bg-chart-2/15 text-chart-2" },
  partial: { label: "Partly applied", className: "border-transparent bg-chart-4/15 text-chart-4" },
  failed: { label: "Could not apply", className: "border-transparent bg-destructive/15 text-destructive" },
  skipped: { label: "Nothing applied", className: "border-transparent bg-muted text-muted-foreground" },
};

// Why a winner was declared, in words. The distinction matters: one is evidence, one is
// the clock, and one is a person deciding.
export const DECIDED_REASON_TEXT: Record<AdTestDecidedReason, string> = {
  significant: "This variant is ahead by enough that the difference is unlikely to be chance.",
  test_ended: "The test finished and this variant had the best figure — but the variants were close, so the result is not conclusive.",
  chosen_by_member: "Somebody chose this variant themselves after looking at the figures.",
};

// Why there are no figures, or no winner yet. The API sends its own sentence for each of
// these and that always wins; these are here so a card can say something immediately.
export const TEST_REASON_TEXT: Record<string, string> = {
  not_started: "This test hasn't started yet, so there's nothing to measure.",
  no_live_variants: "None of the variants has been published, so none of them is running at the platform yet.",
  not_configured: "OrbitOps hasn't finished setting this ad platform up, so it can't read how each variant is doing yet.",
  not_connected: "This ad platform isn't connected, so there are no figures to read.",
  reconnect_required: "This ad platform needs connecting again before OrbitOps can read the figures.",
  feature_disabled: "This ad platform isn't part of your plan.",
  not_supported_by_platform: "Google Ads doesn't report figures for the ad groups OrbitOps can see, so a test there can't be scored automatically.",
  no_account: "This campaign's ad account couldn't be found.",
  provider_unavailable: "The ad platform couldn't be reached just now, so the figures weren't refreshed.",
  not_live_at_platform: "This variant's ad set hasn't been published, so the platform has no figures for it.",
  no_figures: "No figures have been read for these variants yet, so there's nothing to compare.",
  not_enough_data: "There isn't enough data yet for a difference between the variants to mean anything.",
  metric_not_testable: "Cost per click is an average rather than a rate, so OrbitOps won't call it significant early. The best figure wins when the test ends.",
  too_close_to_call: "The variants are still too close to call. The test keeps running.",
  no_winner_yet: "This test has no winner yet, so there's nothing to apply.",
  already_applied: "This test's winner has already been applied.",
  apply_in_progress: "This test's winner is being applied right now. Try again in a few minutes.",
  cancelled: "This test was cancelled, so no winner is applied.",
};

// A metric value shown the way its own metric is read: CTR as a percentage, CPC as money,
// conversions as a count.
export const formatTestMetric = (
  metric: AdTestMetric,
  value: number | null,
  formatMoney: (minor: number | null) => string,
): string => {
  if (value === null || value === undefined) return "Not available";
  if (metric === "ctr") return `${(value * 100).toFixed(2)}%`;
  if (metric === "cpc") return formatMoney(Math.round(value));
  return Math.round(value).toLocaleString("en-IN");
};

// A confidence as a percentage, for the line under a Winner badge.
export const formatConfidence = (value: number | null): string | null =>
  value === null || value === undefined ? null : `${(value * 100).toFixed(1)}%`;

// Today, and a default run, for the create form. Seven days is the shortest run worth
// having: a test over a weekend compares a weekend against a weekday.
export const defaultTestWindow = (): { starts_on: string; ends_on: string } => {
  const today = new Date();
  const end = new Date(today.getTime() + 13 * 24 * 60 * 60 * 1000);
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  return { starts_on: iso(today), ends_on: iso(end) };
};
