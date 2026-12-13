// SRS 7.6 (BI-X1): the recurring billing arrangements an organization sets up against
// its own clients.
//
// The shapes here mirror the API's, converted to camelCase in `mappers.ts` the same way
// the invoices, quotes, credit notes, clients and products libraries do it.
//
// **The three rules worth stating up front, because each one is a way a screen could
// mislead a tenant about money.**
//
// A schedule is an INSTRUCTION, not a document. It has no number, nothing is owed on it,
// and it is never sent, paid or filed. What it produces are ordinary invoices that stand
// on their own.
//
// Its lines are FROZEN when it is made. A run never reads the catalogue, so a repriced
// item does not change what a client is billed — that would be a price change nobody
// approved, applied with nobody present. A tenant who wants today's prices asks for them
// through the refresh action, which is why that action exists and is never automatic.
//
// Its total is an ESTIMATE and is never stored. The server works it out on read, against
// the client and the seller as they are today, and the invoice a run raises works it out
// again on the day it is raised. Every screen that shows the figure has to say so.

import type { InvoiceTaxLine, InvoiceTaxMode } from "@/lib/invoices/types";

// ─── Frequency ───────────────────────────────────────────────────────────────

export type ScheduleFrequency = "weekly" | "monthly" | "quarterly" | "yearly";

export const SCHEDULE_FREQUENCIES: ScheduleFrequency[] = [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
];

export const SCHEDULE_FREQUENCY_LABEL: Record<ScheduleFrequency, string> = {
  weekly: "Every week",
  monthly: "Every month",
  quarterly: "Every 3 months",
  yearly: "Every year",
};

// How often, said as the row in a list would say it.
export const SCHEDULE_FREQUENCY_SHORT: Record<ScheduleFrequency, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

export const scheduleFrequencyLabel = (frequency: string): string =>
  SCHEDULE_FREQUENCY_SHORT[frequency as ScheduleFrequency] ?? frequency;

// ─── Status ──────────────────────────────────────────────────────────────────

// Four, and `finished` and `cancelled` are deliberately different: finished means the
// arrangement reached its own end date and did everything asked of it, cancelled means
// somebody stopped it early. A tenant looking at a client's history needs to tell those
// apart, and one "ended" state would make them look the same.
export type ScheduleStatus = "active" | "paused" | "finished" | "cancelled";

export type ScheduleStatusFilter = ScheduleStatus | "all";

export const SCHEDULE_STATUSES: ScheduleStatus[] = [
  "active",
  "paused",
  "finished",
  "cancelled",
];

export const SCHEDULE_STATUS_LABEL: Record<ScheduleStatus, string> = {
  active: "Active",
  paused: "Paused",
  finished: "Finished",
  cancelled: "Cancelled",
};

export const SCHEDULE_STATUS_HELP: Record<ScheduleStatus, string> = {
  active: "Running. It will raise its next invoice on the date shown.",
  paused: "Stopped for now. Nothing is raised while it is paused, and resuming starts from today rather than billing the months it missed.",
  finished: "It reached its end date and has done everything it was asked to. It is not checked again.",
  cancelled: "Stopped for good. The invoices it already raised stay exactly as they are.",
};

export const SCHEDULE_STATUS_VARIANT: Record<
  ScheduleStatus,
  "default" | "secondary" | "outline" | "warning" | "destructive" | "success"
> = {
  active: "success",
  paused: "warning",
  finished: "outline",
  cancelled: "destructive",
};

export const SCHEDULE_STATUS_FILTERS: Array<{ value: ScheduleStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "finished", label: "Finished" },
  { value: "cancelled", label: "Cancelled" },
];

// A status the server knows about but this build does not: shown as-is rather than
// dropped, so an unfamiliar value never reads as an empty cell.
export const scheduleStatusLabel = (status: string): string =>
  SCHEDULE_STATUS_LABEL[status as ScheduleStatus] ?? status;

export const scheduleStatusVariant = (
  status: string,
): "default" | "secondary" | "outline" | "warning" | "destructive" | "success" =>
  SCHEDULE_STATUS_VARIANT[status as ScheduleStatus] ?? "secondary";

// ─── What can be done to it ──────────────────────────────────────────────────

