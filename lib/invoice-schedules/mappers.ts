// Wire format in, panel shapes out. The same split the invoices, quotes, credit notes,
// clients and products mappers use: snake_case on the wire, camelCase in the panel,
// converted in exactly one place so no component ever reads a raw API field.

import {
  TEMPLATE_CHOICE_DEFAULT,
  TEMPLATE_CHOICE_NONE,
} from "@/lib/invoice-templates/types";
import {
  majorToMinor,
  parseQuantity,
  type InvoiceLineUnit,
  type InvoiceTaxLine,
  type InvoiceTaxMode,
} from "@/lib/invoices/types";
import {
  isRunOutcome,
} from "./types";
import type {
  CancelScheduleInput,
  InvoiceSchedule,
  InvoiceScheduleDetail,
  InvoiceScheduleInput,
  InvoiceScheduleRow,
  ScheduleClient,
  ScheduleFrequency,
  ScheduleLineChange,
  ScheduleLineInput,
  ScheduleLineItem,
  ScheduleLinesRefresh,
  ScheduleNextInvoicePreview,
  ScheduleRun,
  ScheduleRunHistory,
  ScheduleStatus,
} from "./types";

type Row = Record<string, any>;

const text = (value: any): string | null =>
  value === undefined || value === "" ? null : value ?? null;
