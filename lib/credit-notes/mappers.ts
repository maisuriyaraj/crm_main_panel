// Wire format in, panel shapes out. The same split the invoices, clients and products
// mappers use: snake_case on the wire, camelCase in the panel, converted in exactly one
// place so no component ever reads a raw API field.

import { mapTax } from "@/lib/invoices/mappers";
import type { InvoiceLineUnit } from "@/lib/invoices/types";
import type {
  CreditNote,
  CreditNoteDetail,
  CreditNoteInput,
  CreditNoteInvoice,
  CreditNoteLineInput,
  CreditNoteLineItem,
  CreditNoteRow,
  CreditNoteStatus,
  CreditNoteSummary,
} from "./types";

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
const idOrNull = (value: any): string | null =>
  value === null || value === undefined ? null : String(value);

export const mapCreditNoteLineFromApi = (raw: Row = {}): CreditNoteLineItem => {
  const bp = nullableNum(raw.tax_rate_bp);
  return {
    id: String(raw.id),
    invoiceLineItemId: idOrNull(raw.invoice_line_item_id),
    productId: idOrNull(raw.product_id),
    description: raw.description ?? "",
    hsnSacCode: text(raw.hsn_sac_code),
    quantity: num(raw.quantity),
    unit: (raw.unit as InvoiceLineUnit) ?? null,
    rateMinor: num(raw.rate_minor),
    discountMinor: num(raw.discount_minor),
    lineTotalMinor: num(raw.line_total_minor),
    taxRateBp: bp,
    // Basis points are what the server stores; a percent is what a screen shows.
    // 1800 → 18. Derived rather than asked for, because the API sends only the one.
    taxRatePercent: bp === null ? null : bp / 100,
    taxRateName: text(raw.tax_rate_name),
    sortOrder: num(raw.sort_order),
  };
};

const mapCreditNoteBase = (raw: Row = {}): CreditNote => ({
  id: String(raw.id),
  publicId: text(raw.public_id),
  creditNoteNumber: text(raw.credit_note_number),
  financialYear: text(raw.financial_year),
  numberedAt: text(raw.numbered_at),
  invoiceId: String(raw.invoice_id ?? ""),
  clientId: String(raw.client_id ?? ""),
  status: (raw.status as CreditNoteStatus) ?? "draft",
  issueDate: text(raw.issue_date),
  issueDateDisplay: text(raw.issue_date_display),
  reason: text(raw.reason),
  reasonText: text(raw.reason_text),
  currency: raw.currency ?? "INR",
  subtotalMinor: num(raw.subtotal_minor),
  discountMinor: num(raw.discount_minor),
  taxTotalMinor: num(raw.tax_total_minor),
  roundOffApplied: raw.round_off_applied === true,
  roundOffMinor: num(raw.round_off_minor),
  totalMinor: num(raw.total_minor),
  // The same tax shape an invoice uses, so one component draws either one's slab
  // breakdown rather than two that could word the same split differently.
  tax: mapTax(raw.tax),
  notes: text(raw.notes),
  issuedAt: text(raw.issued_at),
  editable: raw.editable === true,
  createdAt: text(raw.created_at),
  updatedAt: text(raw.updated_at),
});

export const mapCreditNoteRowFromApi = (raw: Row = {}): CreditNoteRow => ({
  ...mapCreditNoteBase(raw),
  client: raw.client?.id
    ? {
        id: String(raw.client.id),
        publicId: text(raw.client.public_id),
        companyName: raw.client.company_name ?? "",
        email: text(raw.client.email),
      }
    : null,
  invoice: raw.invoice?.id
    ? {
        id: String(raw.invoice.id),
        invoiceNumber: text(raw.invoice.invoice_number),
        status: raw.invoice.status ?? "",
        totalMinor: num(raw.invoice.total_minor),
      }
    : null,
});