// Worked out from the status in one place, so the list, the detail and the form all agree
// about which buttons exist. These mirror the service's own status sets; the server is
// still the authority and refuses anything these let through.
//
// A finished or cancelled arrangement is history: changing what a stopped arrangement
// says it would bill rewrites the record of what was agreed.
export const isScheduleEditable = (status: ScheduleStatus): boolean =>
  status === "active" || status === "paused";

export const isSchedulePausable = (status: ScheduleStatus): boolean => status === "active";

export const isScheduleResumable = (status: ScheduleStatus): boolean => status === "paused";

export const isScheduleCancellable = (status: ScheduleStatus): boolean =>
  status === "active" || status === "paused";

// Refreshing prices replaces agreed figures, so it is offered only where an edit is.
export const isScheduleRefreshable = (status: ScheduleStatus): boolean =>
  isScheduleEditable(status);

// Only one that has never raised an invoice may be deleted; the server refuses the rest
// and says to cancel instead, which stops the billing and keeps the record.
export const isScheduleDeletable = (schedule: {
  status: ScheduleStatus;
  occurrencesCount: number;
}): boolean => isScheduleEditable(schedule.status) && schedule.occurrencesCount === 0;

// ─── Its lines ───────────────────────────────────────────────────────────────

// Every column is a snapshot taken when the line was written. `productId` is the one
// back-link that IS read to change a figure — that is what refresh reads — and it is safe
// only because that happens when a person asks and never on a run.
export interface ScheduleLineItem {
  id: string;
  productId: string | null;
  description: string;
  hsnSacCode: string | null;
  quantity: number;
  unit: string | null;
  rateMinor: number;
  discountMinor: number;
  lineTotalMinor: number;
  taxRateId: string | null;
  taxRateBp: number | null;
  taxRatePercent: number | null;
  taxRateName: string | null;
  sortOrder: number;
}

// ─── Whom it is for ──────────────────────────────────────────────────────────

export interface ScheduleClient {
  id: string;
  companyName: string;
  contactPerson: string | null;
  email: string | null;
  status: string;
}

// ─── What the next invoice would come to ─────────────────────────────────────

// **An estimate, and the type says so.** The server computes this on read and stores
// nothing: a total kept against a standing instruction would be a figure nobody agreed to
// and nobody owed, and it would be wrong the moment a tax rule or the client's place of
// supply moved, with no event to correct it.
//
// `estimated` comes from the server rather than being assumed here, so if the server ever
// starts sending a committed figure this does not quietly keep calling it an estimate.
export interface ScheduleNextInvoicePreview {
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMode: InvoiceTaxMode;
  taxLines: InvoiceTaxLine[];
  taxTotalMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  roundOffApplied: boolean;
  roundOffMinor: number;
  totalMinor: number;
  placeOfSupplyStateCode: string | null;
  estimated: boolean;
}

// ─── The schedule ────────────────────────────────────────────────────────────

