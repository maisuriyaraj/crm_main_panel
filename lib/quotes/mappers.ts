// Wire format in, panel shapes out. The same split the invoices, credit notes, clients
// and products mappers use: snake_case on the wire, camelCase in the panel, converted in
// exactly one place so no component ever reads a raw API field.

import { mapInvoiceDetailFromApi } from "@/lib/invoices/mappers";
import {
  TEMPLATE_CHOICE_DEFAULT,
  TEMPLATE_CHOICE_NONE,
} from "@/lib/invoice-templates/types";
import { majorToMinor, parseQuantity, type InvoiceTax, type InvoiceTaxLine, type InvoiceTaxMode } from "@/lib/invoices/types";
import type { InvoiceLineUnit } from "@/lib/invoices/types";
import type {
  ConvertQuoteInput,
  Quote,
  QuoteClient,
  QuoteConversion,
  QuoteDetail,
  QuoteInput,
  QuoteLineInput,
  QuoteLineItem,
  QuoteRow,
  QuoteStatus,
  QuoteTotalChange,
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

export const mapQuoteLineFromApi = (raw: Row = {}): QuoteLineItem => {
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
    // Both are kept. The id is what conversion hands to the invoice, so the bill charges
    // today's value for that rate; the basis points are the value this quote offered.
    // Showing one where the other is meant is how a quote would appear to re-price itself.
    taxRateId: idOrNull(raw.tax_rate_id),
    taxRateBp: bp,
    // Basis points are what the server stores; a percent is what a screen shows.
    // 1800 → 18. Derived rather than asked for, because the API sends only the one.
    taxRatePercent: bp === null ? null : bp / 100,
    taxRateName: text(raw.tax_rate_name),
    sortOrder: num(raw.sort_order),
  };
};

const mapTaxLine = (raw: Row = {}): InvoiceTaxLine => ({
  tax: raw.tax ?? "",
  rateBp: num(raw.rate_bp),
  ratePercent: num(raw.rate_percent),
  taxableMinor: num(raw.taxable_minor),
  amountMinor: num(raw.amount_minor),
});

// A quote sends its tax FLAT — `tax_mode`, `tax_lines`, `cgst_minor` and the rest sit at
// the top level — where an invoice nests the same figures under a `tax` object. So the
// panel's shared `mapTax` cannot be reused here: handed a quote it would read a `tax`
// key that does not exist and quietly report no tax at all. The flat fields are gathered
// into the same shape instead, so one component still draws either document's breakdown.
//
// A quote carries no place-of-supply block: those columns belong to a tax invoice, and a
// quote files nothing. They are left null rather than invented.
const mapQuoteTax = (raw: Row = {}): InvoiceTax => ({
  mode: (raw.tax_mode as InvoiceTaxMode) ?? "none",
  lines: Array.isArray(raw.tax_lines) ? raw.tax_lines.map(mapTaxLine) : [],
  cgstMinor: num(raw.cgst_minor),
  sgstMinor: num(raw.sgst_minor),
  igstMinor: num(raw.igst_minor),
  sellerStateCode: null,
  sellerStateName: null,
  placeOfSupplyCountry: null,
  placeOfSupplyStateCode: null,
  placeOfSupplyStateName: null,
});

const mapQuoteClient = (raw: Row | null | undefined): QuoteClient | null => {
  if (!raw?.id) return null;
  return {
    id: String(raw.id),
    companyName: raw.company_name ?? "",
    contactPerson: text(raw.contact_person),
    email: text(raw.email),
    status: raw.status ?? "",
  };
};

