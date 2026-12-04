// Auto-optimisation: the shapes the API sends, and the words the panel shows.
//
// Two things run through all of it. The limits are the user's own — a smallest and a
// largest daily budget, and the most of an ad set's budget that may move in one run — so
// the form never fills them in for them with a guess. And a run that moved nothing is a
// normal outcome, not a failure: the reason is always said in words, because "why did my
// budgets not change?" is the question this screen exists to answer.

export type AdOptimisationMetric = "roas" | "cpa";
export type AdShiftStatus = "applied" | "skipped" | "failed";
export type AdShiftDirection = "increase" | "decrease" | "none";

export interface AdOptimisationSettings {
  enabled: boolean;
  metric: AdOptimisationMetric;
  lookback_days: number;
  max_shift_percent: number;
  // Null until the user has saved their limits. There is no default for these on
  // purpose: a floor and a ceiling on somebody's ad spend are not ours to invent.
  min_daily_budget_minor: number | null;
  max_daily_budget_minor: number | null;
  min_spend_minor: number;
  min_conversions: number;
}

export interface AdOptimisationAdSet {
  id: string;
  name: string;
  status: string;
  daily_budget_minor: number | null;
  eligible: boolean;
  reason: string | null;
  message: string | null;
}

export interface AdOptimisationPanel {
  campaign: {
    id: string;
    name: string | null;
    provider: "meta" | "google";
    provider_name: string;
    currency: string | null;
  };
  // Whether any settings have ever been saved for this campaign.
  configured: boolean;
  settings: AdOptimisationSettings;
  can_run: boolean;
  unavailable_reason: string | null;
  unavailable_message: string | null;
  ad_sets: AdOptimisationAdSet[];
  eligible_count: number;
  last_run: { at: string | null; status: string | null; note: string | null } | null;
  note: string;
}

export interface AdBudgetShift {
  id: string;
  run_id: string;
  campaign_id: string;
  ad_set_id: string;
  ad_set_name: string | null;
  direction: AdShiftDirection;
  metric: AdOptimisationMetric;
  metric_value: number | null;
  window: { from: string | null; to: string | null };
  spend_minor: number | null;
  conversions: number | null;
  conversion_value_minor: number | null;
  from_daily_budget_minor: number | null;
  to_daily_budget_minor: number | null;
  status: AdShiftStatus;
  reason: string | null;
  message: string | null;
  // Who did it: the daily run, or a member who pressed Run now.
  by: "orbitops" | "member";
  created_at: string | null;
}

export interface AdOptimisationRunResult {
  run_id: string;
  campaign_id: string;
  status: "applied" | "partial" | "skipped" | "failed";
  reason: string | null;
  message: string | null;
  window: { from: string | null; to: string | null };
  metric?: AdOptimisationMetric;
  amount_minor?: number;
  from?: { ad_set_id: string; name: string; score: number; daily_budget_minor: number };
  to?: { ad_set_id: string; name: string; score: number; daily_budget_minor: number };
  settings: AdOptimisationPanel;
}

export const METRIC_LABELS: Record<AdOptimisationMetric, string> = {
  roas: "Return on ad spend",
  cpa: "Cost per conversion",
};

export const METRIC_HELP: Record<AdOptimisationMetric, string> = {
  roas: "The ad set that earns the most for every rupee spent gets more budget. Needs conversion value from the ad platform.",
  cpa: "The ad set that buys a conversion most cheaply gets more budget. Needs conversions from the ad platform.",
};

// Which way is good news, so a figure on screen never has to be read the wrong way.
export const metricIsHigherBetter = (metric: AdOptimisationMetric) => metric === "roas";

export const SHIFT_STATUS_LABELS: Record<AdShiftStatus, { label: string; className: string }> = {
  applied: { label: "Moved", className: "border-transparent bg-chart-2/15 text-chart-2" },
  skipped: { label: "Left alone", className: "border-transparent bg-muted text-muted-foreground" },
  failed: { label: "Refused", className: "border-transparent bg-destructive/15 text-destructive" },
};

// Why nothing can run, in the member's own terms. The API sends its own sentence for each
// of these too and that always wins; these are here so the panel can say something
// immediately, and so the cases that need a next step have one.
export const OPTIMISATION_REASON_TEXT: Record<string, string> = {
  disabled: "Auto-optimisation is off for this campaign.",
  no_limits_set: "Set the smallest and largest daily budget an ad set may have before this can run.",
  not_enough_ad_sets: "At least two published ad sets with a daily budget are needed, so there is something to compare.",
  not_enough_data: "None of the ad sets has enough spend or conversions yet for its figures to be worth acting on.",
  no_difference_between_ad_sets: "The ad sets are performing the same, so there is nothing to shift.",
  limits_leave_nothing_to_move: "Your limits leave nothing to move: the weakest ad set is already at your smallest budget, or the strongest is at your largest.",
  not_configured: "OrbitOps hasn't finished setting this ad platform up, so it can't read how each ad set is doing or change a budget.",
  not_connected: "This ad platform isn't connected.",
  reconnect_required: "This ad platform needs connecting again.",
  feature_disabled: "This ad platform isn't part of your plan.",
  not_supported_by_platform: "Google Ads keeps the budget on the campaign, shared by all of its ad groups, so there is no ad-set budget to move.",
  no_account: "This campaign's ad account couldn't be found.",
  lifetime_budget_not_shiftable: "This ad set runs on a lifetime budget — one figure for its whole run — so there is no daily budget to shift.",
  not_live_at_platform: "This ad set hasn't been published, so it has no budget at the platform to move.",
  provider_refused: "The ad platform refused the change.",
  not_confirmed: "The ad platform took the change but OrbitOps couldn't read the budget back, so the stored figure was left alone.",
  already_running: "This campaign is already being optimised. Try again in a few minutes.",
};

// A score shown the way its metric is read: ROAS as a multiple, CPA as money.
export const formatScore = (
  metric: AdOptimisationMetric,
  value: number | null,
  formatMoney: (minor: number | null) => string,
) => {
  if (value === null) return "Not available";
  return metric === "roas" ? `${value.toFixed(2)}×` : formatMoney(Math.round(value));
};
