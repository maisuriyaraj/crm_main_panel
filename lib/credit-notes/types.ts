// SRS 7.6 (BI-X2): the credit notes an organization raises against its own invoices.
//
// The shapes here mirror the API's, converted to camelCase in `mappers.ts` the same
// way the invoices, clients and products libraries do it.
//
// **The one rule worth stating up front:** a credit note is always in the currency of
// the invoice it credits, and nothing in the panel ever converts money. A credit note
// in USD reduces a USD invoice; it is never added to a rupee figure.

import type { InvoiceLineUnit, InvoiceTax } from "@/lib/invoices/types";

// ─── Status ──────────────────────────────────────────────────────────────────

// Only two, and the difference matters: a draft is the tenant's own working paper and
// credits nothing. Issuing is what makes the credit real — it takes a number out of
// the gapless series and starts reducing what the client owes.
export type CreditNoteStatus = "draft" | "issued";

export type CreditNoteStatusFilter = CreditNoteStatus | "all";

export const CREDIT_NOTE_STATUS_LABEL: Record<CreditNoteStatus, string> = {
  draft: "Draft",
  issued: "Issued",
};

export const CREDIT_NOTE_STATUS_HELP: Record<CreditNoteStatus, string> = {
  draft: "Not given to the client yet, so it reduces nothing. You can still change or delete it.",
  issued: "Given to the client. It has a number and it is reducing what they owe.",
};

export const CREDIT_NOTE_STATUS_VARIANT: Record<
  CreditNoteStatus,
  "default" | "secondary" | "outline" | "warning" | "destructive" | "success"
> = {
  draft: "secondary",
  issued: "success",
};

export const CREDIT_NOTE_STATUS_FILTERS: Array<{ value: CreditNoteStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "issued", label: "Issued" },
];

// ─── Why it was raised ───────────────────────────────────────────────────────

// The server's own enum. The list endpoint also sends these under `meta.reasons`, and
// the dialog prefers that list so a reason added on the server appears here without a
// panel change; this is the fallback for when the list has not been read yet.
export type CreditNoteReason = "return" | "correction" | "discount" | "cancellation" | "other";

export const CREDIT_NOTE_REASONS: CreditNoteReason[] = [
  "return",
  "correction",
  "discount",
  "cancellation",
  "other",
];

export const CREDIT_NOTE_REASON_LABEL: Record<CreditNoteReason, string> = {
  return: "Goods or services returned",
  correction: "Correcting a mistake on the invoice",
  discount: "Discount agreed after invoicing",
  cancellation: "Order cancelled",
  other: "Something else",
};

// A reason the server knows about but this build does not: shown as-is rather than
// dropped, so an unfamiliar value never reads as an empty field.
export const creditNoteReasonLabel = (reason: string | null): string => {
  if (!reason) return "No reason given";
  return CREDIT_NOTE_REASON_LABEL[reason as CreditNoteReason] ?? reason;
};

// ─── Its lines ───────────────────────────────────────────────────────────────

export interface CreditNoteLineItem {
  id: string;
  // The line of the credited invoice this reverses. Null for a line typed by hand,
  // which is allowed: crediting something the invoice did not itemise is a real case.
  invoiceLineItemId: string | null;
  productId: string | null;
  description: string;
  hsnSacCode: string | null;
  quantity: number;
  unit: InvoiceLineUnit | null;
  rateMinor: number;
  discountMinor: number;
  lineTotalMinor: number;
  // The rate is sent in basis points only — 1800 for 18% — and the percent is derived
  // here. Unlike an invoice line there is no tax-rate id on the way out: the id is
  // kept server-side for traceability and the VALUE is what was copied onto the line.
  taxRateBp: number | null;
  taxRatePercent: number | null;
  taxRateName: string | null;
  sortOrder: number;
}

// ─── The invoice it credits ──────────────────────────────────────────────────

// Sent with the credit note so a screen can say what is left on the invoice without a
// second request. `creditableMinor` is the ceiling: a credit note may not take an
// invoice below zero, and the server refuses one that would.
export interface CreditNoteInvoice {
  id: string;
  invoiceNumber: string | null;
  status: string;
  issueDate: string | null;
  currency: string;
  totalMinor: number;
  amountPaidMinor: number;
  // What the invoice says is owed before credits. A screen showing what is left to
  // pay wants `effectiveBalanceMinor` instead.
  balanceMinor: number;
  creditedMinor: number;
  effectiveBalanceMinor: number;
  fullyCredited: boolean;
  partlyCredited: boolean;
  // How much of this invoice may still be credited.
  creditableMinor: number;
}

