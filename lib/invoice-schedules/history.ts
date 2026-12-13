// Why a recurring arrangement stopped, and what it has billed so far.
//
// Two independent sources, and they answer different questions:
//
//   The schedule's own `/runs` endpoint is the ledger: one row per cycle the worker
//   touched, carrying the invoice it raised, the cycles it skipped, and the refusal that
//   stopped it with its code. That is where a run history comes from, and it covers
//   cycles that did NOT bill as well as the ones that did.
//
//   The `billing.schedule_paused` notification the worker sends when an arrangement
//   stops itself. This file reads that, because a pause is a push the tenant may have
//   seen before opening the screen, and its payload states the reason and the
//   consecutive-failure count in the worker's own words.
//
// The two agree when both are present; where only the notification survives — an older
// pause, or a history that would not load — it alone can still say why. Where neither
// does, the screens say so plainly rather than printing a plausible-sounding reason,
// because a guess about why a client is not being billed is worse than an admission.

import type { AppNotification } from "@/lib/usage/types";
import type { InvoiceSchedule } from "./types";

// What the worker says when it pauses an arrangement itself.
const SCHEDULE_PAUSED_NOTICE = "billing.schedule_paused";

// The reasons the worker gives, as its notification payload spells them.
export type SchedulePauseReason = "consecutive_failures" | "client_inactive";

export interface SchedulePauseExplanation {
  reason: SchedulePauseReason | null;
  // How many attempts in a row failed before it gave up. Only on a failure pause.
  consecutiveFailures: number | null;
  // The refusal's own code, e.g. INVOICE_TAX_NOT_READY. Shown as well as the message,
  // because a code is what somebody searches for or quotes to support.
  reasonCode: string | null;
  // The real message the worker recorded, straight from the notification. Never written
  // here: a generic stand-in would hide which of several problems actually stopped it.
  message: string | null;
  at: string | null;
}

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

const asNumber = (value: unknown): number | null => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

// The worker's own pause notice for this arrangement, newest first. Matched on the
// schedule id in the payload rather than on the link, because the link points at the
// invoice screen and several arrangements can pause in the same week.
export const findSchedulePauseNotice = (
  notifications: AppNotification[],
  scheduleId: string,
): AppNotification | null => {
  const matches = notifications.filter((notice) => {
    if (notice.type !== SCHEDULE_PAUSED_NOTICE) return false;
    const payload = notice.payload ?? {};
    return String((payload as Record<string, unknown>).schedule_id ?? "") === String(scheduleId);
  });
  if (!matches.length) return null;
  return matches.reduce((newest, notice) =>
    (notice.createdAt ?? "") > (newest.createdAt ?? "") ? notice : newest,
  );
};

export const explainSchedulePause = (
  notice: AppNotification | null,
): SchedulePauseExplanation | null => {
  if (!notice) return null;
  const payload = (notice.payload ?? {}) as Record<string, unknown>;
  const reason = asString(payload.reason);
  return {
    reason:
      reason === "consecutive_failures" || reason === "client_inactive"
        ? (reason as SchedulePauseReason)
        : null,
    consecutiveFailures: asNumber(payload.consecutive_failures),
    reasonCode: asString(payload.reason_code),
    // The worker's own sentence, which already names the problem and the client.
    message: asString(notice.message) ?? asString(notice.title),
    at: notice.createdAt,
  };
};

// ─── Who paused it ───────────────────────────────────────────────────────────

// A person pausing an arrangement and the worker giving up on it both leave it `paused`,
// and the difference is the whole thing a tenant needs to know: one was a decision, the
// other is a problem waiting to be fixed. Showing "Paused" for both — which is what a
// plain status badge does — is the exact failure this screen is meant to avoid.
//
// There is no stored flag saying which, so it is inferred: the worker's pause notice is
// the only positive evidence, and without it the honest answer is "we cannot tell from
// here" rather than "a person did it".
export type SchedulePauseOrigin = "system" | "person" | "unknown";

export const pauseOriginOf = (
  schedule: Pick<InvoiceSchedule, "status" | "pausedAt">,
  explanation: SchedulePauseExplanation | null,
): SchedulePauseOrigin => {
  if (schedule.status !== "paused") return "unknown";
  if (explanation) return "system";
  return "unknown";
};

// The headline for a paused arrangement, in plain words.
export const pauseHeadline = (explanation: SchedulePauseExplanation | null): string => {
  if (!explanation) return "This schedule is paused";
  if (explanation.reason === "client_inactive") {
    return "This schedule paused itself because its client was archived";
  }
  if (explanation.reason === "consecutive_failures") {
    const count = explanation.consecutiveFailures;
    return count
      ? `This schedule paused itself after ${count} failed attempts in a row`
      : "This schedule paused itself after repeated failed attempts";
  }
  return "This schedule paused itself";
};

// What to do about it. Tied to the refusal's code where the code tells us something
// actionable, because "fix the thing that is broken" is more use than "it failed".
const CODE_ADVICE: Record<string, string> = {
  INVOICE_TAX_NOT_READY:
    "Set your GST state in Billing settings, or add the client's place of supply, then resume it.",
  INVOICE_HAS_NO_LINES: "Add at least one line to the schedule, then resume it.",
  INVOICE_NOT_POSITIVE:
    "Each invoice would come to nothing. Check the lines and the discount, then resume it.",
  CLIENT_INACTIVE:
    "Make the client active again, or make a new schedule for whoever is being billed now.",
};

export const pauseAdvice = (explanation: SchedulePauseExplanation | null): string | null => {
  if (!explanation) return null;
  if (explanation.reasonCode && CODE_ADVICE[explanation.reasonCode]) {
    return CODE_ADVICE[explanation.reasonCode];
  }
  if (explanation.reason === "client_inactive") return CODE_ADVICE.CLIENT_INACTIVE;
  return "Fix what the message above describes, then resume it. It will bill from today, not for the cycles it missed.";
};

// ─── What it has billed ──────────────────────────────────────────────────────

// The run record a tenant's own panel can see. Deliberately small: these two fields are
// real, and the per-cycle ledger behind them is not exposed, so nothing here pretends to
// be a full history.
export interface ScheduleRunSummary {
  // How many invoices this arrangement has raised. Written by the worker, so it is the
  // real count and not a guess from dates.
  invoicesRaised: number;
  // The cycle the last invoice was raised for — the period billed, not the day the worker
  // happened to run.
  lastRunDate: string | null;
  nextRunDate: string | null;
  hasEverRun: boolean;
}

export const runSummaryOf = (schedule: InvoiceSchedule): ScheduleRunSummary => ({
  invoicesRaised: schedule.occurrencesCount,
  lastRunDate: schedule.lastRunDate,
  nextRunDate: schedule.nextRunDate,
  hasEverRun: schedule.occurrencesCount > 0,
});

// The per-cycle history is read from the schedule's own `/runs` endpoint, which reports
// every cycle the worker touched -- raised, failed and skipped alike -- with the invoice
// it raised or the refusal that stopped it. Kept as a named constant because the screens
// that show a run history should not have to guess whether one can be fetched.
export const PER_CYCLE_HISTORY_AVAILABLE = true;
