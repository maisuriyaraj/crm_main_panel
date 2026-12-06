// Editing, archiving and duplicating a campaign that already exists at Meta or
// Google (SRS 6.5, AD-T5).
//
// These act on the other side of the line the wizard works on: the wizard owns a
// campaign nobody has paid for yet, and these own one that is live. Two of the three
// call a platform and wait for it to confirm, so the rules here are the toggle's and
// the publish's rules, for the same reason — a budget that says one thing on screen
// while the platform spends another is the worst outcome these actions have.
import { inputFromMinor, minorFromInput } from "./ad-sets";
import type { AdCampaignRow } from "@/lib/store/slices/adIntegrationsSlice";

// Which words from a platform mean "retired". Meta says `archived`, Google says
// `removed`; both are one-way, and the API treats either as already done.
const RETIRED = ["archived", "removed", "deleted"];

export const isRetired = (row: AdCampaignRow) =>
  RETIRED.includes(String(row.provider_status ?? "").toLowerCase());

// Whether a row may be edited or archived at all. A campaign the platform has
// already retired cannot be changed — the API refuses it with CAMPAIGN_ARCHIVED —
// and one it has never reported a status for is not safely actionable either.
export const canEditCampaign = (row: AdCampaignRow) => !isRetired(row);
export const canArchiveCampaign = (row: AdCampaignRow) => !isRetired(row);

// ─── The edit form's own rules, mirrored from the API ───────────────────────
//
// Each of these is a rule the API enforces as well. They are repeated here so the
// error shows beside the field before Save, rather than after a refusal — and, for
// the budget, so the form never sends a figure the platform would reject.

export type CampaignEditBasis = "daily" | "lifetime";

export interface CampaignEditDraft {
  name: string;
  basis: CampaignEditBasis;
  amount: string;
  startsAt: string;
  endsAt: string;
}

// What the row says today, as the form's starting point. The schedule shown is the
// one the wizard set (`schedule_*` on the API side), which the table exposes as
// `starts_at` / `ends_at`.
export const editDraftFrom = (row: AdCampaignRow): CampaignEditDraft => {
  const basis: CampaignEditBasis = row.budget_basis === "lifetime" ? "lifetime" : "daily";
  return {
    name: row.name ?? "",
    basis,
    amount: inputFromMinor(basis === "lifetime" ? row.budget_lifetime_minor : row.budget_daily_minor),
    startsAt: row.starts_at ?? "",
    endsAt: row.ends_at ?? "",
  };
};

export const editNameError = (name: string): string | null => {
  if (!name.trim()) return "A campaign needs a name";
  if (name.trim().length > 255) return "That name is too long";
  return null;
};

export const editBudgetError = ({ basis, amount, endsAt }: CampaignEditDraft): string | null => {
  if (!amount.trim()) {
    return basis === "daily" ? "A daily budget needs a daily amount" : "A lifetime budget needs a total amount";
  }
  // The same conversion the form sends with, so what is checked is what is saved.
  if (minorFromInput(amount) === null) return "The budget must be a number more than 0";
  // The API refuses a lifetime budget with no end date, because a total with no
  // period is not a budget. Said here so the choice explains itself.
  if (basis === "lifetime" && !endsAt) {
    return "A lifetime budget needs an end date. Set one below, or choose a daily budget.";
  }
  return null;
};

export const editScheduleError = ({ startsAt, endsAt, basis }: CampaignEditDraft): string | null => {
  if (!startsAt) return "Choose the day this campaign starts";
  if (endsAt && startsAt > endsAt) return "The end date must be on or after the start date";
  if (basis === "lifetime" && !endsAt) return "A lifetime budget needs an end date";
  return null;
};

