// SRS 7.9 (BI-R1 to BI-R3): the billing reports over the invoices an organization sends
// its own clients — revenue over time, aging, the collection rate, revenue by client and
// by product, the GSTR-1-ready tax summary and payments received.
//
// The shapes mirror the API's, converted to camelCase in `mappers.ts`, the same way the
// invoices, credit notes, clients and products libraries do it.
//
// **Two rules hold everywhere in here, and the screens are built on them:**
//
//  1. *Every report answers per currency and currencies are never added together.* Each
//     report's `data` is a LIST of blocks, one per currency the organization actually
//     billed in — not an object. A screen picks one block to show and names its
//     currency; it never sums across them. ₹1,000 plus $1,000 is not 2,000 of anything.
//  2. *Money is whole minor units.* Every `*Minor` field is an integer in the smallest
//     unit of its block's currency, so it can be added and compared exactly. Divide only
//     at the moment of display, through `formatMinor` / `formatMinorShort`.
//
// Percentages arrive in **basis points** (`*Bp`), so 8358 is 83.58%. A `null` is a real
// answer meaning "there is no rate" — a month in which nothing was billed has no
// collection rate, and showing 0% would read as a month everybody refused to pay.

import { apiErrorMessage } from "@/lib/auth/errors";

// ─── What there is to report ─────────────────────────────────────────────────

export type BillingReportType =
  | "revenue_over_time"
  | "aging"
  | "collection_rate"
  | "revenue_by_client"
  | "revenue_by_product"
  | "tax_summary"
  | "payments_received";

// The order the screen shows them in. Same order as the server's list, so the tabs and
// the API's default both read the same way round.
export const BILLING_REPORT_TYPES: BillingReportType[] = [
  "revenue_over_time",
  "aging",
  "collection_rate",
  "revenue_by_client",
  "revenue_by_product",
  "tax_summary",
  "payments_received",
];

// Short labels for the tabs. The API also sends a title per report, which is what the
// heading above the table uses; these are the shorter forms a tab strip needs.
export const BILLING_REPORT_TAB_LABEL: Record<BillingReportType, string> = {
  revenue_over_time: "Revenue",
  aging: "Aging",
  collection_rate: "Collection",
  revenue_by_client: "By client",
  revenue_by_product: "By product",
  tax_summary: "Tax (GST)",
  payments_received: "Payments",
};

export type BillingReportGranularity = "day" | "week" | "month" | "quarter";

export const GRANULARITY_LABEL: Record<BillingReportGranularity, string> = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
  quarter: "Quarterly",
};

// BI-R2's three formats. PDF is the one a report is sent to somebody in; CSV and Excel
// are the ones it is worked on in.
export type BillingReportFormat = "csv" | "xlsx" | "pdf";

export const FORMAT_LABEL: Record<BillingReportFormat, string> = {
  csv: "CSV",
  xlsx: "Excel",
  pdf: "PDF",
};

// ─── Revenue over time ───────────────────────────────────────────────────────

export interface RevenuePoint {
  // The bucket's key: a date for a day or a week (the Monday), 2026-03 for a month,
  // 2026-Q1 for a quarter. Sorts as text, which is why it is shaped this way.
  period: string;
  billedMinor: number;
  collectedMinor: number;
  // What credit notes took back in this period. Shown beside the two series rather than
  // subtracted from either: netting it off quietly would make the billed figure
  // disagree with the invoices list.
  creditedMinor: number;
  invoices: number;
  payments: number;
}

export interface RevenueOverTimeBlock {
  currency: string;
  granularity: BillingReportGranularity;
  // Includes the empty buckets. A revenue chart with the quiet months missing slopes
  // upwards out of nothing, so the gaps are real points at zero.
  points: RevenuePoint[];
  totals: {
    billedMinor: number;
    collectedMinor: number;
    creditedMinor: number;
    invoices: number;
    payments: number;
  };
}

// ─── Aging ───────────────────────────────────────────────────────────────────

export type AgingBucketKey = "0_30" | "31_60" | "61_90" | "90_plus";

