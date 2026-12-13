// Wire format in, panel shapes out (and the form's values back out to the wire).
// The split is the same one the leads, clients and products mappers use:
// snake_case on the wire, camelCase in the panel, converted in exactly one place.

import {
  TEMPLATE_CHOICE_DEFAULT,
  TEMPLATE_CHOICE_NONE,
} from "@/lib/invoice-templates/types";
import type {
  Invoice,
  InvoiceAttachment,
  InvoiceClient,
  InvoiceCredit,
  InvoiceDetail,
  InvoiceInput,
  InvoiceLineInput,
  InvoiceLineItem,
  InvoiceLineUnit,
  InvoiceOutcome,
  InvoicePayment,
  InvoiceRow,
  InvoiceDisplayStatus,
  InvoiceStatus,
  InvoiceSummary,
  InvoiceTax,
  InvoiceTaxLine,
  InvoiceTaxMode,
  InvoiceVersion,
  InvoiceWarning,
  PlaceOfSupplySource,
  InvoicePaymentAttempt,
  InvoiceLateFee,
  InvoiceReminderSent,
  PaymentAttemptStatus,
  PaymentProvider,
} from "./types";
import { majorToMinor, parseQuantity } from "./types";

type Row = Record<string, any>;

const text = (value: any): string | null => (value === undefined || value === "" ? null : value ?? null);
const num = (value: any, fallback = 0): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};
const nullableNum = (value: any): number | null => {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const person = (raw: any): { id: string; fullName: string } | null =>
  raw?.id ? { id: String(raw.id), fullName: raw.full_name ?? raw.fullName ?? "" } : null;

// ─── Coming in ───────────────────────────────────────────────────────────────

const mapTaxLine = (raw: Row = {}): InvoiceTaxLine => ({
  tax: String(raw.tax ?? ""),
  rateBp: num(raw.rate_bp),
  ratePercent: num(raw.rate_percent),
  taxableMinor: num(raw.taxable_minor),
  amountMinor: num(raw.amount_minor),
});

// Exported because a credit note reverses tax in exactly this shape — the same slabs
// the invoice charged — so both read it through one mapper rather than two that could
// drift apart.
export const mapTax = (raw: Row = {}): InvoiceTax => ({
  mode: (raw.mode as InvoiceTaxMode) ?? "none",
  lines: Array.isArray(raw.lines) ? raw.lines.map(mapTaxLine) : [],
  cgstMinor: num(raw.cgst_minor),
  sgstMinor: num(raw.sgst_minor),
  igstMinor: num(raw.igst_minor),
  sellerStateCode: text(raw.seller_state_code),
  sellerStateName: text(raw.seller_state_name),
  placeOfSupplyCountry: text(raw.place_of_supply_country),
  placeOfSupplyStateCode: text(raw.place_of_supply_state_code),
  placeOfSupplyStateName: text(raw.place_of_supply_state_name),
});

export const mapInvoiceLineFromApi = (raw: Row = {}): InvoiceLineItem => ({
  id: raw.id === null || raw.id === undefined ? null : String(raw.id),
  productId: raw.product_id === null || raw.product_id === undefined ? null : String(raw.product_id),
  description: raw.description ?? "",
  hsnSacCode: text(raw.hsn_sac_code),
  quantity: num(raw.quantity, 1),
  unit: (raw.unit as InvoiceLineUnit) ?? "pieces",
  rateMinor: num(raw.rate_minor),
  discountMinor: num(raw.discount_minor),
  taxRateBp: nullableNum(raw.tax_rate_bp),
  taxRatePercent: nullableNum(raw.tax_rate_percent),
  taxRateName: text(raw.tax_rate_name),
  taxRateId: raw.tax_rate_id === null || raw.tax_rate_id === undefined ? null : String(raw.tax_rate_id),
  lineTotalMinor: num(raw.line_total_minor),
  sortOrder: num(raw.sort_order),
});

const mapWarning = (raw: Row = {}): InvoiceWarning => ({
  code: String(raw.code ?? ""),
  blocking: raw.blocking === true,
  message: String(raw.message ?? ""),
  field: text(raw.field),
});

export const mapInvoiceClientFromApi = (raw: Row | null | undefined): InvoiceClient | null => {
  if (!raw?.id) return null;
  return {
    id: String(raw.id),
    companyName: raw.company_name ?? "",
    contactPerson: text(raw.contact_person),
    email: text(raw.email),
    phone: text(raw.phone),
    gstin: text(raw.gstin),
    billingAddress: raw.billing_address ?? null,
    shippingAddress: raw.shipping_address ?? null,
    paymentTerms: raw.payment_terms ?? null,
    status: raw.status === "inactive" ? "inactive" : "active",
    taxExempt: raw.tax_exempt === true,
    path: text(raw.path),
  };
};

const mapCredit = (raw: Row | null | undefined): InvoiceCredit | null => {
  if (!raw) return null;
  return {
    currency: text(raw.currency),
    hasLimit: raw.has_limit === true,
    limitMinor: nullableNum(raw.limit_minor),
    outstandingMinor: nullableNum(raw.outstanding_minor),
    availableMinor: nullableNum(raw.available_minor),
    afterMinor: nullableNum(raw.after_minor),
    exceeds: raw.exceeds === null || raw.exceeds === undefined ? null : raw.exceeds === true,
    overByMinor: num(raw.over_by_minor),
    warning: text(raw.warning),
    isPartialView: raw.is_partial_view === true,
    excludedCurrencies: Array.isArray(raw.excluded_currencies)
      ? raw.excluded_currencies.map(String)
      : [],
  };
};

export const mapInvoicePaymentFromApi = (raw: Row = {}): InvoicePayment => ({
  id: String(raw.id),
  amountMinor: num(raw.amount_minor),
  method: raw.method ?? "other",
  paidOn: text(raw.paid_on),
  reference: text(raw.reference),
  note: text(raw.note),
  status: raw.status === "reversed" ? "reversed" : "recorded",
  recordedBy: person(raw.recorded_by),
  createdAt: text(raw.created_at),
});

export const mapInvoiceVersionFromApi = (raw: Row = {}): InvoiceVersion => ({
  id: String(raw.id),
  version: num(raw.version, 1),
  changedFields: raw.changed_fields ?? null,
  changedBy: person(raw.changed_by),
  changedAt: text(raw.changed_at),
});

// The lead-attachment shape, which the invoice attachments copy exactly — same
// fields, and no storage id or URL on either, because a download link is signed
// on request through its own route.
export const mapInvoiceAttachmentFromApi = (raw: Row = {}): InvoiceAttachment => ({
  id: String(raw.id),
  fileName: raw.file_name ?? "",
  fileType: text(raw.file_type),
  bytes: nullableNum(raw.bytes),
  mime: text(raw.mime),
  uploadedBy: person(raw.uploaded_by),
  createdAt: text(raw.created_at),
});

const mapInvoiceBase = (raw: Row = {}): Invoice => ({
  id: String(raw.id),
  invoiceNumber: text(raw.invoice_number),
  financialYear: text(raw.financial_year),
  numberedAt: text(raw.numbered_at),
  clientId: String(raw.client_id ?? ""),
  status: (raw.status as InvoiceStatus) ?? "draft",
  issueDate: text(raw.issue_date),
  dueDate: text(raw.due_date),
  issueDateDisplay: text(raw.issue_date_display),
  dueDateDisplay: text(raw.due_date_display),
  currency: raw.currency ?? "INR",
  exchangeRate: nullableNum(raw.exchange_rate),
  baseTotalMinor: nullableNum(raw.base_total_minor),
  templateId: raw.template_id === null || raw.template_id === undefined ? null : String(raw.template_id),
  templateName: text(raw.template_name),
  templateCleared: raw.template_cleared === true,
  subtotalMinor: num(raw.subtotal_minor),
  discountMinor: num(raw.discount_minor),
  shippingMinor: num(raw.shipping_minor),
  taxTotalMinor: num(raw.tax_total_minor),
  roundOffApplied: raw.round_off_applied === true,
  roundOffMinor: num(raw.round_off_minor),
  totalMinor: num(raw.total_minor),
  tax: mapTax(raw.tax),
  notes: text(raw.notes),
  terms: text(raw.terms),
  amountPaidMinor: num(raw.amount_paid_minor),
  balanceMinor: num(raw.balance_minor),
  partlyPaid: raw.partly_paid === true,
  // The credit figures, taken as the server worked them out. An older server that
  // sends none of these leaves the invoice reading as uncredited, which is correct for
  // one that has no credit notes.
  creditedMinor: num(raw.credited_minor),
  // Falls back to the plain balance rather than to zero: with no credit block, what is
  // left to pay IS the balance, and defaulting to zero would read as "nothing owed".
  effectiveBalanceMinor:
    raw.effective_balance_minor === null || raw.effective_balance_minor === undefined
      ? num(raw.balance_minor)
      : num(raw.effective_balance_minor),
  fullyCredited: raw.fully_credited === true,
  partlyCredited: raw.partly_credited === true,
  // BI-P6's late fees, taken as the server worked them out. An older server that sends
  // none of these reads as an invoice with no fees, which is correct for one that has
  // none.
  lateFeeMinor: num(raw.late_fee_minor),
  // Falls back to the effective balance for the same reason that one falls back to the
  // plain balance: with no late-fee block, what is owed IS what is left to pay, and
  // defaulting to zero would read as "nothing owed".
  totalDueMinor:
    raw.total_due_minor === null || raw.total_due_minor === undefined
      ? (raw.effective_balance_minor === null || raw.effective_balance_minor === undefined
        ? num(raw.balance_minor)
        : num(raw.effective_balance_minor))
      : num(raw.total_due_minor),
  hasLateFees: raw.has_late_fees === true,
  version: num(raw.version, 1),
  submittedAt: text(raw.submitted_at),
  approvedAt: text(raw.approved_at),
  sentAt: text(raw.sent_at),
  lastEmailedAt: text(raw.last_emailed_at),
  viewedAt: text(raw.viewed_at),
  viewed: raw.viewed === true,
  paidAt: text(raw.paid_at),
  voidedAt: text(raw.voided_at),
  voidReason: text(raw.void_reason),
  creditLimitOverriddenAt: text(raw.credit_limit_overridden_at),
  pdfStoredAt: text(raw.pdf_stored_at),
  pdfReady: raw.pdf_ready === true,
  editable: raw.editable === true,
  createdBy: person(raw.created_by),
  createdAt: text(raw.created_at),
  updatedAt: text(raw.updated_at),
});

export const mapInvoiceRowFromApi = (raw: Row = {}): InvoiceRow => ({
  ...mapInvoiceBase(raw),
  // On a list row the server sends the display status, which may be `partial` —
  // worked out from the balance on every read, so it cannot drift from the payments.
  // The stored column comes alongside for anything reasoning about the lifecycle.
  // An older server that sends neither falls back to the base status.
  status: (raw.status as InvoiceDisplayStatus) ?? "draft",
  statusStored: (raw.status_stored as InvoiceStatus) ?? (raw.status as InvoiceStatus) ?? "draft",
  client: raw.client?.id
    ? {
        id: String(raw.client.id),
        companyName: raw.client.company_name ?? "",
        email: text(raw.client.email),
        status: raw.client.status === "inactive" ? "inactive" : "active",
      }
    : null,
});

const mapOutcome = (raw: Row | null | undefined): InvoiceOutcome | null => {
  if (!raw) return null;
  return {
    status: raw.status,
    sent: raw.sent === true,
    requiresApproval: raw.requires_approval === true,
    creditLimitOverridden: raw.credit_limit_overridden === true,
    revised: raw.revised === true,
    version: nullableNum(raw.version) ?? undefined,
    emailed: raw.emailed === true,
  };
};

export const mapInvoiceDetailFromApi = (raw: Row = {}): InvoiceDetail => {
  const summary = (raw.payments_summary ?? {}) as Row;
  return {
    ...mapInvoiceBase(raw),
    // Falls back to the stored status, so an older server that sends no display status
    // still draws a correct — if less specific — badge rather than an empty one.
    displayStatus:
      (raw.display_status as InvoiceDisplayStatus) ?? (raw.status as InvoiceStatus) ?? "draft",
    // Falls back to the invoice's own currency, which is right whenever the two are
    // the same and harmless when they are not: the converted figure it labels is only
    // ever sent alongside a rate.
    baseCurrency: raw.base_currency ?? raw.currency ?? "INR",
    client: mapInvoiceClientFromApi(raw.client),
    lineItems: Array.isArray(raw.line_items) ? raw.line_items.map(mapInvoiceLineFromApi) : [],
    credit: mapCredit(raw.credit),
    numberPreview: text(raw.number_preview),
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map(mapWarning) : [],
    taxNotes: Array.isArray(raw.tax_notes) ? raw.tax_notes.map(String) : [],
    placeOfSupplySource: (raw.place_of_supply_source as PlaceOfSupplySource) ?? null,
    readyToIssue: raw.ready_to_issue === null || raw.ready_to_issue === undefined ? null : raw.ready_to_issue === true,
    requiresApproval: raw.requires_approval === true,
    attachments: Array.isArray(raw.attachments) ? raw.attachments.map(mapInvoiceAttachmentFromApi) : [],
    payments: Array.isArray(raw.payments) ? raw.payments.map(mapInvoicePaymentFromApi) : [],
    paymentsSummary: {
      amountPaidMinor: num(summary.amount_paid_minor),
      balanceMinor: num(summary.balance_minor),
      partlyPaid: summary.partly_paid === true,
      count: num(summary.count),
    },
    versions: Array.isArray(raw.versions) ? raw.versions.map(mapInvoiceVersionFromApi) : [],
    actions: {
      edit: raw.actions?.edit === true,
      editWritesVersion: raw.actions?.edit_writes_version === true,
      delete: raw.actions?.delete === true,
      assignNumber: raw.actions?.assign_number === true,
      submit: raw.actions?.submit === true,
      approve: raw.actions?.approve === true,
      recordPayment: raw.actions?.record_payment === true,
      void: raw.actions?.void === true,
      downloadPdf: raw.actions?.download_pdf === true,
      attachFiles: raw.actions?.attach_files === true,
      duplicate: raw.actions?.duplicate === true,
      convertToReceipt: raw.actions?.convert_to_receipt === true,
      createPaymentLink: raw.actions?.create_payment_link === true,
    },
    creditNotesAvailable: raw.credit_notes_available === true,
    paymentGatewayAvailable: raw.payment_gateway_available === true,
    // BI-P4, BI-P6, BI-P5. Each defaults to empty rather than to undefined, so a screen
    // can map over them without guarding, and an older server that sends none of them
    // reads as an invoice with no links, no fees and no reminders.
    paymentAttempts: Array.isArray(raw.payment_attempts)
      ? raw.payment_attempts.map(mapPaymentAttemptFromApi)
      : [],
    lateFees: Array.isArray(raw.late_fees) ? raw.late_fees.map(mapLateFeeFromApi) : [],
    chargedMinor: num(raw.charged_minor),
    reminders: Array.isArray(raw.reminders) ? raw.reminders.map(mapReminderSentFromApi) : [],
    outcome: mapOutcome(raw.outcome),
  };
};

// ─── BI-P4 / BI-P5 / BI-P6 row mappers ───────────────────────────────────────

export const mapPaymentAttemptFromApi = (raw: Row = {}): InvoicePaymentAttempt => ({
  id: String(raw.id ?? ""),
  provider: (raw.provider ?? "razorpay") as PaymentProvider,
  status: (raw.status ?? "created") as PaymentAttemptStatus,
  amountMinor: num(raw.amount_minor),
  currency: (raw.currency as string) ?? "INR",
  amount: (raw.amount as string) ?? "",
  providerReference: text(raw.provider_reference),
  // Present only in the response that created the link, which is why it is read with
  // `?? null` rather than defaulted: its absence is the normal case.
  paymentUrl: text(raw.payment_url),
  expiresAt: text(raw.expires_at),
  paidAt: text(raw.paid_at),
  failureReason: text(raw.failure_reason),
  createdAt: text(raw.created_at),
});

export const mapLateFeeFromApi = (raw: Row = {}): InvoiceLateFee => ({
  id: String(raw.id ?? ""),
  amountMinor: num(raw.amount_minor),
  amount: (raw.amount as string) ?? "",
  currency: (raw.currency as string) ?? "INR",
  chargedOn: (raw.charged_on as string) ?? "",
  period: (raw.period as string) ?? "",
  mode: (raw.mode ?? "percent") as "flat" | "percent",
  percentBp:
    raw.percent_bp === null || raw.percent_bp === undefined ? null : num(raw.percent_bp),
  basisMinor:
    raw.basis_minor === null || raw.basis_minor === undefined ? null : num(raw.basis_minor),
  daysOverdue:
    raw.days_overdue === null || raw.days_overdue === undefined ? null : num(raw.days_overdue),
  waived: raw.waived === true,
  waivedAt: text(raw.waived_at),
  waiverReason: text(raw.waiver_reason),
});

export const mapReminderSentFromApi = (raw: Row = {}): InvoiceReminderSent => ({
  id: String(raw.id ?? ""),
  moment: (raw.moment as string) ?? "",
  channel: (raw.channel ?? "email") as "email" | "sms",
  sentOn: (raw.sent_on as string) ?? "",
  sentAt: text(raw.sent_at),
  description: (raw.description as string) ?? "",
});

export const mapInvoiceSummaryFromApi = (raw: Row = {}): InvoiceSummary => {
  const counts = (raw.counts ?? {}) as Row;
  return {
    currency: raw.currency ?? "INR",
    billedMinor: num(raw.billed_minor),
    paidMinor: num(raw.paid_minor),
    pendingMinor: num(raw.pending_minor),
    overdueMinor: num(raw.overdue_minor),
    partialMinor: num(raw.partial_minor),
    draftMinor: num(raw.draft_minor),
    creditedMinor: num(raw.credited_minor),
    counts: {
      total: num(counts.total),
      draft: num(counts.draft),
      pendingApproval: num(counts.pending_approval),
      sent: num(counts.sent),
      paid: num(counts.paid),
      overdue: num(counts.overdue),
      partial: num(counts.partial),
      credited: num(counts.credited),
      void: num(counts.void),
    },
    // Only the single summary row carries these; a per-currency row is complete for
    // its own currency by definition, so both default to "nothing is missing".
    isPartialView: raw.is_partial_view === true,
    excludedCurrencies: Array.isArray(raw.excluded_currencies)
      ? raw.excluded_currencies.map(String)
      : [],
  };
};

// Every currency the filtered invoices are in, each with its own totals. The server
// groups them and never adds across them, so the screen draws one set of cards per
// row rather than one set for the list.
export const mapInvoiceSummariesFromApi = (raw: unknown): InvoiceSummary[] =>
  (Array.isArray(raw) ? raw : []).map((row) => mapInvoiceSummaryFromApi(row as Row));

// ─── A saved invoice's own figures ───────────────────────────────────────────

// The stored totals in the shape the totals panel takes, so a saved invoice and
// a draft being typed are displayed by the same component. Nothing is
// recalculated here: these are the figures the server worked out and stored,
// which is what the client is holding.
export const totalsFromInvoice = (invoice: Invoice) => ({
  lineTotals: [] as number[],
  subtotalMinor: invoice.subtotalMinor,
  discountMinor: invoice.discountMinor,
  shippingMinor: invoice.shippingMinor,
  taxMode: invoice.tax.mode,
  taxLines: invoice.tax.lines,
  taxTotalMinor: invoice.taxTotalMinor,
  cgstMinor: invoice.tax.cgstMinor,
  sgstMinor: invoice.tax.sgstMinor,
  igstMinor: invoice.tax.igstMinor,
  roundOffApplied: invoice.roundOffApplied,
  roundOffMinor: invoice.roundOffMinor,
  totalMinor: invoice.totalMinor,
});

// ─── The form, and going back out ────────────────────────────────────────────

// What one line holds while it is being typed. Everything a person types is a
// string, because an input never holds a number or a null — the amounts are
// turned back into whole minor units on the way out, in one place.
export interface InvoiceLineFormValues {
  // Only for React's key: a line has no id until it is saved, and two blank
  // lines must not share one.
  key: string;
  productId: string | null;
  description: string;
  hsnSacCode: string;
  quantity: string;
  unit: InvoiceLineUnit;
  // Major units as typed ("2500.00").
  rate: string;
  discount: string;
  // The organization's own tax rate chosen for this line, or null for no tax.
  taxRateId: string | null;
  // Carried for display only, so a line that came off an item shows its rate
  // without another lookup.
  taxRateName: string | null;
  taxRatePercent: number | null;
}

export interface InvoiceFormValues {
  clientId: string | null;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  lines: InvoiceLineFormValues[];
  discount: string;
  shipping: string;
  roundOffApplied: boolean;
  notes: string;
  terms: string;
  // BI-X4. The currency this invoice is raised in, and the rate to the organization's
  // own currency. The rate is held as typed text, like every other amount on this
  // form, so a half-typed "83." is not silently read as a number.
  currency: string;
  exchangeRate: string;
  // BI-X3. Which look this invoice gets: a template's id, or one of the two sentinels
  // that stand for "my default" and "the built-in look". Held as the select's own
  // value so the two null cases stay apart all the way to the request.
  templateChoice: string;
}

let lineKeySeed = 0;
export const newLineKey = (): string => `line-${Date.now().toString(36)}-${(lineKeySeed += 1)}`;

export const emptyLine = (): InvoiceLineFormValues => ({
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

// `baseCurrency` starts a new invoice in the organization's own currency, which is what
// nearly every invoice is. Left out, the currency box is simply empty and the server
// applies the same default.
export const emptyInvoiceForm = (baseCurrency?: string | null): InvoiceFormValues => ({
  clientId: null,
  invoiceNumber: "",
  issueDate: "",
  dueDate: "",
  lines: [emptyLine()],
  discount: "",
  shipping: "",
  roundOffApplied: true,
  notes: "",
  terms: "",
  currency: baseCurrency ?? "",
  exchangeRate: "",
  // A new invoice has expressed no view, so the default applies when it is sent.
  templateChoice: TEMPLATE_CHOICE_DEFAULT,
});

// An invoice being edited, back into form values.
export const invoiceToFormValues = (invoice: InvoiceDetail): InvoiceFormValues => ({
  clientId: invoice.clientId || null,
  invoiceNumber: invoice.invoiceNumber ?? "",
  issueDate: invoice.issueDate ?? "",
  dueDate: invoice.dueDate ?? "",
  lines: invoice.lineItems.length
    ? invoice.lineItems.map((line) => ({
        key: newLineKey(),
        productId: line.productId,
        description: line.description,
        hsnSacCode: line.hsnSacCode ?? "",
        quantity: String(line.quantity),
        unit: line.unit,
        rate: (line.rateMinor / 100).toFixed(2),
        discount: line.discountMinor ? (line.discountMinor / 100).toFixed(2) : "",
        taxRateId: line.taxRateId,
        taxRateName: line.taxRateName,
        taxRatePercent: line.taxRatePercent,
      }))
    : [emptyLine()],
  discount: invoice.discountMinor ? (invoice.discountMinor / 100).toFixed(2) : "",
  shipping: invoice.shippingMinor ? (invoice.shippingMinor / 100).toFixed(2) : "",
  roundOffApplied: invoice.roundOffApplied,
  notes: invoice.notes ?? "",
  terms: invoice.terms ?? "",
  currency: invoice.currency,
  // Shown as the server stored it, trailing zeros trimmed: a rate is not money, so it
  // is not forced to two decimals — 83.5 should read as "83.5", not "83.50", and a
  // rate like 0.01834 keeps every digit it was saved with.
  exchangeRate: invoice.exchangeRate === null ? "" : String(invoice.exchangeRate),
  templateChoice: invoice.templateId
    ? invoice.templateId
    : invoice.templateCleared
      ? TEMPLATE_CHOICE_NONE
      : TEMPLATE_CHOICE_DEFAULT,
});

const idOrNull = (value: string | null): number | null => {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

// A line that has nothing in it is not sent: a form usually ends with one blank
// row somebody never filled in, and sending it would be a validation error for
// something they did not do.
export const isBlankLine = (line: InvoiceLineFormValues): boolean =>
  !line.productId && line.description.trim() === "" && majorToMinor(line.rate) === 0;

export const mapLineFormToApi = (line: InvoiceLineFormValues): InvoiceLineInput => ({
  product_id: idOrNull(line.productId),
  description: line.description.trim() || undefined,
  hsn_sac_code: line.hsnSacCode.trim() || null,
  quantity: parseQuantity(line.quantity) || 1,
  unit: line.unit,
  rate_minor: majorToMinor(line.rate),
  discount_minor: majorToMinor(line.discount),
  tax_rate_id: idOrNull(line.taxRateId),
});

// What the form sends. `line_items` always replaces the whole set, which is what
// the API expects: a form posts the lines it has, and there is no second, quiet
// way for a line to change.
// `baseCurrency` is the organization's own. It decides whether a rate is sent at all:
// the server refuses a rate alongside its own currency rather than ignoring one, so
// sending a leftover rate after someone switched back to the base currency would turn
// into a confusing refusal. `omitCurrency` is for an invoice that has already been
// sent, whose currency and rate are fixed — sending them unchanged would still be
// refused, so they are left out of the patch entirely.
export const mapInvoiceFormToApi = (
  values: InvoiceFormValues,
  { baseCurrency, omitCurrency = false }: { baseCurrency?: string | null; omitCurrency?: boolean } = {},
): InvoiceInput => {
  const out: InvoiceInput = {
    client_id: idOrNull(values.clientId) ?? undefined,
    issue_date: values.issueDate || undefined,
    due_date: values.dueDate || undefined,
    invoice_number: values.invoiceNumber.trim() ? values.invoiceNumber.trim() : null,
    line_items: values.lines.filter((line) => !isBlankLine(line)).map(mapLineFormToApi),
    discount_minor: majorToMinor(values.discount),
    shipping_minor: majorToMinor(values.shipping),
    round_off_applied: values.roundOffApplied,
    notes: values.notes.trim() ? values.notes.trim() : null,
    terms: values.terms.trim() ? values.terms.trim() : null,
  };

  // BI-X3. Which look the invoice gets. "My default" sends nothing at all, because the
  // field being absent is how "no choice made" is said; the built-in look sends an
  // explicit null, which is what tells the server not to apply the default at send
  // time. Sending null for both would silently turn every invoice built-in.
  if (values.templateChoice === TEMPLATE_CHOICE_NONE) {
    out.template_id = null;
  } else if (values.templateChoice && values.templateChoice !== TEMPLATE_CHOICE_DEFAULT) {
    const templateId = Number(values.templateChoice);
    if (Number.isFinite(templateId) && templateId > 0) out.template_id = templateId;
  }

  if (omitCurrency) return out;

  const currency = (values.currency || "").trim().toUpperCase();
  if (currency) out.currency = currency;

  // A rate belongs on the request only when the currency actually differs from the
  // organization's. An unreadable or empty box is left out so the server answers
  // "a rate is needed" rather than the panel guessing a number.
  if (currency && baseCurrency && currency !== baseCurrency) {
    const rate = Number(String(values.exchangeRate).replace(/,/g, "").trim());
    if (Number.isFinite(rate) && rate > 0) out.exchange_rate = rate;
  }
  return out;
};

// ─── Field errors onto the form ──────────────────────────────────────────────

export interface InvoiceFormServerError {
  path: string;
  message: string;
}

// The API's `errors[]` turned into paths this form knows. A line error comes
// back as `line_items.2.rate_minor`, which is turned into the same path the
// line inputs are named with, so the message lands on the right row.
export const mapInvoiceApiErrorsToForm = (errors: any): InvoiceFormServerError[] => {
  if (!Array.isArray(errors)) return [];
  return errors
    .map((error: any) => {
      const path = Array.isArray(error?.path) ? error.path.join(".") : String(error?.path ?? error?.field ?? "");
      return { path, message: String(error?.message ?? "That value isn't right") };
    })
    .filter((error) => error.path !== "");
};