const mapQuoteBase = (raw: Row = {}): Quote => ({
  id: String(raw.id),
  publicId: text(raw.public_id),
  // Never null on a quote, unlike an invoice number: a quote is numbered at creation.
  // The fallback is for a malformed payload only, not a state the API produces.
  quoteNumber: raw.quote_number ?? "",
  financialYear: text(raw.financial_year),
  status: (raw.status as QuoteStatus) ?? "draft",
  clientId: String(raw.client_id ?? ""),
  client: mapQuoteClient(raw.client),
  issueDate: text(raw.issue_date),
  validUntil: text(raw.valid_until),
  expired: raw.expired === true,
  currency: raw.currency ?? "INR",
  exchangeRate: nullableNum(raw.exchange_rate),
  subtotalMinor: num(raw.subtotal_minor),
  discountMinor: num(raw.discount_minor),
  shippingMinor: num(raw.shipping_minor),
  taxMode: (raw.tax_mode as InvoiceTaxMode) ?? "none",
  // The server says this rather than the panel assuming it, so if a quote ever did carry
  // filed tax the screen would stop calling it indicative.
  taxIndicative: raw.tax_indicative !== false,
  tax: mapQuoteTax(raw),
  // Sent as its own field as well as being the sum of the slabs. Read rather than
  // re-added, so the panel cannot disagree with the server by a rounded paisa.
  taxTotalMinor: num(raw.tax_total_minor),
  roundOffApplied: raw.round_off_applied === true,
  roundOffMinor: num(raw.round_off_minor),
  totalMinor: num(raw.total_minor),
  notes: text(raw.notes),
  terms: text(raw.terms),
  sentAt: text(raw.sent_at),
  lastEmailedAt: text(raw.last_emailed_at),
  acceptedAt: text(raw.accepted_at),
  rejectedAt: text(raw.rejected_at),
  declineReason: text(raw.decline_reason),
  convertedInvoiceId: idOrNull(raw.converted_invoice_id),
  convertedAt: text(raw.converted_at),
  convertedTotalMinor: nullableNum(raw.converted_total_minor),
  templateId: idOrNull(raw.template_id),
  templateCleared: raw.template_cleared === true,
  hasPdf: raw.has_pdf === true,
  createdAt: text(raw.created_at),
  updatedAt: text(raw.updated_at),
});

export const mapQuoteRowFromApi = (raw: Row = {}): QuoteRow => mapQuoteBase(raw);

export const mapQuoteDetailFromApi = (raw: Row = {}): QuoteDetail => ({
  ...mapQuoteBase(raw),
  lineItems: Array.isArray(raw.line_items) ? raw.line_items.map(mapQuoteLineFromApi) : [],
});

// ─── What convert answers ────────────────────────────────────────────────────

// The non-blocking warning, if the server sent one. Null stays null: that is the normal
// case and means the invoice came to exactly what was quoted.
//
// `delta_minor` keeps the server's sign — positive means the invoice costs MORE than was
// quoted. Flipping it here would reverse the meaning of every sentence built from it.
export const mapTotalChangeFromApi = (raw: Row | null | undefined): QuoteTotalChange | null => {
  if (!raw) return null;
  return {
    quotedTotalMinor: num(raw.quoted_total_minor),
    invoiceTotalMinor: num(raw.invoice_total_minor),
    deltaMinor: num(raw.delta_minor),
    // Trusted from the server rather than re-derived from the delta: the two agree, and
    // one source for the flag means a screen cannot disagree with the message beside it.
    differs: raw.differs === true,
    message: raw.message ?? "",
  };
};

// The whole convert response. **The one place quote and invoice fields could get mixed
// up**, so they are read from their own halves of the body and mapped by their own
// libraries: `data.quote` through the quote mapper, `data.invoice` through the invoice's.
// The invoice is never flattened into the quote — a screen that read `quote.totalMinor`
// expecting the bill would show the old quoted figure and nobody would notice.
export const mapQuoteConversionFromApi = (body: Row = {}): QuoteConversion => {
  const data = body.data ?? {};
  return {
    quote: mapQuoteDetailFromApi(data.quote ?? {}),
    invoice: mapInvoiceDetailFromApi(data.invoice ?? {}),
    // Carried in `meta`, not `data`: it is a note about the conversion, not part of
    // either document.
    totalChange: mapTotalChangeFromApi(body.meta?.total_change),
  };
};

