// SRS 7.5 (BI-X5): the quotes (estimates) an organization sends its own clients.
//
// The shapes here mirror the API's, converted to camelCase in `mappers.ts` the same way
// the invoices, credit notes, clients and products libraries do it.
//
// **The two rules worth stating up front.**
//
// A quote is an OFFER, not a bill. Nothing is owed on one, so there is no paid amount,
// no balance and no overdue: a quote that is never accepted simply lapses. The tax on it
// is *indicative* — worked out against today's rules so the figure is honest, but never
// filed, and recomputed for real when the quote becomes an invoice.
//
// Expiry is not a status. The server works it out on read by comparing `valid_until`
// against the organization's own today, so a quote is never left sitting in a stale
// "expired" state by a sweep that did not run. A quote with no `valid_until` is an open
// offer and is never expired.

import type { InvoiceLineUnit, InvoiceTax, InvoiceTaxMode } from "@/lib/invoices/types";

// ─── Status ──────────────────────────────────────────────────────────────────

// Five, and the shape of the lifecycle matters: draft and sent are the tenant's own
// doing, accepted and rejected are the client's answer recorded by staff, and converted
// is terminal — the offer became a real invoice and the quote is now history.
export type QuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "converted";

export type QuoteStatusFilter = QuoteStatus | "all";

export const QUOTE_STATUSES: QuoteStatus[] = [
  "draft",
  "sent",
  "accepted",
  "rejected",
  "converted",
];

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  rejected: "Rejected",
  converted: "Invoiced",
};

export const QUOTE_STATUS_HELP: Record<QuoteStatus, string> = {
  draft: "Not sent yet. You can still change or delete it, and it has cost the client nothing.",
  sent: "The client has it. You can still change the terms and send it again.",
  accepted: "The client said yes. Turn it into an invoice when you're ready to bill it.",
  rejected: "The client said no. It stays on the record as what you offered.",
  converted: "This became a real invoice. Change the invoice, not the quote.",
};

export const QUOTE_STATUS_VARIANT: Record<
  QuoteStatus,
  "default" | "secondary" | "outline" | "warning" | "destructive" | "success"
> = {
  draft: "secondary",
  sent: "default",
  accepted: "success",
  rejected: "destructive",
  converted: "outline",
};

export const QUOTE_STATUS_FILTERS: Array<{ value: QuoteStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "sent", label: "Sent" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
  { value: "converted", label: "Invoiced" },
];

// A status the server knows about but this build does not: shown as-is rather than
// dropped, so an unfamiliar value never reads as an empty cell.
export const quoteStatusLabel = (status: string): string =>
  QUOTE_STATUS_LABEL[status as QuoteStatus] ?? status;

export const quoteStatusVariant = (
  status: string,
): "default" | "secondary" | "outline" | "warning" | "destructive" | "success" =>
  QUOTE_STATUS_VARIANT[status as QuoteStatus] ?? "secondary";

// ─── What can be done to it ──────────────────────────────────────────────────

// Worked out from the status in one place, so the list, the detail and the form all
// agree about which buttons exist. These mirror the service's own status sets; the
// server is still the authority and refuses anything these let through.
export const isQuoteEditable = (status: QuoteStatus): boolean =>
  status === "draft" || status === "sent";

export const isQuoteDeletable = (status: QuoteStatus): boolean => status === "draft";

// A sent quote can be sent again — that is how a re-send works, there is no separate
// route. An accepted one can be too, so the client has the paper it agreed to.
export const isQuoteSendable = (status: QuoteStatus): boolean =>
  status === "draft" || status === "sent" || status === "accepted";

// Only a sent quote can be answered: there is nothing to accept before it has gone out,
// and an answer already given is not changed, it is superseded by a new quote.
export const isQuoteDecidable = (status: QuoteStatus): boolean => status === "sent";

export const isQuoteConvertible = (status: QuoteStatus): boolean => status === "accepted";

// ─── Its lines ───────────────────────────────────────────────────────────────

// Every column is a snapshot taken when the line was written, never read back from the
// catalogue. That is what makes a quote an offer: the price stands as quoted even if the
// price list moves the next day.
export interface QuoteLineItem {
  id: string;
  productId: string | null;
  description: string;
  hsnSacCode: string | null;
  quantity: number;
  unit: InvoiceLineUnit | null;
  rateMinor: number;
  discountMinor: number;
  lineTotalMinor: number;
  // Both are sent, unlike a credit note's line: the id is what conversion passes to the
  // invoice so the bill charges today's value for that rate, and the basis points are
  // what this quote actually offered.
  taxRateId: string | null;
  taxRateBp: number | null;
  taxRatePercent: number | null;
  taxRateName: string | null;
  sortOrder: number;
}

// ─── Whom it is for ──────────────────────────────────────────────────────────

export interface QuoteClient {
  id: string;
  companyName: string;
  contactPerson: string | null;
  email: string | null;
  status: string;
}

// ─── The quote ───────────────────────────────────────────────────────────────