export interface AgingBucket {
  key: AgingBucketKey;
  label: string;
  outstandingMinor: number;
  invoices: number;
}

export interface AgingClientRow {
  clientId: string | null;
  clientPublicId: string | null;
  clientName: string | null;
  // Keyed by bucket, so a row is read across the four columns.
  buckets: Record<AgingBucketKey, { outstandingMinor: number; invoices: number }>;
  outstandingMinor: number;
  invoices: number;
}

export interface AgingBlock {
  currency: string;
  // Aging is a statement about NOW, not about the chosen period: an invoice raised two
  // years ago and still unpaid is exactly the row the report exists to show.
  asOf: string | null;
  buckets: AgingBucket[];
  clients: AgingClientRow[];
  oldestDaysOverdue: number | null;
  totals: { outstandingMinor: number; invoices: number };
}

// ─── Collection rate ─────────────────────────────────────────────────────────

export interface CollectionRateBlock {
  currency: string;
  range: { from: string | null; to: string | null };
  billedMinor: number;
  creditedMinor: number;
  // Billed less credit notes: what could actually have been collected. An invoice that
  // was credited back was never collectable, and counting it would make a perfect month
  // look like a failure.
  collectableMinor: number;
  collectedMinor: number;
  outstandingMinor: number;
  // Null when nothing was billed. See the note at the top of this file.
  collectionRateBp: number | null;
  invoices: number;
  paidInFull: number;
}

// ─── Revenue by client ───────────────────────────────────────────────────────

export interface RevenueClientRow {
  clientId: string | null;
  clientPublicId: string | null;
  clientName: string | null;
  clientEmail: string | null;
  billedMinor: number;
  creditedMinor: number;
  netBilledMinor: number;
  // What has been received against THIS period's invoices — not receipts dated in the
  // period. That is a different question, and it is what the payments report answers.
  collectedMinor: number;
  outstandingMinor: number;
  taxMinor: number;
  invoices: number;
  shareBp: number | null;
}

export interface RevenueByClientBlock {
  currency: string;
  clients: RevenueClientRow[];
  totals: {
    billedMinor: number;
    creditedMinor: number;
    collectedMinor: number;
    outstandingMinor: number;
    invoices: number;
  };
}

// ─── Revenue by product ──────────────────────────────────────────────────────

export interface RevenueProductRow {
  productId: string | null;
  productPublicId: string | null;
  // The invoice LINE's own description, not the catalogue's current name: renaming a
  // product does not rewrite what past invoices said they sold.
  name: string | null;
  sku: string | null;
  hsnSacCode: string | null;
  // False for a free-text line, or one whose product has since gone. Those lines are
  // kept and grouped by their description — dropping them would make the report fail to
  // add up to what was billed.
  isCatalogueItem: boolean;
  quantity: number;
  // Before tax. The invoice-level discount, shipping and round-off are not spread
  // across products, because they are not attributable to one.
  revenueMinor: number;
  discountMinor: number;
  taxMinor: number;
  invoices: number;
  lines: number;
  shareBp: number | null;
}

export interface RevenueByProductBlock {
  currency: string;
  products: RevenueProductRow[];
  totals: { revenueMinor: number; discountMinor: number; taxMinor: number; lines: number };
}

// ─── Tax summary (GSTR-1 ready) ──────────────────────────────────────────────

// "GSTR-1 ready" means these are the figures a GSTR-1 is filled in from, grouped the way
// the return groups them. Nothing is filed: there is no GST portal integration in this
// product, and the screen says so rather than implying one.
export interface TaxRateRow {
  rateBp: number;
  ratePercent: number;
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  taxMinor: number;
  invoices: number;
}

export interface TaxGroupRow {
  // B2B when the buyer had a GSTIN on the invoice, B2C when they did not — read off
  // what the invoice COPIED, so a client who registered last month does not turn last
  // year's B2C invoices into B2B ones.
  supplyType: "b2b" | "b2c";
  gstin: string | null;
  clientName: string | null;
  placeOfSupplyStateCode: string | null;
  placeOfSupplyState: string | null;
  rates: TaxRateRow[];
  taxableMinor: number;
  taxMinor: number;
  invoiceTotalMinor: number;
  documents: number;
}