// A saved quote's stored figures in the shape the shared totals panel reads, so a quote's
// page shows its breakdown through the same component an invoice's does. Its own function
// rather than reusing the invoice's: that one takes an `Invoice`, and passing a quote to
// it would only work by accident of the two shapes overlapping today.
//
// `lineTotals` is empty because the panel does not read it for a saved document — the
// stored line totals are drawn from the lines themselves.
export const totalsFromQuote = (quote: Quote) => ({
  lineTotals: [] as number[],
  subtotalMinor: quote.subtotalMinor,
  discountMinor: quote.discountMinor,
  shippingMinor: quote.shippingMinor,
  taxMode: quote.tax.mode,
  taxLines: quote.tax.lines,
  taxTotalMinor: quote.taxTotalMinor,
  cgstMinor: quote.tax.cgstMinor,
  sgstMinor: quote.tax.sgstMinor,
  igstMinor: quote.tax.igstMinor,
  roundOffApplied: quote.roundOffApplied,
  roundOffMinor: quote.roundOffMinor,
  totalMinor: quote.totalMinor,
});

// ─── Out to the wire ─────────────────────────────────────────────────────────

export interface QuoteLineFormValues {
  // Only for React's key: a line has no id until it is saved, and two blank lines must
  // not share one.
  key: string;
  productId: string | null;
  description: string;
  hsnSacCode: string;
  quantity: string;
  unit: InvoiceLineUnit;
  // Major units as typed ("2500.00").
  rate: string;
  discount: string;
  taxRateId: string | null;
  taxRateName: string | null;
  taxRatePercent: number | null;
}

export interface QuoteFormValues {
  clientId: string | null;
  quoteNumber: string;
  issueDate: string;
  // Where an invoice form has a due date. The opposite meaning: not when money is
  // wanted, but when the offer stops standing. Empty is a real answer — an open offer.
  validUntil: string;
  lines: QuoteLineFormValues[];
  discount: string;
  shipping: string;
  roundOffApplied: boolean;
  notes: string;
  terms: string;
  currency: string;
  exchangeRate: string;
  // The same three-way choice an invoice form carries: a template's id, or one of the two
  // sentinels standing for "my default" and "the built-in look".
  templateChoice: string;
}

let lineKeySeed = 0;
const newLineKey = () => `quote-line-${(lineKeySeed += 1)}`;