export interface Quote {
  id: string;
  publicId: string | null;
  // Never null, unlike an invoice's: a quote takes its number the moment it is created.
  // A gap in the series is harmless, because nothing is filed from a quote.
  quoteNumber: string;
  financialYear: string | null;
  status: QuoteStatus;
  clientId: string;
  client: QuoteClient | null;
  issueDate: string | null;
  // The day the offer stops standing. Null is a real answer — an open offer.
  validUntil: string | null;
  // Worked out by the server on read, not stored and not a status. A quote can be
  // expired and still be a draft, or expired and already accepted.
  expired: boolean;
  currency: string;
  exchangeRate: number | null;
  subtotalMinor: number;
  discountMinor: number;
  shippingMinor: number;
  taxMode: InvoiceTaxMode;
  // Always true on a quote, and said by the server rather than assumed here: no tax is
  // ever filed from a quote, and these figures are what the invoice would charge if the
  // rules do not move before it is raised.
  taxIndicative: boolean;
  tax: InvoiceTax;
  // The same figure as the slabs added up, sent in its own right. Read rather than
  // derived, so the panel and the server cannot differ by a rounded paisa.
  taxTotalMinor: number;
  roundOffApplied: boolean;
  roundOffMinor: number;
  totalMinor: number;
  notes: string | null;
  terms: string | null;
  sentAt: string | null;
  lastEmailedAt: string | null;
  acceptedAt: string | null;
  rejectedAt: string | null;
  declineReason: string | null;
  // Set only on a converted quote: the invoice this became. The link a screen offers.
  convertedInvoiceId: string | null;
  convertedAt: string | null;
  // What the invoice actually came to, kept from the moment of conversion — so the
  // tenant can still see on Monday that Friday's bill moved away from the quote.
  convertedTotalMinor: number | null;
  templateId: string | null;
  templateCleared: boolean;
  hasPdf: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

// The list and the detail are the same shape bar the lines: the server sends the client
// block on both, so a row needs nothing extra.
export type QuoteRow = Quote;

export interface QuoteDetail extends Quote {
  lineItems: QuoteLineItem[];
}

// ─── What convert answers ────────────────────────────────────────────────────

// The non-blocking warning. Null when the recomputed invoice matched the quoted total;
// otherwise the two figures and the difference, so a screen can say by how much and in
// which direction the bill moved rather than hiding that it did.
//
// **This is never a refusal.** The invoice is already created and already real when this
// arrives. A screen shows it; it does not treat it as an error or offer to undo.
export interface QuoteTotalChange {
  quotedTotalMinor: number;
  invoiceTotalMinor: number;
  // Positive means the invoice costs MORE than was quoted. The server's own sign, kept
  // as it is: flipping it here would reverse the meaning of every message about it.
  deltaMinor: number;
  differs: boolean;
  message: string;
}

// What the convert call gives back: the quote as it now stands (converted, carrying the
// invoice's id), the invoice that was created, and the warning if there is one.
export interface QuoteConversion {
  quote: QuoteDetail;
  // The real invoice, mapped by the invoices library — not a quote. Keeping it in its own
  // field under its own type is what stops a screen reading a quote's total where it
  // means the invoice's.
  invoice: import("@/lib/invoices/types").InvoiceDetail;
  totalChange: QuoteTotalChange | null;
}

// ─── What the form sends ─────────────────────────────────────────────────────

// Identical to an invoice line's, because the server reuses the invoice's own schema for
// a quote line so the two can never drift — which is what keeps conversion possible.
export type QuoteLineInput = import("@/lib/invoices/types").InvoiceLineInput;

export interface QuoteInput {
  client_id?: number;
  issue_date?: string;
  valid_until?: string | null;
  quote_number?: string | null;
  line_items?: QuoteLineInput[];
  discount_minor?: number;
  shipping_minor?: number;
  round_off_applied?: boolean;
  currency?: string;
  exchange_rate?: number;
  template_id?: number | null;
  notes?: string | null;
  terms?: string | null;
}

export interface SendQuoteInput {
  skip_email?: boolean;
}

export interface AcceptQuoteInput {
  decided_on?: string;
}

export interface RejectQuoteInput {
  decided_on?: string;
  decline_reason?: string | null;
}

export interface ConvertQuoteInput {
  issue_date?: string;
  due_date?: string;
  // The tenant has seen the figures and wants the invoice anyway. Sending it does not
  // change what the server does — a difference is allowed and reported either way — it
  // records that the warning was read, so the audit says the move was noticed.
  acknowledge_total_change?: boolean;
}

// ─── Error codes, in plain words ─────────────────────────────────────────────

export const QUOTE_ERROR = {
  notFound: "QUOTE_NOT_FOUND",
  locked: "QUOTE_LOCKED",
  notDeletable: "QUOTE_NOT_DELETABLE",
  notSendable: "QUOTE_NOT_SENDABLE",
  notDecidable: "QUOTE_NOT_DECIDABLE",
  notAccepted: "QUOTE_NOT_ACCEPTED",
  alreadyConverted: "QUOTE_ALREADY_CONVERTED",
  convertLinkFailed: "QUOTE_CONVERT_LINK_FAILED",
  noLines: "QUOTE_HAS_NO_LINES",
  totalNegative: "QUOTE_TOTAL_NEGATIVE",
  numberTaken: "QUOTE_NUMBER_TAKEN",
  validUntilBeforeIssue: "VALID_UNTIL_BEFORE_ISSUE",
  clientInactive: "CLIENT_INACTIVE",
  clientNotFound: "CLIENT_NOT_FOUND",
  lineDescriptionRequired: "LINE_DESCRIPTION_REQUIRED",
  lineDiscountTooLarge: "LINE_DISCOUNT_TOO_LARGE",
  taxRateNotFound: "TAX_RATE_NOT_FOUND",
  taxRateRetired: "TAX_RATE_RETIRED",
  taxRateTooHigh: "TAX_RATE_TOO_HIGH",
  templateNotFound: "INVOICE_TEMPLATE_NOT_FOUND",
  validationFailed: "VALIDATION_FAILED",
  forbidden: "FORBIDDEN",
} as const;

export const quoteErrorCodeOf = (error: any): string | undefined => error?.response?.data?.code;

export const quoteErrorDataOf = (error: any): any => error?.response?.data?.data ?? null;

// Turned into something a person can act on, in one place, so the list, the form and the
// detail all say the same thing about the same code. Anything else falls back to the
// API's own message, which is already written for a reader.
export const quoteErrorMessage = (error: any, fallback: string): string => {
  const data = error?.response?.data;
  switch (data?.code) {
    case QUOTE_ERROR.notFound:
      return "That quote no longer exists. It may have been removed while this page was open.";
    case QUOTE_ERROR.locked:
      return data?.message
        || "This quote can't be changed any more. Copy it into a new one instead.";
    case QUOTE_ERROR.notDeletable:
      return "Only a draft can be deleted. A quote that has gone out is the record of what you offered.";
    case QUOTE_ERROR.notSendable:
      return "This quote can't be sent. One that became an invoice shouldn't go out again — it would invite a second payment.";
    case QUOTE_ERROR.notDecidable:
      return "Send the quote before recording what the client said about it. An answer already recorded can't be changed — raise a new quote instead.";
    case QUOTE_ERROR.notAccepted:
      return "Record that the client accepted this quote before turning it into an invoice.";
    case QUOTE_ERROR.alreadyConverted:
      return "This quote has already become an invoice. Open that invoice rather than converting again.";
    case QUOTE_ERROR.convertLinkFailed:
      return "The invoice was created, but the quote couldn't be marked as converted. Don't convert it again — check your invoice list first.";
    case QUOTE_ERROR.noLines:
      return "Add at least one line before sending or invoicing this quote.";
    case QUOTE_ERROR.totalNegative:
      return "This quote comes to less than nothing. Check the discount against the lines.";
    case QUOTE_ERROR.numberTaken:
      return "That quote number is already used. Leave it blank to take the next one in your series.";
    case QUOTE_ERROR.validUntilBeforeIssue:
      return "The offer can't stop being valid before the day the quote is dated.";
    case QUOTE_ERROR.clientInactive:
      return "That client is inactive, so a new quote can't be raised for them. Make the client active again first.";
    case QUOTE_ERROR.clientNotFound:
      return "That client no longer exists.";
    case QUOTE_ERROR.lineDescriptionRequired:
      return "Every line needs either an item or a description.";
    case QUOTE_ERROR.lineDiscountTooLarge:
      return "A line's discount can't be more than the line comes to.";
    case QUOTE_ERROR.taxRateNotFound:
      return "One of the tax rates on this quote no longer exists.";
    // Deliberately the opposite of a credit note's, which allows a retired rate: a credit
    // reverses tax that was already charged, but a quote offers a price for the future,
    // and quoting at a rate you have stopped using would promise a price the eventual
    // invoice could not honour.
    case QUOTE_ERROR.taxRateRetired:
      return "That tax rate has been retired, so it can't be quoted at — the invoice wouldn't be able to charge it. Pick a rate you still use.";
    case QUOTE_ERROR.taxRateTooHigh:
      return "That tax rate is too high.";
    case QUOTE_ERROR.templateNotFound:
      return "That invoice template no longer exists. Pick another look for this quote.";
    case QUOTE_ERROR.forbidden:
      return "You don't have permission to do that. Turning a quote into an invoice needs the \"Convert quotes\" permission, which is separate from drafting and sending one.";
    default:
      return data?.message || fallback;
  }
};

// The already-converted refusal carries the invoice it became, so a dialog offers a link
// to that invoice rather than making the tenant go and search for it.
export const convertedInvoiceIdOf = (error: any): string | null => {
  const code = quoteErrorCodeOf(error);
  if (code !== QUOTE_ERROR.alreadyConverted && code !== QUOTE_ERROR.convertLinkFailed) return null;
  const id = quoteErrorDataOf(error)?.invoice_id;
  return id === null || id === undefined ? null : String(id);
};