const mapCreditNoteInvoice = (raw: Row | null | undefined): CreditNoteInvoice | null => {
  if (!raw) return null;
  return {
    id: String(raw.id),
    invoiceNumber: text(raw.invoice_number),
    status: raw.status ?? "",
    issueDate: text(raw.issue_date),
    currency: raw.currency ?? "INR",
    totalMinor: num(raw.total_minor),
    amountPaidMinor: num(raw.amount_paid_minor),
    balanceMinor: num(raw.balance_minor),
    creditedMinor: num(raw.credited_minor),
    effectiveBalanceMinor: num(raw.effective_balance_minor),
    fullyCredited: raw.fully_credited === true,
    partlyCredited: raw.partly_credited === true,
    creditableMinor: num(raw.creditable_minor),
  };
};

export const mapCreditNoteDetailFromApi = (raw: Row = {}): CreditNoteDetail => ({
  ...mapCreditNoteBase(raw),
  createdBy: raw.created_by?.id
    ? { id: String(raw.created_by.id), fullName: raw.created_by.full_name ?? "" }
    : null,
  lineItems: Array.isArray(raw.line_items) ? raw.line_items.map(mapCreditNoteLineFromApi) : [],
  invoice: mapCreditNoteInvoice(raw.invoice),
});

export const mapCreditNoteSummaryFromApi = (raw: Row = {}): CreditNoteSummary => {
  const counts = (raw.counts ?? {}) as Row;
  return {
    currency: raw.currency ?? "INR",
    creditedMinor: num(raw.credited_minor),
    draftMinor: num(raw.draft_minor),
    counts: {
      total: num(counts.total),
      draft: num(counts.draft),
      issued: num(counts.issued),
    },
  };
};

// One set of figures per currency. The server groups them and never adds across them,
// so the screen draws one row of cards per currency rather than one for the list.
export const mapCreditNoteSummariesFromApi = (raw: unknown): CreditNoteSummary[] =>
  (Array.isArray(raw) ? raw : []).map((row) => mapCreditNoteSummaryFromApi(row as Row));

// ─── Out to the wire ─────────────────────────────────────────────────────────

// A line built from an invoice line sends the id and the quantity, and nothing else:
// the description, HSN code, rate and tax rate all default from that invoice line on
// the server. That is what keeps a reversal matching what was actually charged, so the
// panel deliberately does not send its own copies of those fields.
export const creditNoteLineToApi = (line: {
  invoiceLineItemId: string | null;
  quantity: number;
  rateMinor?: number | null;
  discountMinor?: number | null;
  description?: string | null;
  sortOrder?: number;
}): CreditNoteLineInput => {
  const out: CreditNoteLineInput = {};
  if (line.invoiceLineItemId) out.invoice_line_item_id = Number(line.invoiceLineItemId);
  if (Number.isFinite(line.quantity)) out.quantity = line.quantity;
  // Only sent when the person changed it away from the invoice's own figure: sending
  // the inherited value back would silently freeze a copy of it.
  if (line.rateMinor !== null && line.rateMinor !== undefined) out.rate_minor = line.rateMinor;
  if (line.discountMinor !== null && line.discountMinor !== undefined) {
    out.discount_minor = line.discountMinor;
  }
  if (line.description) out.description = line.description;
  if (line.sortOrder !== undefined) out.sort_order = line.sortOrder;
  return out;
};

export const creditNoteToApi = (values: {
  invoiceId?: string | null;
  issueDate?: string | null;
  reason?: string | null;
  reasonText?: string | null;
  notes?: string | null;
  discountMinor?: number | null;
  roundOffApplied?: boolean;
  lines?: CreditNoteLineInput[];
}): CreditNoteInput => {
  const out: CreditNoteInput = {};
  if (values.invoiceId) out.invoice_id = Number(values.invoiceId);
  if (values.issueDate) out.issue_date = values.issueDate;
  if (values.reason) out.reason = values.reason;
  // Null is meaningful here — it clears the note — so it is sent, unlike undefined.
  if (values.reasonText !== undefined) out.reason_text = values.reasonText || null;
  if (values.notes !== undefined) out.notes = values.notes || null;
  if (values.discountMinor !== null && values.discountMinor !== undefined) {
    out.discount_minor = values.discountMinor;
  }
  if (values.roundOffApplied !== undefined) out.round_off_applied = values.roundOffApplied;
  if (values.lines) out.line_items = values.lines;
  return out;
};