export interface InvoiceSchedule {
  id: string;
  publicId: string | null;
  // There is no number on an arrangement, so the name is how it is found and talked
  // about. Required for that reason: an unnamed row in a list of standing instructions is
  // one nobody can safely stop.
  name: string;
  status: ScheduleStatus;
  clientId: string;
  client: ScheduleClient | null;
  frequency: ScheduleFrequency;
  startDate: string | null;
  // Null is a real answer and the common one: an open-ended arrangement that runs until
  // somebody cancels it.
  endDate: string | null;
  // **The month-end rule lives here.** The day of the month the arrangement is anchored
  // to, kept apart from `nextRunDate` because the next run cannot carry it: a monthly
  // arrangement anchored on the 31st runs on the 28th of February, and if the next date
  // were the only record, March would be computed from the 28th and the arrangement would
  // have quietly moved to the 28th for good.
  //
  // For a weekly arrangement this is a weekday, 0 Sunday to 6 Saturday, not a date.
  anchorDay: number | null;
  nextRunDate: string | null;
  lastRunDate: string | null;
  occurrencesCount: number;
  autoSend: boolean;
  currency: string;
  // Fixed when the arrangement was made: no run has anybody present to type today's rate.
  exchangeRate: number | null;
  discountMinor: number;
  // Null means "use the client's own terms".
  paymentTermsDays: number | null;
  notes: string | null;
  terms: string | null;
  templateId: string | null;
  cancelReason: string | null;
  pausedAt: string | null;
  cancelledAt: string | null;
  // When the agreed prices were last deliberately replaced with the catalogue's. Null
  // means never, which is the normal and correct state.
  linesRefreshedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

// The list sends the client block but no lines and no preview: computing a preview per row
// would read the lines and the settings for every arrangement on the page to produce a
// figure nobody owes.
export type InvoiceScheduleRow = InvoiceSchedule;

export interface InvoiceScheduleDetail extends InvoiceSchedule {
  lineItems: ScheduleLineItem[];
  nextInvoicePreview: ScheduleNextInvoicePreview | null;
}

// ─── What refresh-lines answers ──────────────────────────────────────────────

// One line's before and after. `status` is the server's own word for what happened to it:
//
//   updated    the catalogue moved the price, the tax or the capped discount;
//   unchanged  the catalogue agrees with what was already agreed;
//   skipped    there was nothing to read — a typed line with no catalogue item, or an item
//              that has been retired or removed. The agreed price stands, and `reason`
//              says which of those it was.
//
// The before/after figures are absent on a skipped line, because nothing was compared.
export type ScheduleLineChangeStatus = "updated" | "unchanged" | "skipped";

export interface ScheduleLineChange {
  // 1-based, as the server counts it, so it reads as "line 2" to a person.
  line: number;
  description: string;
  status: ScheduleLineChangeStatus;
  reason: string | null;
  rateMinorBefore: number | null;
  rateMinorAfter: number | null;
  taxRateBpBefore: number | null;
  taxRateBpAfter: number | null;
  lineTotalMinorBefore: number | null;
  lineTotalMinorAfter: number | null;
}

// What the refresh call gives back: the arrangement as it now stands, and line by line
// what moved. Returned rather than left for the tenant to compare by eye, because this is
// the one action in billing that deliberately replaces an agreed price.
export interface ScheduleLinesRefresh {
  schedule: InvoiceScheduleDetail;
  changes: ScheduleLineChange[];
}

export const refreshChangeCounts = (changes: ScheduleLineChange[]) => ({
  updated: changes.filter((change) => change.status === "updated").length,
  unchanged: changes.filter((change) => change.status === "unchanged").length,
  skipped: changes.filter((change) => change.status === "skipped").length,
});

// ─── What the form sends ─────────────────────────────────────────────────────

// Identical to an invoice line's, because the server reuses the invoice's own line schema
// for a schedule line so the two can never drift.
export type ScheduleLineInput = import("@/lib/invoices/types").InvoiceLineInput;

export interface InvoiceScheduleInput {
  name?: string;
  client_id?: number;
  frequency?: ScheduleFrequency;
  start_date?: string;
  end_date?: string | null;
  line_items?: ScheduleLineInput[];
  discount_minor?: number;
  round_off_applied?: boolean;
  currency?: string;
  exchange_rate?: number;
  payment_terms_days?: number | null;
  auto_send?: boolean;
  template_id?: number | null;
  notes?: string | null;
  terms?: string | null;
}

// There is deliberately no `shipping_minor`: a recurring arrangement bills the same thing
// each cycle, and a per-cycle delivery charge belongs on a line that describes it. The
// server's schema is strict, so sending one would be refused outright.

export interface CancelScheduleInput {
  cancel_reason?: string | null;
}

// ─── Refusals ────────────────────────────────────────────────────────────────

// The codes the server answers with, turned into something a person can act on. Anything
// unlisted falls back to the server's own message, which is already written for a tenant.
const SCHEDULE_ERROR_MESSAGE: Record<string, string> = {
  INVOICE_SCHEDULE_NOT_FOUND: "That recurring schedule no longer exists.",
  INVOICE_SCHEDULE_LOCKED:
    "This schedule has stopped, so its terms can't be changed. Make a new one to start billing again.",
  INVOICE_SCHEDULE_HAS_RUN:
    "This schedule has already raised invoices, so it can't be deleted. Cancel it instead — that stops the billing and keeps the record.",
  INVOICE_SCHEDULE_NOT_ACTIVE: "This schedule isn't running, so there is nothing to pause.",
  INVOICE_SCHEDULE_NOT_PAUSED: "This schedule isn't paused, so there is nothing to resume.",
  INVOICE_SCHEDULE_ALREADY_CANCELLED: "This schedule was already cancelled.",
  INVOICE_SCHEDULE_FINISHED: "This schedule already finished on its own end date.",
  INVOICE_SCHEDULE_NEVER_RUNS:
    "With those dates this schedule would never bill anything. Check the start and end dates.",
  INVOICE_SCHEDULE_TOTAL_NEGATIVE:
    "The discount is larger than the lines come to, so each invoice would be for less than nothing.",
  END_BEFORE_START: "The end date can't be before the start date.",
  CLIENT_INACTIVE:
    "That client is archived, so a new recurring schedule can't be set up against it.",
  TAX_RATE_RETIRED: "One of the tax rates on these lines has been retired. Choose a current one.",
  INVOICE_TEMPLATE_NOT_FOUND: "That look has been deleted. Choose another one.",
};

export const scheduleErrorMessage = (error: any, fallback: string): string => {
  const body = error?.response?.data;
  const code = body?.code;
  if (code && SCHEDULE_ERROR_MESSAGE[code]) return SCHEDULE_ERROR_MESSAGE[code];
  if (typeof body?.message === "string" && body.message) return body.message;
  return fallback;
};

// How many invoices a schedule has already raised, for the refusal that carries it: the
// server sends the count so a dialog can say "cancel it instead" rather than making the
// tenant go and count.
export const scheduleRunCountFromError = (error: any): number | null => {
  const count = error?.response?.data?.data?.occurrences_count;
  const number = Number(count);
  return Number.isFinite(number) ? number : null;
};

// ─── Run history ─────────────────────────────────────────────────────────────

// What the worker did on one cycle. The server keeps a row for every cycle it touched,
// not only the ones that billed, because "why was January not billed" has to have an
// answer.
export type ScheduleRunOutcome = "raised" | "failed" | "skipped_feature" | "skipped_tenant";

// Plain words for each outcome. A tenant reading this list is asking whether a client was
// billed, so "Billed" and "Not billed" lead, and the machine word never reaches a screen.
export const RUN_OUTCOME_LABEL: Record<ScheduleRunOutcome, string> = {
  raised: "Billed",
  failed: "Failed",
  skipped_feature: "Skipped",
  skipped_tenant: "Skipped",
};

export const RUN_OUTCOME_HELP: Record<ScheduleRunOutcome, string> = {
  raised: "An invoice was raised for this cycle.",
  failed: "The invoice could not be raised. Three of these in a row pause the schedule.",
  skipped_feature:
    "Billing was switched off for your organization when this cycle came round, so nothing was raised. A skipped cycle is not billed later.",
  skipped_tenant:
    "Your account was not in a state that allows billing when this cycle came round. A skipped cycle is not billed later.",
};

export const isRunOutcome = (value: unknown): value is ScheduleRunOutcome =>
  value === "raised" || value === "failed" || value === "skipped_feature" || value === "skipped_tenant";

export interface ScheduleRun {
  id: string;
  // The cycle billed for, not the day the worker ran. A catch-up raises for an earlier
  // period than the date it ran on, and the period is what a client's query is about.
  periodStartDate: string | null;
  outcome: ScheduleRunOutcome;
  ranAt: string | null;
  // Only ever set on a raised row.
  invoiceId: string | null;
  invoiceNumber: string | null;
  // The worker's own words and its refusal code, so a screen shows the real reason rather
  // than a general one of its own invention.
  reason: string | null;
  reasonCode: string | null;
  // Cycles this run deliberately jumped. The worker raises exactly one invoice however far
  // behind it is, so anything above zero is billing that will never happen.
  cyclesSkipped: number;
  nextRunDate: string | null;
}

export interface ScheduleRunHistory {
  runs: ScheduleRun[];
  // Counted from the newest row back, the same way the worker counts it when it decides to
  // pause. Null when the page being read is not the newest one, where a streak would be
  // the middle of a run of failures rather than the current one.
  consecutiveFailures: number | null;
  lastFailure: { reason: string | null; reasonCode: string | null } | null;
}