const num = (value: any, fallback = 0): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};
const nullableNum = (value: any): number | null => {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const idOrNull = (value: any): string | null =>
  value === null || value === undefined ? null : String(value);

export const mapScheduleLineFromApi = (raw: Row = {}): ScheduleLineItem => {
  const bp = nullableNum(raw.tax_rate_bp);
  return {
    id: String(raw.id),
    productId: idOrNull(raw.product_id),
    description: raw.description ?? "",
    hsnSacCode: text(raw.hsn_sac_code),
    quantity: num(raw.quantity, 1),
    unit: (raw.unit as InvoiceLineUnit) ?? null,
    rateMinor: num(raw.rate_minor),
    discountMinor: num(raw.discount_minor),
    lineTotalMinor: num(raw.line_total_minor),
    taxRateId: idOrNull(raw.tax_rate_id),
    taxRateBp: bp,
    // Basis points are what the server stores; a percent is what a screen shows.
    // 1800 → 18. Derived rather than asked for, because the API sends only the one.
    taxRatePercent: bp === null ? null : bp / 100,
    taxRateName: text(raw.tax_rate_name),
    sortOrder: num(raw.sort_order),
  };
};

const mapScheduleClientFromApi = (raw: Row | null | undefined): ScheduleClient | null => {
  if (!raw) return null;
  return {
    id: String(raw.id),
    companyName: raw.company_name ?? "",
    contactPerson: text(raw.contact_person),
    email: text(raw.email),
    status: raw.status ?? "active",
  };
};

// The same slab shape an invoice's tax lines use, because these ARE what the raised
// invoice will charge — the server builds both with one function, so reading them into a
// second shape here would be two ways to describe one thing.
const mapTaxLinesFromApi = (raw: any): InvoiceTaxLine[] => {
  if (!Array.isArray(raw)) return [];
  return raw.map((line: Row) => ({
    tax: String(line.tax ?? ""),
    rateBp: num(line.rate_bp),
    // The percent as the server states it, falling back to deriving it from basis
    // points (900 → 9). Both are read because a slab printed as 0% beside the invoice
    // that will charge 18% is worse than any missing field.
    ratePercent:
      line.rate_percent === undefined || line.rate_percent === null
        ? num(line.rate_bp) / 100
        : num(line.rate_percent),
    taxableMinor: num(line.taxable_minor),
    amountMinor: num(line.amount_minor),
  }));
};

// The next invoice's figures. Absent on a list row, and null rather than a zeroed object
// when it is: a screen must be able to tell "no estimate was sent" from "the estimate is
// zero", because showing a confident 0.00 for the first would be a lie about money.
export const mapSchedulePreviewFromApi = (
  raw: Row | null | undefined,
): ScheduleNextInvoicePreview | null => {
  if (!raw) return null;
  return {
    currency: raw.currency ?? "INR",
    subtotalMinor: num(raw.subtotal_minor),
    discountMinor: num(raw.discount_minor),
    taxMode: (raw.tax_mode as InvoiceTaxMode) ?? "none",
    taxLines: mapTaxLinesFromApi(raw.tax_lines),
    taxTotalMinor: num(raw.tax_total_minor),
    cgstMinor: num(raw.cgst_minor),
    sgstMinor: num(raw.sgst_minor),
    igstMinor: num(raw.igst_minor),
    roundOffApplied: raw.round_off_applied === true,
    roundOffMinor: num(raw.round_off_minor),
    totalMinor: num(raw.total_minor),
    placeOfSupplyStateCode: text(raw.place_of_supply_state_code),
    // Read from the server, never assumed: if it ever stops calling this an estimate, the
    // panel should stop too rather than keep its own label.
    estimated: raw.estimated === true,
  };
};

const mapScheduleBase = (raw: Row = {}): InvoiceSchedule => ({
  id: String(raw.id),
  publicId: text(raw.public_id),
  name: raw.name ?? "",
  status: (raw.status as ScheduleStatus) ?? "active",
  clientId: String(raw.client_id ?? ""),
  client: mapScheduleClientFromApi(raw.client),
  frequency: (raw.frequency as ScheduleFrequency) ?? "monthly",
  startDate: text(raw.start_date),
  endDate: text(raw.end_date),
  anchorDay: nullableNum(raw.anchor_day),
  nextRunDate: text(raw.next_run_date),
  lastRunDate: text(raw.last_run_date),
  occurrencesCount: num(raw.occurrences_count),
  autoSend: raw.auto_send === true,
  currency: raw.currency ?? "INR",
  exchangeRate: nullableNum(raw.exchange_rate),
  discountMinor: num(raw.discount_minor),
  paymentTermsDays: nullableNum(raw.payment_terms_days),
  notes: text(raw.notes),
  terms: text(raw.terms),
  templateId: idOrNull(raw.template_id),
  cancelReason: text(raw.cancel_reason),
  pausedAt: text(raw.paused_at),
  cancelledAt: text(raw.cancelled_at),
  linesRefreshedAt: text(raw.lines_refreshed_at),
  createdAt: text(raw.created_at),
  updatedAt: text(raw.updated_at),
});

export const mapScheduleRowFromApi = (raw: Row = {}): InvoiceScheduleRow =>
  mapScheduleBase(raw);

export const mapScheduleDetailFromApi = (raw: Row = {}): InvoiceScheduleDetail => ({
  ...mapScheduleBase(raw),
  lineItems: Array.isArray(raw.line_items) ? raw.line_items.map(mapScheduleLineFromApi) : [],
  nextInvoicePreview: mapSchedulePreviewFromApi(raw.next_invoice_preview),
});

// One line's before and after, from the refresh call's `meta.changes`.
//
// The before/after figures are only present on a line the server actually compared, so
// they stay null on a skipped one rather than becoming 0 — a zero would read as "the price
// is now nothing", which is the opposite of "the agreed price was kept".
export const mapScheduleLineChangeFromApi = (raw: Row = {}): ScheduleLineChange => ({
  line: num(raw.line),
  description: raw.description ?? "",
  status: raw.status === "updated" || raw.status === "skipped" ? raw.status : "unchanged",
  reason: text(raw.reason),
  rateMinorBefore: nullableNum(raw.rate_minor_before),
  rateMinorAfter: nullableNum(raw.rate_minor_after),
  taxRateBpBefore: nullableNum(raw.tax_rate_bp_before),
  taxRateBpAfter: nullableNum(raw.tax_rate_bp_after),
  lineTotalMinorBefore: nullableNum(raw.line_total_minor_before),
  lineTotalMinorAfter: nullableNum(raw.line_total_minor_after),
});

export const mapScheduleRefreshFromApi = (body: Row = {}): ScheduleLinesRefresh => ({
  schedule: mapScheduleDetailFromApi(body.data ?? {}),
  changes: Array.isArray(body.meta?.changes)
    ? body.meta.changes.map(mapScheduleLineChangeFromApi)
    : [],
});

// ─── The form ────────────────────────────────────────────────────────────────

export interface ScheduleLineFormValues {
  key: string;
  productId: string | null;
  description: string;
  hsnSacCode: string;
  quantity: string;
  unit: InvoiceLineUnit;
  rate: string;
  discount: string;
  taxRateId: string | null;
  taxRateName: string | null;
  taxRatePercent: number | null;
}

export interface ScheduleFormValues {
  name: string;
  clientId: string | null;
  frequency: ScheduleFrequency;
  startDate: string;
  // Empty is a real answer: an open-ended arrangement that runs until somebody cancels it.
  endDate: string;
  lines: ScheduleLineFormValues[];
  discount: string;
  roundOffApplied: boolean;
  // Empty means "use the client's own terms", which is why it is a string here rather
  // than a number with a made-up default.
  paymentTermsDays: string;
  autoSend: boolean;
  notes: string;
  terms: string;
  currency: string;
  exchangeRate: string;
  templateChoice: string;
}

let lineKeySeed = 0;
const newLineKey = () => `schedule-line-${(lineKeySeed += 1)}`;

export const emptyScheduleLine = (): ScheduleLineFormValues => ({
  key: newLineKey(),
  productId: null,
  description: "",
  hsnSacCode: "",
  quantity: "1",
  unit: "pieces",
  rate: "",
  discount: "",
  taxRateId: null,
  taxRateName: null,
  taxRatePercent: null,
});

export const emptyScheduleForm = (baseCurrency?: string | null): ScheduleFormValues => ({
  name: "",
  clientId: null,
  frequency: "monthly",
  startDate: "",
  endDate: "",
  lines: [emptyScheduleLine()],
  discount: "",
  roundOffApplied: true,
  paymentTermsDays: "",
  // Off unless asked for. A schedule that emails clients before anybody has seen what it
  // produces is the one mistake in this feature that reaches a client.
  autoSend: false,
  notes: "",
  terms: "",
  currency: baseCurrency ?? "",
  exchangeRate: "",
  templateChoice: TEMPLATE_CHOICE_DEFAULT,
});

export const scheduleToFormValues = (schedule: InvoiceScheduleDetail): ScheduleFormValues => ({
  name: schedule.name ?? "",
  clientId: schedule.clientId || null,
  frequency: schedule.frequency,
  startDate: schedule.startDate ?? "",
  endDate: schedule.endDate ?? "",
  lines: schedule.lineItems.length
    ? schedule.lineItems.map((line) => ({
        key: newLineKey(),
        productId: line.productId,
        description: line.description,
        hsnSacCode: line.hsnSacCode ?? "",
        quantity: String(line.quantity),
        unit: (line.unit as InvoiceLineUnit) ?? "pieces",
        rate: (line.rateMinor / 100).toFixed(2),
        discount: line.discountMinor ? (line.discountMinor / 100).toFixed(2) : "",
        taxRateId: line.taxRateId,
        taxRateName: line.taxRateName,
        taxRatePercent: line.taxRatePercent,
      }))
    : [emptyScheduleLine()],
  discount: schedule.discountMinor ? (schedule.discountMinor / 100).toFixed(2) : "",
  // The server rounds a raised invoice off the way an invoice is rounded: on for INR.
  // There is no stored flag on the arrangement, so the form shows what a run will do.
  roundOffApplied: schedule.currency === "INR",
  paymentTermsDays:
    schedule.paymentTermsDays === null ? "" : String(schedule.paymentTermsDays),
  autoSend: schedule.autoSend,
  notes: schedule.notes ?? "",
  terms: schedule.terms ?? "",
  currency: schedule.currency,
  // Trailing zeros trimmed: a rate is not money, so 83.5 reads as "83.5".
  exchangeRate: schedule.exchangeRate === null ? "" : String(schedule.exchangeRate),
  templateChoice: schedule.templateId ? schedule.templateId : TEMPLATE_CHOICE_DEFAULT,
});

const numericIdOrNull = (value: string | null): number | null => {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

// A line with nothing in it is not sent: a form usually ends with one blank row somebody
// never filled in, and sending it would be a validation error for something they did not
// do.
export const isBlankScheduleLine = (line: ScheduleLineFormValues): boolean =>
  !line.productId && line.description.trim() === "" && majorToMinor(line.rate) === 0;

export const mapScheduleLineFormToApi = (line: ScheduleLineFormValues): ScheduleLineInput => ({
  product_id: numericIdOrNull(line.productId),
  description: line.description.trim() || undefined,
  hsn_sac_code: line.hsnSacCode.trim() || null,
  quantity: parseQuantity(line.quantity) || 1,
  unit: line.unit,
  rate_minor: majorToMinor(line.rate),
  discount_minor: majorToMinor(line.discount),
  // The tax rate's id, not its basis points. The server copies the rate's current VALUE
  // onto the line, which is what the arrangement then bills; sending basis points would
  // let the panel invent a rate the organization does not have.
  tax_rate_id: numericIdOrNull(line.taxRateId),
});

// What the form sends.
//
// `omitClient` is for a PATCH: the update schema does not accept `client_id` at all, so
// sending it — even unchanged — would be refused outright by the server's strict schema.
// Moving an arrangement to another client would change who is being billed, which is a new
// arrangement rather than an edit of this one.
//
// Nothing here sends `shipping_minor`. The schedule schema has no such field and is
// strict, so one stray key would fail the whole request.
export const mapScheduleFormToApi = (
  values: ScheduleFormValues,
  {
    baseCurrency,
    omitClient = false,
  }: { baseCurrency?: string | null; omitClient?: boolean } = {},
): InvoiceScheduleInput => {
  const out: InvoiceScheduleInput = {
    name: values.name.trim(),
    frequency: values.frequency,
    line_items: values.lines
      .filter((line) => !isBlankScheduleLine(line))
      .map(mapScheduleLineFormToApi),
    discount_minor: majorToMinor(values.discount),
    round_off_applied: values.roundOffApplied,
    auto_send: values.autoSend,
    // Both are required keys on create, and null is how "nothing written" is said.
    notes: values.notes.trim() ? values.notes.trim() : null,
    terms: values.terms.trim() ? values.terms.trim() : null,
    // Null is meaningful and is sent: it clears the end date and makes the arrangement
    // open-ended. Undefined would leave whatever was there.
    end_date: values.endDate || null,
    // Null means "use the client's own terms", so an empty box sends null rather than
    // being left out.
    payment_terms_days: values.paymentTermsDays.trim()
      ? Number(values.paymentTermsDays.trim())
      : null,
  };

  if (values.startDate) out.start_date = values.startDate;

  if (!omitClient) {
    const clientId = numericIdOrNull(values.clientId);
    if (clientId) out.client_id = clientId;
  }

  // The same three-way meaning an invoice's and a quote's template carries. "My default"
  // sends nothing at all, because the field being absent is how "no choice made" is said.
  // A schedule has no `template_cleared` flag of its own, so an explicit null is simply
  // "no template".
  if (values.templateChoice === TEMPLATE_CHOICE_NONE) {
    out.template_id = null;
  } else if (values.templateChoice && values.templateChoice !== TEMPLATE_CHOICE_DEFAULT) {
    const templateId = Number(values.templateChoice);
    if (Number.isFinite(templateId) && templateId > 0) out.template_id = templateId;
  }

  const currency = (values.currency || "").trim().toUpperCase();
  if (currency) out.currency = currency;

  // A rate belongs on the request only when the currency actually differs from the
  // organization's. An unreadable or empty box is left out so the server answers "a rate
  // is needed" rather than the panel guessing a number.
  if (currency && baseCurrency && currency !== baseCurrency) {
    const rate = Number(String(values.exchangeRate).replace(/,/g, "").trim());
    if (Number.isFinite(rate) && rate > 0) out.exchange_rate = rate;
  }

  return out;
};

export const mapCancelScheduleToApi = (reason: string): CancelScheduleInput => {
  const trimmed = reason.trim();
  return trimmed ? { cancel_reason: trimmed } : {};
};

// ─── Field errors onto the form ──────────────────────────────────────────────

export interface ScheduleFormServerError {
  path: string;
  message: string;
}

// The API's `errors[]` turned into paths this form knows. A line error comes back as
// `line_items.2.rate_minor`, which is the same path the line inputs are named with, so the
// message lands on the right row.
export const mapScheduleApiErrorsToForm = (errors: any): ScheduleFormServerError[] => {
  if (!Array.isArray(errors)) return [];
  return errors
    .map((error: any) => {
      const path = Array.isArray(error?.path)
        ? error.path.join(".")
        : String(error?.path ?? error?.field ?? "");
      return { path, message: String(error?.message ?? "That value isn't right") };
    })
    .filter((error) => error.path !== "");
};

// ─── Run history ─────────────────────────────────────────────────────────────

const mapScheduleRunFromApi = (raw: Row): ScheduleRun => {
  const outcome = isRunOutcome(raw.outcome) ? raw.outcome : "failed";
  return {
    id: String(raw.id ?? ""),
    periodStartDate: text(raw.period_start_date),
    // An outcome this panel does not know is read as a failure rather than dropped. A row
    // the screen cannot label is still a cycle that did not bill, and hiding it would
    // leave a silent gap in the history.
    outcome,
    ranAt: text(raw.ran_at),
    invoiceId: text(raw.invoice_id),
    invoiceNumber: text(raw.invoice_number),
    reason: text(raw.reason),
    reasonCode: text(raw.reason_code),
    cyclesSkipped: num(raw.cycles_skipped),
    nextRunDate: text(raw.next_run_date),
  };
};

export const mapScheduleRunHistoryFromApi = (body: Row | null | undefined): ScheduleRunHistory => {
  const raw = body ?? {};
  const meta = raw.meta ?? {};
  const failures = meta.consecutive_failures;
  return {
    runs: (Array.isArray(raw.data) ? raw.data : []).map(mapScheduleRunFromApi),
    // Null, not zero, when the server did not state it: "no streak" and "we are not
    // looking at the newest page" are different facts, and reporting the second as the
    // first would tell a tenant a paused schedule had failed nothing.
    consecutiveFailures: failures === null || failures === undefined ? null : num(failures),
    lastFailure: meta.last_failure
      ? {
          reason: text(meta.last_failure.reason),
          reasonCode: text(meta.last_failure.reason_code),
        }
      : null,
  };
};