// Only what actually changed. The API builds its platform update from what it is
// given, so sending an unchanged field would rewrite it to the same value for
// nothing — and `NOTHING_TO_UPDATE` is a real refusal, so an untouched form must
// not be submitted at all.
export const editChangesOf = (
  draft: CampaignEditDraft,
  original: CampaignEditDraft,
): Record<string, string | number | null> => {
  const changes: Record<string, string | number | null> = {};
  if (draft.name.trim() !== original.name.trim()) changes.name = draft.name.trim();

  const amountMinor = minorFromInput(draft.amount);
  const basisChanged = draft.basis !== original.basis;
  const amountChanged = draft.amount.trim() !== original.amount.trim();
  if ((basisChanged || amountChanged) && amountMinor !== null) {
    changes.budget_basis = draft.basis;
    // Exactly one figure travels. The API stores one and works the other out, so
    // sending both would be two answers to one question.
    if (draft.basis === "daily") changes.budget_daily_minor = amountMinor;
    else changes.budget_lifetime_minor = amountMinor;
  }

  if (draft.startsAt !== original.startsAt) changes.schedule_starts_at = draft.startsAt;
  if (draft.endsAt !== original.endsAt) {
    // An emptied end date is sent as null rather than left out: null is the only
    // way to turn a dated run into an open-ended one.
    changes.schedule_ends_at = draft.endsAt || null;
  }
  return changes;
};

export const hasEditChanges = (draft: CampaignEditDraft, original: CampaignEditDraft) =>
  Object.keys(editChangesOf(draft, original)).length > 0;

// ─── Errors from these three routes ─────────────────────────────────────────

export interface CampaignManageErrorBody {
  message?: string;
  code?: string;
  data?: {
    provider_reason?: string | null;
    provider_status?: string | null;
    retry_after_seconds?: number;
    details?: { fields?: { field: string | null; message: string }[] };
  };
}

export const manageErrorBody = (error: unknown): CampaignManageErrorBody =>
  (error as { response?: { data?: CampaignManageErrorBody } })?.response?.data ?? {};

// Advice the screen adds to the API's own message, for the codes where there is
// something useful to do next. The API's message is already plain English and leads.
const MANAGE_ADVICE: Record<string, string> = {
  CAMPAIGN_NOT_PUBLISHED: "This campaign has not been published yet. Change it in the create wizard instead.",
  CAMPAIGN_ARCHIVED: "An archived campaign cannot be changed at either platform.",
  RECONNECT_REQUIRED: "Connect the platform again in Ads Manager, then try again.",
  NOT_CONNECTED: "Connect the platform again in Ads Manager, then try again.",
  CHANGE_TOO_SOON: "Wait a few seconds, then try once more.",
  NOTHING_TO_UPDATE: "Change at least one field first.",
  ARCHIVE_NOT_CONFIRMED: "Check the campaign in the ad platform before trying again.",
  PROVIDER_NOT_CONFIGURED: "OrbitOps' own credentials for this platform are not set up yet.",
};

export interface CampaignManageFailure {
  code: string | null;
  message: string;
  advice: string | null;
  // The platform's own error code, for a tooltip. Never the message itself: it is
  // the platform's vocabulary, not a person's.
  providerReason: string | null;
  retryAfterSeconds: number | null;
  // Per-field messages, so the edit form can show each against its own input.
  fieldErrors: Record<string, string>;
}

export const manageFailureOf = (error: unknown, fallback: string): CampaignManageFailure => {
  const body = manageErrorBody(error);
  const code = body.code ?? null;
  const seconds = Number(body.data?.retry_after_seconds);
  const fieldErrors: Record<string, string> = {};
  for (const entry of body.data?.details?.fields ?? []) {
    if (entry.field) fieldErrors[entry.field] = entry.message;
  }
  return {
    code,
    message: body.message || fallback,
    advice: code ? (MANAGE_ADVICE[code] ?? null) : null,
    providerReason: body.data?.provider_reason ?? null,
    retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null,
    fieldErrors,
  };
};

export const describeManageFailure = (failure: CampaignManageFailure) =>
  [failure.message, failure.advice].filter(Boolean).join(" ");
