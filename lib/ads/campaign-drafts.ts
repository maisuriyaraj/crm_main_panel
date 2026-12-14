// The create-campaign wizard's own types and rules (SRS 6.5, AD-T4).
//
// Every shape here mirrors the backend's draft routes exactly; the field names are the
// API's, not invented. The step order and the "is this step finished" rules are mirrored
// from the API too, so the wizard never offers a step the API would refuse — a refusal
// the screen clearly let someone walk into is worse than a disabled button.
import { minorFromInput, type AdSet } from "./ad-sets";

export type AdProviderKey = "meta" | "google";

// The nine steps, in the SRS's own order. The API sends this list too; it is repeated
// here so the wizard can lay itself out before the first request answers.
export const CAMPAIGN_WIZARD_STEPS = [
  "platform",
  "account",
  "objective",
  "name",
  "budget",
  "schedule",
  "audience",
  "creatives",
  "review",
] as const;

export type CampaignWizardStep = (typeof CAMPAIGN_WIZARD_STEPS)[number];

// The platform and the account are set when the draft is created and cannot be changed
// afterwards: they decide what the campaign bills to and which objectives are legal. The
// API refuses a PATCH to either with STEP_NOT_EDITABLE.
export const LOCKED_STEPS: CampaignWizardStep[] = ["platform", "account"];

// The steps the wizard actually shows as pages. Platform and account are collected
// together on the first page, by the create call.
export const EDITABLE_STEPS: CampaignWizardStep[] = [
  "objective",
  "name",
  "budget",
  "schedule",
  "audience",
  "creatives",
  "review",
];

export const STEP_LABELS: Record<CampaignWizardStep, string> = {
  platform: "Platform",
  account: "Ad account",
  objective: "Objective",
  name: "Name",
  budget: "Budget",
  schedule: "Schedule",
  audience: "Audience",
  creatives: "Creative",
  review: "Review",
};

export type CampaignBudgetBasis = "daily" | "lifetime";

export type CampaignDraftStatus = "draft" | "pending_publish" | "published" | "publish_failed";

// Each platform's own objectives, by its own name for them. These are the exact values
// the API's per-platform schema accepts; sending anything else is refused with
// VALIDATION_FAILED before a platform is involved.
export const CAMPAIGN_OBJECTIVES: Record<AdProviderKey, { value: string; label: string; blurb: string }[]> = {
  meta: [
    { value: "OUTCOME_AWARENESS", label: "Awareness", blurb: "Reach as many people as possible." },
    { value: "OUTCOME_TRAFFIC", label: "Traffic", blurb: "Send people to a page or a chat." },
    { value: "OUTCOME_ENGAGEMENT", label: "Engagement", blurb: "Get messages, likes or event replies." },
    { value: "OUTCOME_LEADS", label: "Lead Gen", blurb: "Collect enquiries straight into the CRM." },
    { value: "OUTCOME_APP_PROMOTION", label: "App promotion", blurb: "Get installs or app activity." },
    { value: "OUTCOME_SALES", label: "Conversions", blurb: "Get purchases or sign-ups." },
  ],
  google: [
    { value: "SEARCH", label: "Search", blurb: "Text ads on Google's results pages." },
    { value: "DISPLAY", label: "Display", blurb: "Image ads across Google's network." },
    { value: "VIDEO", label: "Video", blurb: "Ads on YouTube." },
    { value: "PERFORMANCE_MAX", label: "Performance Max", blurb: "One campaign across every Google surface." },
    { value: "DEMAND_GEN", label: "Demand Gen", blurb: "Discovery, Gmail and YouTube feeds." },
    { value: "SHOPPING", label: "Shopping", blurb: "Product listings from a merchant feed." },
  ],
};

export const objectiveLabel = (provider: AdProviderKey, value: string | null) => {
  if (!value) return null;
  const found = CAMPAIGN_OBJECTIVES[provider]?.find((entry) => entry.value === value);
  return found ? found.label : value;
};

// ─── The draft, as the API describes it ─────────────────────────────────────

export interface CampaignDraftBudget {
  basis: CampaignBudgetBasis | null;
  budget_daily_minor: number | null;
  budget_lifetime_minor: number | null;
  set_figure: "daily" | "lifetime" | null;
  days: number | null;
}