export const emptyQuoteLine = (): QuoteLineFormValues => ({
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

export const emptyQuoteForm = (baseCurrency?: string | null): QuoteFormValues => ({
  clientId: null,
  quoteNumber: "",
  issueDate: "",
  validUntil: "",
  lines: [emptyQuoteLine()],
  discount: "",
  shipping: "",
  roundOffApplied: true,
  notes: "",
  terms: "",
  currency: baseCurrency ?? "",
  exchangeRate: "",
  templateChoice: TEMPLATE_CHOICE_DEFAULT,
});

// A quote being edited, back into form values.
export const quoteToFormValues = (quote: QuoteDetail): QuoteFormValues => ({
  clientId: quote.clientId || null,
  quoteNumber: quote.quoteNumber ?? "",
  issueDate: quote.issueDate ?? "",
  validUntil: quote.validUntil ?? "",
  lines: quote.lineItems.length
    ? quote.lineItems.map((line) => ({
        key: newLineKey(),
        productId: line.productId,
        description: line.description,
        hsnSacCode: line.hsnSacCode ?? "",
        quantity: String(line.quantity),
        unit: line.unit ?? "pieces",
        rate: (line.rateMinor / 100).toFixed(2),
        discount: line.discountMinor ? (line.discountMinor / 100).toFixed(2) : "",
        taxRateId: line.taxRateId,
        taxRateName: line.taxRateName,
        taxRatePercent: line.taxRatePercent,
      }))
    : [emptyQuoteLine()],
  discount: quote.discountMinor ? (quote.discountMinor / 100).toFixed(2) : "",
  shipping: quote.shippingMinor ? (quote.shippingMinor / 100).toFixed(2) : "",
  roundOffApplied: quote.roundOffApplied,
  notes: quote.notes ?? "",
  terms: quote.terms ?? "",
  currency: quote.currency,
  // Shown as the server stored it, trailing zeros trimmed: a rate is not money, so 83.5
  // reads as "83.5" rather than "83.50".
  exchangeRate: quote.exchangeRate === null ? "" : String(quote.exchangeRate),
  templateChoice: quote.templateId
    ? quote.templateId
    : quote.templateCleared
      ? TEMPLATE_CHOICE_NONE
      : TEMPLATE_CHOICE_DEFAULT,
});

const numericIdOrNull = (value: string | null): number | null => {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

// A line with nothing in it is not sent: a form usually ends with one blank row somebody
// never filled in, and sending it would be a validation error for something they did not
// do.
export const isBlankQuoteLine = (line: QuoteLineFormValues): boolean =>
  !line.productId && line.description.trim() === "" && majorToMinor(line.rate) === 0;

export const mapQuoteLineFormToApi = (line: QuoteLineFormValues): QuoteLineInput => ({
  product_id: numericIdOrNull(line.productId),
  description: line.description.trim() || undefined,
  hsn_sac_code: line.hsnSacCode.trim() || null,
  quantity: parseQuantity(line.quantity) || 1,
  unit: line.unit,
  rate_minor: majorToMinor(line.rate),
  discount_minor: majorToMinor(line.discount),
  // The tax rate's id, not its basis points. The server copies the rate's current VALUE
  // onto the line, which is what the quote then offers; sending basis points would let
  // the panel invent a rate the organization does not have.
  tax_rate_id: numericIdOrNull(line.taxRateId),
});

// What the form sends. `line_items` always replaces the whole set, which is what the API
// expects: a form posts the lines it has, and there is no second, quiet way for a line to
// change.
//
// `omitClient` is for a PATCH: the update schema does not accept `client_id` at all, so
// sending it — even unchanged — would be refused outright by the server's strict schema.
// Moving a quote to another client is a new quote, not an edit of this one.
export const mapQuoteFormToApi = (
  values: QuoteFormValues,
  {
    baseCurrency,
    omitClient = false,
  }: { baseCurrency?: string | null; omitClient?: boolean } = {},
): QuoteInput => {
  const out: QuoteInput = {
    issue_date: values.issueDate || undefined,
    // Null is meaningful and is sent: it clears the date and makes the offer open-ended.
    // Undefined would leave whatever was there.
    valid_until: values.validUntil || null,
    quote_number: values.quoteNumber.trim() ? values.quoteNumber.trim() : null,
    line_items: values.lines.filter((line) => !isBlankQuoteLine(line)).map(mapQuoteLineFormToApi),
    discount_minor: majorToMinor(values.discount),
    shipping_minor: majorToMinor(values.shipping),
    round_off_applied: values.roundOffApplied,
    notes: values.notes.trim() ? values.notes.trim() : null,
    terms: values.terms.trim() ? values.terms.trim() : null,
  };

  if (!omitClient) {
    const clientId = numericIdOrNull(values.clientId);
    if (clientId) out.client_id = clientId;
  }

  // The same three-way meaning an invoice's template carries. "My default" sends nothing
  // at all, because the field being absent is how "no choice made" is said; the built-in
  // look sends an explicit null, which tells the server not to apply the default at send
  // time. Sending null for both would silently turn every quote built-in.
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

export const mapConvertToApi = (values: {
  issueDate?: string;
  dueDate?: string;
  acknowledgeTotalChange?: boolean;
}): ConvertQuoteInput => {
  const out: ConvertQuoteInput = {};
  if (values.issueDate) out.issue_date = values.issueDate;
  if (values.dueDate) out.due_date = values.dueDate;
  if (values.acknowledgeTotalChange) out.acknowledge_total_change = true;
  return out;
};

// ─── Field errors onto the form ──────────────────────────────────────────────

export interface QuoteFormServerError {
  path: string;
  message: string;
}

// The API's `errors[]` turned into paths this form knows. A line error comes back as
// `line_items.2.rate_minor`, which is the same path the line inputs are named with, so
// the message lands on the right row.
export const mapQuoteApiErrorsToForm = (errors: any): QuoteFormServerError[] => {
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