// ─── The credit note ─────────────────────────────────────────────────────────

export interface CreditNote {
  id: string;
  publicId: string | null;
  // Null while it is an unnumbered draft. A draft burns no number, so abandoning one
  // leaves no gap in the series.
  creditNoteNumber: string | null;
  financialYear: string | null;
  numberedAt: string | null;
  invoiceId: string;
  clientId: string;
  status: CreditNoteStatus;
  issueDate: string | null;
  issueDateDisplay: string | null;
  reason: string | null;
  reasonText: string | null;
  // Always the credited invoice's currency. Never chosen separately.
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  taxTotalMinor: number;
  roundOffApplied: boolean;
  roundOffMinor: number;
  totalMinor: number;
  // The tax being reversed, per rate slab, exactly as the invoice charged it —
  // inherited from that invoice, not decided again.
  tax: InvoiceTax;
  notes: string | null;
  issuedAt: string | null;
  // Whether it may still be changed. Only a draft can.
  editable: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

// A row in the list, with the little its client and invoice need to show.
export interface CreditNoteRow extends CreditNote {
  client: { id: string; publicId: string | null; companyName: string; email: string | null } | null;
  invoice: { id: string; invoiceNumber: string | null; status: string; totalMinor: number } | null;
}

// The whole detail read: one call gives a screen everything about a credit note.
export interface CreditNoteDetail extends CreditNote {
  createdBy: { id: string; fullName: string } | null;
  lineItems: CreditNoteLineItem[];
  invoice: CreditNoteInvoice | null;
}

// ─── The cards ───────────────────────────────────────────────────────────────

// One per currency actually present, never one for the whole list: two credit notes in
// different currencies are two different quantities and adding them gives nothing.
export interface CreditNoteSummary {
  currency: string;
  // Issued only. A draft has credited nothing.
  creditedMinor: number;
  draftMinor: number;
  counts: { total: number; draft: number; issued: number };
}

// ─── What the dialog sends ───────────────────────────────────────────────────

export interface CreditNoteLineInput {
  // Sending this is the common case and makes every other field optional: the
  // description, HSN code, quantity, rate and tax rate all default from that invoice
  // line, which is what keeps the reversal matching what was charged.
  invoice_line_item_id?: number | null;
  product_id?: number | null;
  description?: string;
  hsn_sac_code?: string | null;
  quantity?: number;
  unit?: InvoiceLineUnit;
  rate_minor?: number;
  discount_minor?: number;
  tax_rate_id?: number | null;
  sort_order?: number;
}

export interface CreditNoteInput {
  invoice_id?: number;
  issue_date?: string;
  reason?: string;
  reason_text?: string | null;
  line_items?: CreditNoteLineInput[];
  discount_minor?: number;
  round_off_applied?: boolean;
  notes?: string | null;
}

// ─── Error codes, in plain words ─────────────────────────────────────────────

export const CREDIT_NOTE_ERROR = {
  notFound: "CREDIT_NOTE_NOT_FOUND",
  notEditable: "CREDIT_NOTE_NOT_EDITABLE",
  notDeletable: "CREDIT_NOTE_NOT_DELETABLE",
  alreadyIssued: "CREDIT_NOTE_ALREADY_ISSUED",
  notIssued: "CREDIT_NOTE_NOT_ISSUED",
  noLines: "CREDIT_NOTE_NO_LINES",
  totalZero: "CREDIT_NOTE_TOTAL_ZERO",
  totalNegative: "CREDIT_NOTE_TOTAL_NEGATIVE",
  beforeInvoice: "CREDIT_NOTE_BEFORE_INVOICE",
  exceedsInvoice: "CREDIT_EXCEEDS_INVOICE",
  invoiceNotCreditable: "INVOICE_NOT_CREDITABLE",
  invoiceNotFound: "INVOICE_NOT_FOUND",
  lineNotOnInvoice: "INVOICE_LINE_NOT_ON_INVOICE",
  lineDescriptionRequired: "LINE_DESCRIPTION_REQUIRED",
  lineDiscountTooLarge: "LINE_DISCOUNT_TOO_LARGE",
  taxRateNotFound: "TAX_RATE_NOT_FOUND",
  taxRateTooHigh: "TAX_RATE_TOO_HIGH",
  validationFailed: "VALIDATION_FAILED",
  forbidden: "FORBIDDEN",
} as const;

export const creditNoteErrorCodeOf = (error: any): string | undefined => error?.response?.data?.code;

export const creditNoteErrorDataOf = (error: any): any => error?.response?.data?.data ?? null;

// Turned into something a person can act on, in one place, so the list, the dialog and
// the detail all say the same thing about the same code. Anything else falls back to
// the API's own message, which is already written for a reader.
export const creditNoteErrorMessage = (error: any, fallback: string): string => {
  const data = error?.response?.data;
  switch (data?.code) {
    case CREDIT_NOTE_ERROR.notFound:
      return "That credit note no longer exists. It may have been removed while this page was open.";
    case CREDIT_NOTE_ERROR.notEditable:
      return "This credit note has been issued, so it can't be changed. An issued credit note is itself the correction — raise another one if you need to.";
    case CREDIT_NOTE_ERROR.notDeletable:
      return "Only an unissued draft can be deleted. An issued credit note stays on the record for good.";
    case CREDIT_NOTE_ERROR.alreadyIssued:
      return "This credit note has already been issued.";
    case CREDIT_NOTE_ERROR.noLines:
      return "Add at least one line to credit.";
    case CREDIT_NOTE_ERROR.totalZero:
      return "This credit note comes to nothing, so there is nothing to credit.";
    case CREDIT_NOTE_ERROR.totalNegative:
      return "This credit note comes to less than nothing. Check the discount against the lines.";
    case CREDIT_NOTE_ERROR.beforeInvoice:
      return "A credit note can't be dated before the invoice it credits.";
    case CREDIT_NOTE_ERROR.exceedsInvoice:
      return "This is more than is left to credit on that invoice. A credit note can at most cancel the invoice, never take it below zero.";
    case CREDIT_NOTE_ERROR.invoiceNotCreditable:
      return "That invoice can't be credited. Only an invoice that has actually gone to the client can be.";
    case CREDIT_NOTE_ERROR.invoiceNotFound:
      return "That invoice no longer exists.";
    case CREDIT_NOTE_ERROR.lineNotOnInvoice:
      return "One of these lines isn't on the invoice being credited.";
    case CREDIT_NOTE_ERROR.lineDescriptionRequired:
      return "Every line needs either an item or a description.";
    case CREDIT_NOTE_ERROR.lineDiscountTooLarge:
      return "A line's discount can't be more than the line comes to.";
    case CREDIT_NOTE_ERROR.taxRateNotFound:
      return "One of the tax rates on this credit note no longer exists.";
    case CREDIT_NOTE_ERROR.taxRateTooHigh:
      return "That tax rate is too high.";
    case CREDIT_NOTE_ERROR.forbidden:
      return "You don't have permission to do that. Issuing a credit note needs the \"Issue credit notes\" permission, which is separate from drafting one.";
    default:
      return data?.message || fallback;
  }
};

// The over-credit refusal carries its own figures, so the dialog shows what is left
// rather than working it out again. The field names are the server's: it sends the
// invoice total, what is already credited, what is therefore still creditable, and
// what was asked for. It sends no currency — the credited invoice's is the only one it
// could be, so the caller passes that in.
export interface CreditCeilingRefusal {
  invoiceTotalMinor: number | null;
  alreadyCreditedMinor: number | null;
  creditableMinor: number | null;
  requestedMinor: number | null;
}

export const creditCeilingRefusalOf = (error: any): CreditCeilingRefusal | null => {
  if (creditNoteErrorCodeOf(error) !== CREDIT_NOTE_ERROR.exceedsInvoice) return null;
  const data = creditNoteErrorDataOf(error);
  if (!data) return null;
  const figure = (value: any): number | null =>
    value === null || value === undefined ? null : Number(value);
  return {
    invoiceTotalMinor: figure(data.invoice_total_minor),
    alreadyCreditedMinor: figure(data.already_credited_minor),
    creditableMinor: figure(data.creditable_minor),
    requestedMinor: figure(data.requested_minor),
  };
};