export interface CampaignDraftWizard {
  steps: CampaignWizardStep[];
  // The furthest step reached, which is what the wizard reopens on.
  reached: CampaignWizardStep;
  completed: CampaignWizardStep[];
  // The step the API will accept next. The screen takes its order from this rather
  // than working it out again.
  next: CampaignWizardStep;
  can_publish: boolean;
}

export interface CampaignDraft {
  id: string;
  draft_status: CampaignDraftStatus;
  is_draft: boolean;
  provider: AdProviderKey;
  provider_name: string;
  external_id: string | null;
  live_at_platform: boolean;
  account: { id: string; external_id: string; name: string | null; currency: string | null } | null;
  currency: string | null;
  objective: string | null;
  name: string | null;
  budget: CampaignDraftBudget;
  schedule: { starts_at: string | null; ends_at: string | null; open_ended: boolean };
  audience: { ad_set_count: number; holds_targeting: string };
  creative: { id: string; name: string; type: string; headline: string | null; primary_text: string | null } | null;
  wizard: CampaignDraftWizard;
  publish_failed_reason: string | null;
  can_edit: boolean;
  can_delete: boolean;
  created_by: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CampaignDraftListResult {
  items: CampaignDraft[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
  steps: CampaignWizardStep[];
  note: string | null;
}

// ─── Mirroring the API's step-order guard ───────────────────────────────────
//
// The API refuses a step whose earlier steps are empty (409 STEP_OUT_OF_ORDER). These
// are the same completeness rules, so the wizard can disable a step rather than let
// someone fill it in and be refused. The API checks again either way — this only keeps
// the screen honest about what it will accept.
//
// `audience` is finished when the campaign has an ad set, because that is where the
// targeting actually lives (SRS 6.6); the draft carries the count for exactly this.
export const stepIsComplete = (draft: CampaignDraft, step: CampaignWizardStep): boolean => {
  switch (step) {
    case "platform":
      return !!draft.provider;
    case "account":
      return !!draft.account;
    case "objective":
      return !!draft.objective;
    case "name":
      return !!draft.name;
    case "budget":
      return (
        !!draft.budget.basis &&
        (draft.budget.basis === "daily"
          ? draft.budget.budget_daily_minor !== null
          : draft.budget.budget_lifetime_minor !== null)
      );
    case "schedule":
      // Only the start is required: a campaign with no end date is valid.
      return !!draft.schedule.starts_at;
    case "audience":
      return draft.audience.ad_set_count > 0;
    case "creatives":
      return !!draft.creative;
    case "review":
      return draft.wizard.reached === "review";
    default:
      return false;
  }
};

// Which earlier steps are still empty. Empty means this step may be written now, which
// is the same rule the API applies — so an earlier step can always be revisited and a
// later one never jumped to.
export const missingBefore = (draft: CampaignDraft, step: CampaignWizardStep): CampaignWizardStep[] => {
  const index = CAMPAIGN_WIZARD_STEPS.indexOf(step);
  return CAMPAIGN_WIZARD_STEPS.slice(0, index).filter((earlier) => !stepIsComplete(draft, earlier));
};

export const stepIsReachable = (draft: CampaignDraft, step: CampaignWizardStep): boolean => {
  if (LOCKED_STEPS.includes(step)) return false;
  return missingBefore(draft, step).length === 0;
};

// Why a step cannot be opened yet, in words a tooltip can carry.
export const stepBlockedReason = (draft: CampaignDraft, step: CampaignWizardStep): string | null => {
  if (LOCKED_STEPS.includes(step)) {
    return "The platform and the ad account are set when the draft is created and cannot be changed. Start a new draft instead.";
  }
  const missing = missingBefore(draft, step);
  if (!missing.length) return null;
  const names = missing.map((entry) => STEP_LABELS[entry]).join(", ");
  return `Finish ${names} first.`;
};

// ─── Client-side mirrors of the API's own field rules ───────────────────────
//
// Each of these is a rule the API enforces as well. They are repeated here so the error
// appears beside the field as it is typed, rather than after a save is refused.

export const budgetStepError = ({
  basis,
  amount,
  scheduleEndsAt,
  scheduleStartsAt,
}: {
  basis: CampaignBudgetBasis;
  amount: string;
  scheduleStartsAt: string | null;
  scheduleEndsAt: string | null;
}): string | null => {
  if (!amount.trim()) {
    return basis === "daily" ? "A daily budget needs a daily amount" : "A lifetime budget needs a total amount";
  }
  // The same conversion the form sends with, so what is checked is what is saved.
  if (minorFromInput(amount) === null) return "The budget must be a number more than 0";
  // The API refuses a lifetime budget on a campaign with no end date, because a total
  // with no period is not a budget. Said here first so the toggle explains itself.
  if (basis === "lifetime" && scheduleStartsAt && !scheduleEndsAt) {
    return "This campaign has no end date, so it can only take a daily budget. Set an end date on the Schedule step first.";
  }
  return null;
};

export const scheduleStepError = ({
  startsAt,
  endsAt,
  basis,
}: {
  startsAt: string;
  endsAt: string | null;
  basis: CampaignBudgetBasis | null;
}): string | null => {
  if (!startsAt) return "Choose the day this campaign starts";
  if (endsAt && startsAt > endsAt) return "The end date must be on or after the start date";
  // The other half of the same rule as above, from the schedule's side.
  if (basis === "lifetime" && !endsAt) return "A lifetime budget needs an end date";
  return null;
};

// ─── Errors from the API ────────────────────────────────────────────────────

export interface CampaignDraftErrorBody {
  message?: string;
  code?: string;
  data?: {
    missing_steps?: CampaignWizardStep[];
    next_step?: CampaignWizardStep;
    fields?: { field: string | null; message: string }[];
    creative_status?: string;
    // Publish only. `external_campaign_id` arrives with PUBLISH_NOT_CONFIRMED,
    // where it is the proof that a campaign may exist at the platform.
    external_campaign_id?: string;
    provider_reason?: string | null;
    retry_after_seconds?: number;
  };
}

export const draftErrorBody = (error: unknown): CampaignDraftErrorBody =>
  (error as { response?: { data?: CampaignDraftErrorBody } })?.response?.data ?? {};

// Advice the screen can add to the API's own message, for the codes where there is
// something useful to do next. The API's message is already plain English, so it leads.
export const DRAFT_ERROR_ADVICE: Record<string, string> = {
  STEP_OUT_OF_ORDER: "Go back and finish the earlier steps first.",
  STEP_NOT_EDITABLE: "Start a new draft to change the platform or the ad account.",
  CAMPAIGN_ALREADY_PUBLISHED: "This campaign is live. Change it from the campaigns table instead.",
  CAMPAIGN_DRAFT_NOT_EDITABLE: "This draft is being published. Wait for that to finish.",
  CREATIVE_NOT_READY: "Choose a creative that has finished uploading.",
  NOT_CONNECTED: "Connect the platform again in Ads Manager, then try again.",
  UNKNOWN_ACCOUNT: "Pick one of the ad accounts this organization has connected.",
  CAMPAIGN_DRAFT_NOT_FOUND: "This draft may have been discarded by someone else.",
  // Only ever shown for a refusal that names no field. One that names a field is
  // marked on the input itself, where adding "check the fields" would just repeat the
  // screen back at the person.
  VALIDATION_FAILED: "Nothing you entered is at fault here — this is a problem at our end. Please report it.",
};

// A validation error that names no field is not something the person can fix: it is
// about the shape of the request, not about what they filled in. Its message is written
// for a developer reading a validator, so it is replaced rather than shown.
const unfieldedValidationError = (body: CampaignDraftErrorBody) =>
  body.code === "VALIDATION_FAILED" && !(body.data?.fields ?? []).some((entry) => entry.field);

export const describeDraftError = (error: unknown, fallback = "That didn't work.") => {
  const body = draftErrorBody(error);
  // A validation error that names a field is already shown against that input, so it
  // takes the API's own message and no advice. One that names none is replaced outright:
  // its message is written for a developer reading a validator, not for the person who
  // pressed Save, and there is no field for them to go and look at.
  if (body.code === "VALIDATION_FAILED") {
    return unfieldedValidationError(body)
      ? `This step could not be saved. ${DRAFT_ERROR_ADVICE.VALIDATION_FAILED}`
      : body.message || fallback;
  }
  const advice = body.code ? DRAFT_ERROR_ADVICE[body.code] : undefined;
  const message = body.message || fallback;
  return advice ? `${message} ${advice}` : message;
};

// The per-field errors the API returns for a step, keyed by field name so a form can
// show each against its own input instead of one message at the top.
export const fieldErrorsOf = (error: unknown): Record<string, string> => {
  const fields = draftErrorBody(error).data?.fields ?? [];
  const out: Record<string, string> = {};
  for (const entry of fields) {
    if (entry.field) out[entry.field] = entry.message;
  }
  return out;
};

// ─── Reading a draft for the review page ────────────────────────────────────

export const DRAFT_STATUS_LABEL: Record<CampaignDraftStatus, string> = {
  draft: "Draft",
  pending_publish: "Publishing",
  published: "Published",
  publish_failed: "Publish failed",
};

// An ad set belonging to a draft, as the review page lists it.
export type CampaignDraftAdSet = AdSet;

// ─── Publishing ─────────────────────────────────────────────────────────────
//
// The publish is the only call in this wizard that reaches Meta or Google, and the
// only one that can create something that spends money. Its failures are therefore
// not all the same kind of failure, and the screen must not treat them as one.

export type PublishOutcome =
  // A campaign may exist at the platform but OrbitOps could not read it back.
  // Retrying could create a second one, so this never offers a plain "try again".
  | "unconfirmed"
  // The platform refused and said nothing was created. Fix and try again.
  | "refused"
  // The connection ended. Nothing to retry until the platform is connected again.
  | "reconnect"
  // Too soon, or one is already in flight. Wait, then the same button works.
  | "wait"
  // The draft is not finished, or is not in a state that can be published.
  | "not_ready"
  // Already published. Nothing was sent.
  | "already"
  | "unknown";

const PUBLISH_OUTCOMES: Record<string, PublishOutcome> = {
  PUBLISH_NOT_CONFIRMED: "unconfirmed",
  PROVIDER_REFUSED: "refused",
  RECONNECT_REQUIRED: "reconnect",
  NOT_CONNECTED: "reconnect",
  PUBLISH_TOO_SOON: "wait",
  PUBLISH_IN_PROGRESS: "wait",
  CAMPAIGN_DRAFT_INCOMPLETE: "not_ready",
  CAMPAIGN_NOT_PUBLISHABLE: "not_ready",
  FEATURE_DISABLED: "not_ready",
  PROVIDER_NOT_CONFIGURED: "not_ready",
  UNKNOWN_ACCOUNT: "not_ready",
  CAMPAIGN_ALREADY_PUBLISHED: "already",
};

export interface PublishFailure {
  outcome: PublishOutcome;
  code: string | null;
  // The API's own message, which is already plain English.
  message: string;
  // What the screen adds, where there is something to do next.
  advice: string | null;
  // The platform's own error code, for the tooltip. Never shown as the message:
  // it is the platform's vocabulary, not a person's.
  providerReason: string | null;
  // Present on an unconfirmed publish: the id the platform gave back.
  externalId: string | null;
  retryAfterSeconds: number | null;
}

const PUBLISH_ADVICE: Record<PublishOutcome, string | null> = {
  unconfirmed: null, // Said at length on screen instead; a single line is not enough.
  refused: "Nothing was created. Fix what the platform objected to and publish again.",
  reconnect: "Connect the platform again in Ads Manager, then publish from here.",
  wait: "Wait a few seconds, then try once more.",
  not_ready: "Finish the steps the wizard still marks unfinished, then publish.",
  already: "This campaign is live. Change it from the campaigns table instead.",
  unknown: null,
};

export const publishFailureOf = (error: unknown): PublishFailure => {
  const body = draftErrorBody(error);
  const code = body.code ?? null;
  const outcome = (code && PUBLISH_OUTCOMES[code]) || "unknown";
  const seconds = Number(body.data?.retry_after_seconds);
  return {
    outcome,
    code,
    message: body.message || "This campaign was not published.",
    advice: PUBLISH_ADVICE[outcome],
    providerReason: body.data?.provider_reason ?? null,
    externalId: body.data?.external_campaign_id ?? null,
    retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null,
  };
};