export interface TaxStateRow {
  stateCode: string | null;
  state: string | null;
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  taxMinor: number;
  invoices: number;
}

export interface TaxSummaryBlock {
  currency: string;
  range: { from: string | null; to: string | null };
  b2b: TaxGroupRow[];
  b2c: TaxGroupRow[];
  byRate: TaxRateRow[];
  byState: TaxStateRow[];
  // Invoices outside GST, counted with their value so the report accounts for every
  // issued document rather than quietly covering only the taxed ones.
  excluded: {
    noTaxInvoices: number;
    noTaxMinor: number;
    exportInvoices: number;
    exportMinor: number;
  };
  totals: {
    taxableMinor: number;
    taxMinor: number;
    invoiceTotalMinor: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
  };
}

// ─── Payments received ───────────────────────────────────────────────────────

export interface PaymentMethodRow {
  method: string;
  receivedMinor: number;
  payments: number;
}

export interface PaymentClientRow {
  clientId: string | null;
  clientName: string | null;
  receivedMinor: number;
  payments: number;
}

export interface PaymentsReceivedBlock {
  currency: string;
  range: { from: string | null; to: string | null };
  granularity: BillingReportGranularity | null;
  points: Array<{ period: string; receivedMinor: number; payments: number }>;
  byMethod: PaymentMethodRow[];
  byClient: PaymentClientRow[];
  totals: {
    receivedMinor: number;
    payments: number;
    // Excluded from the totals above and counted here instead: what was claimed stays
    // on the record, so a report that silently dropped a reversal would not explain why
    // a month's figure changed.
    reversedMinor: number;
    reversedCount: number;
  };
}

// How a payment method reads on screen. The server sends the stored enum value.
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  cheque: "Cheque",
  bank_transfer: "Bank transfer",
  upi: "UPI",
  card: "Card",
  online: "Online",
  other: "Other",
};

// ─── One report, and the whole answer ────────────────────────────────────────

// Every report's blocks, discriminated by type so a component that reads
// `reports.aging` gets aging rows and not revenue points.
export interface BillingReportBlocks {
  revenue_over_time: RevenueOverTimeBlock[];
  aging: AgingBlock[];
  collection_rate: CollectionRateBlock[];
  revenue_by_client: RevenueByClientBlock[];
  revenue_by_product: RevenueByProductBlock[];
  tax_summary: TaxSummaryBlock[];
  payments_received: PaymentsReceivedBlock[];
}

export interface BillingReport<T extends BillingReportType = BillingReportType> {
  type: T;
  // The heading and the explanation come from the server, so both sides say the same
  // thing about what a figure means rather than each writing its own wording.
  title: string;
  note: string;
  data: BillingReportBlocks[T];
}

export interface BillingReportsResponse {
  range: { from: string; to: string; days: number };
  granularity: BillingReportGranularity;
  asOf: string;
  generatedAt: string;
  // The organization's own currency: which block to show first. NOT a currency anything
  // was converted into — nothing here is converted.
  organizationCurrency: string;
  timeZone: string;
  reports: Partial<{ [K in BillingReportType]: BillingReport<K> }>;
  notes: string[];
}

// ─── Asking for them ─────────────────────────────────────────────────────────

export interface BillingReportsQuery {
  from?: string;
  to?: string;
  granularity?: BillingReportGranularity;
  // Omitted means every report, which is what the screen asks for: they share the
  // period and most of the rows, so one read is what makes the figures agree.
  reports?: BillingReportType[];
}

export interface BillingReportExportQuery {
  report: BillingReportType;
  format?: BillingReportFormat;
  from?: string;
  to?: string;
  granularity?: BillingReportGranularity;
  // Which currency's block to write out. A report answers per currency and a file is one
  // table, so the screen sends whichever block is on screen.
  currency?: string;
}

export const billingReportErrorMessage = (error: unknown, fallback = "Couldn't load your reports") =>
  apiErrorMessage(error, fallback);
