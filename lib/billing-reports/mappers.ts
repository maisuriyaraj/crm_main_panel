// Wire format in, panel shapes out. The same split the invoices, credit notes, clients
// and products mappers use: snake_case on the wire, camelCase in the panel, converted in
// exactly one place so no component ever reads a raw API field.
//
// Every money field stays a whole integer of minor units through here. Nothing is
// divided, rounded or formatted in this file — that happens at the moment of display.

import {
  BILLING_REPORT_TYPES,
  type AgingBlock,
  type AgingBucket,
  type AgingBucketKey,
  type AgingClientRow,
  type BillingReport,
  type BillingReportGranularity,
  type BillingReportType,
  type BillingReportsResponse,
  type CollectionRateBlock,
  type PaymentsReceivedBlock,
  type RevenueByClientBlock,
  type RevenueByProductBlock,
  type RevenueOverTimeBlock,
  type TaxGroupRow,
  type TaxRateRow,
  type TaxStateRow,
  type TaxSummaryBlock,
} from "./types";

type Row = Record<string, any>;

const text = (value: any): string | null => (value === undefined || value === "" ? null : value ?? null);

const num = (value: any, fallback = 0): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

// A basis-point or percentage field where null is a real answer: no rate rather than a
// rate of zero. `num` would turn that into 0, which is why it is not used here.
const maybeNum = (value: any): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const list = (value: any): Row[] => (Array.isArray(value) ? value : []);

const range = (value: any) => ({ from: text(value?.from), to: text(value?.to) });

// ─── Revenue over time ───────────────────────────────────────────────────────

const mapRevenueOverTimeBlock = (row: Row): RevenueOverTimeBlock => ({
  currency: row.currency ?? "INR",
  granularity: (row.granularity ?? "month") as BillingReportGranularity,
  points: list(row.points).map((point) => ({
    period: String(point.period ?? ""),
    billedMinor: num(point.billed_minor),
    collectedMinor: num(point.collected_minor),
    creditedMinor: num(point.credited_minor),
    invoices: num(point.invoices),
    payments: num(point.payments),
  })),
  totals: {
    billedMinor: num(row.totals?.billed_minor),
    collectedMinor: num(row.totals?.collected_minor),
    creditedMinor: num(row.totals?.credited_minor),
    invoices: num(row.totals?.invoices),
    payments: num(row.totals?.payments),
  },
});

// ─── Aging ───────────────────────────────────────────────────────────────────

const BUCKET_KEYS: AgingBucketKey[] = ["0_30", "31_60", "61_90", "90_plus"];

// A client's buckets arrive keyed by bucket. Rebuilt with every key present, so a table
// cell never has to cope with a missing bucket: a client with nothing in 61–90 has a
// zero there, which is what the column means.
const mapClientBuckets = (value: any): AgingClientRow["buckets"] =>
  BUCKET_KEYS.reduce((into, key) => {
    const bucket = value?.[key] ?? {};
    into[key] = { outstandingMinor: num(bucket.outstanding_minor), invoices: num(bucket.invoices) };
    return into;
  }, {} as AgingClientRow["buckets"]);

const mapAgingBlock = (row: Row): AgingBlock => ({
  currency: row.currency ?? "INR",
  asOf: text(row.as_of),
  buckets: list(row.buckets).map(
    (bucket): AgingBucket => ({
      key: bucket.key as AgingBucketKey,
      label: String(bucket.label ?? ""),
      outstandingMinor: num(bucket.outstanding_minor),
      invoices: num(bucket.invoices),
    }),
  ),
  clients: list(row.clients).map(
    (client): AgingClientRow => ({
      clientId: text(client.client_id),
      clientPublicId: text(client.client_public_id),
      clientName: text(client.client_name),
      buckets: mapClientBuckets(client.buckets),
      outstandingMinor: num(client.outstanding_minor),
      invoices: num(client.invoices),
    }),
  ),
  oldestDaysOverdue: maybeNum(row.oldest_days_overdue),
  totals: { outstandingMinor: num(row.totals?.outstanding_minor), invoices: num(row.totals?.invoices) },
});

// ─── Collection rate ─────────────────────────────────────────────────────────

const mapCollectionRateBlock = (row: Row): CollectionRateBlock => ({
  currency: row.currency ?? "INR",
  range: range(row.range),
  billedMinor: num(row.billed_minor),
  creditedMinor: num(row.credited_minor),
  collectableMinor: num(row.collectable_minor),
  collectedMinor: num(row.collected_minor),
  outstandingMinor: num(row.outstanding_minor),
  collectionRateBp: maybeNum(row.collection_rate_bp),
  invoices: num(row.invoices),
  paidInFull: num(row.paid_in_full),
});

// ─── Revenue by client ───────────────────────────────────────────────────────

const mapRevenueByClientBlock = (row: Row): RevenueByClientBlock => ({
  currency: row.currency ?? "INR",
  clients: list(row.clients).map((client) => ({
    clientId: text(client.client_id),
    clientPublicId: text(client.client_public_id),
    clientName: text(client.client_name),
    clientEmail: text(client.client_email),
    billedMinor: num(client.billed_minor),
    creditedMinor: num(client.credited_minor),
    netBilledMinor: num(client.net_billed_minor),
    collectedMinor: num(client.collected_minor),
    outstandingMinor: num(client.outstanding_minor),
    taxMinor: num(client.tax_minor),
    invoices: num(client.invoices),
    shareBp: maybeNum(client.share_bp),
  })),
  totals: {
    billedMinor: num(row.totals?.billed_minor),
    creditedMinor: num(row.totals?.credited_minor),
    collectedMinor: num(row.totals?.collected_minor),
    outstandingMinor: num(row.totals?.outstanding_minor),
    invoices: num(row.totals?.invoices),
  },
});

// ─── Revenue by product ──────────────────────────────────────────────────────

const mapRevenueByProductBlock = (row: Row): RevenueByProductBlock => ({
  currency: row.currency ?? "INR",
  products: list(row.products).map((product) => ({
    productId: text(product.product_id),
    productPublicId: text(product.product_public_id),
    name: text(product.name),
    sku: text(product.sku),
    hsnSacCode: text(product.hsn_sac_code),
    isCatalogueItem: product.is_catalogue_item === true,
    quantity: num(product.quantity),
    revenueMinor: num(product.revenue_minor),
    discountMinor: num(product.discount_minor),
    taxMinor: num(product.tax_minor),
    invoices: num(product.invoices),
    lines: num(product.lines),
    shareBp: maybeNum(product.share_bp),
  })),
  totals: {
    revenueMinor: num(row.totals?.revenue_minor),
    discountMinor: num(row.totals?.discount_minor),
    taxMinor: num(row.totals?.tax_minor),
    lines: num(row.totals?.lines),
  },
});

// ─── Tax summary ─────────────────────────────────────────────────────────────

const mapTaxRate = (row: Row): TaxRateRow => ({
  rateBp: num(row.rate_bp),
  ratePercent: num(row.rate_percent),
  taxableMinor: num(row.taxable_minor),
  cgstMinor: num(row.cgst_minor),
  sgstMinor: num(row.sgst_minor),
  igstMinor: num(row.igst_minor),
  taxMinor: num(row.tax_minor),
  invoices: num(row.invoices),
});

const mapTaxGroup = (row: Row): TaxGroupRow => ({
  supplyType: row.supply_type === "b2b" ? "b2b" : "b2c",
  gstin: text(row.gstin),
  clientName: text(row.client_name),
  placeOfSupplyStateCode: text(row.place_of_supply_state_code),
  placeOfSupplyState: text(row.place_of_supply_state),
  rates: list(row.rates).map(mapTaxRate),
  taxableMinor: num(row.taxable_minor),
  taxMinor: num(row.tax_minor),
  invoiceTotalMinor: num(row.invoice_total_minor),
  documents: num(row.documents),
});

const mapTaxState = (row: Row): TaxStateRow => ({
  stateCode: text(row.state_code),
  state: text(row.state),
  taxableMinor: num(row.taxable_minor),
  cgstMinor: num(row.cgst_minor),
  sgstMinor: num(row.sgst_minor),
  igstMinor: num(row.igst_minor),
  taxMinor: num(row.tax_minor),
  invoices: num(row.invoices),
});

const mapTaxSummaryBlock = (row: Row): TaxSummaryBlock => ({
  currency: row.currency ?? "INR",
  range: range(row.range),
  b2b: list(row.b2b).map(mapTaxGroup),
  b2c: list(row.b2c).map(mapTaxGroup),
  byRate: list(row.by_rate).map(mapTaxRate),
  byState: list(row.by_state).map(mapTaxState),
  excluded: {
    noTaxInvoices: num(row.excluded?.no_tax_invoices),
    noTaxMinor: num(row.excluded?.no_tax_minor),
    exportInvoices: num(row.excluded?.export_invoices),
    exportMinor: num(row.excluded?.export_minor),
  },
  totals: {
    taxableMinor: num(row.totals?.taxable_minor),
    taxMinor: num(row.totals?.tax_minor),
    invoiceTotalMinor: num(row.totals?.invoice_total_minor),
    cgstMinor: num(row.totals?.cgst_minor),
    sgstMinor: num(row.totals?.sgst_minor),
    igstMinor: num(row.totals?.igst_minor),
  },
});

// ─── Payments received ───────────────────────────────────────────────────────

const mapPaymentsReceivedBlock = (row: Row): PaymentsReceivedBlock => ({
  currency: row.currency ?? "INR",
  range: range(row.range),
  granularity: (text(row.granularity) as BillingReportGranularity | null) ?? null,
  points: list(row.points).map((point) => ({
    period: String(point.period ?? ""),
    receivedMinor: num(point.received_minor),
    payments: num(point.payments),
  })),
  byMethod: list(row.by_method).map((method) => ({
    method: String(method.method ?? "other"),
    receivedMinor: num(method.received_minor),
    payments: num(method.payments),
  })),
  byClient: list(row.by_client).map((client) => ({
    clientId: text(client.client_id),
    clientName: text(client.client_name),
    receivedMinor: num(client.received_minor),
    payments: num(client.payments),
  })),
  totals: {
    receivedMinor: num(row.totals?.received_minor),
    payments: num(row.totals?.payments),
    reversedMinor: num(row.totals?.reversed_minor),
    reversedCount: num(row.totals?.reversed_count),
  },
});

// ─── The whole answer ────────────────────────────────────────────────────────

// One mapper per report, picked by the report's own type. Typed as a lookup rather than
// a switch so adding a report to `BillingReportType` without a mapper is a compile
// error here instead of an undefined at runtime.
const BLOCK_MAPPERS: { [K in BillingReportType]: (row: Row) => any } = {
  revenue_over_time: mapRevenueOverTimeBlock,
  aging: mapAgingBlock,
  collection_rate: mapCollectionRateBlock,
  revenue_by_client: mapRevenueByClientBlock,
  revenue_by_product: mapRevenueByProductBlock,
  tax_summary: mapTaxSummaryBlock,
  payments_received: mapPaymentsReceivedBlock,
};

export const mapBillingReportsFromApi = (body: Row): BillingReportsResponse => {
  const reports: BillingReportsResponse["reports"] = {};

  // Only the reports the server actually sent are mapped: a caller may ask for a subset,
  // and inventing empty blocks for the rest would make a screen draw a table of nothing
  // where it should draw nothing at all.
  // Written through a helper because TypeScript will not let one assignment satisfy
  // every per-type block shape at once. Each block was already built by that type’s own
  // mapper above, so the widening here loses nothing the caller can see.
  const put = <K extends BillingReportType>(type: K, raw: Row) => {
    (reports as Record<BillingReportType, BillingReport>)[type] = {
      type,
      title: String(raw.title ?? ""),
      note: String(raw.note ?? ""),
      data: list(raw.data).map(BLOCK_MAPPERS[type]),
    } as BillingReport;
  };

  BILLING_REPORT_TYPES.forEach((type) => {
    const report = body.reports?.[type];
    if (!report) return;
    put(type, report as Row);
  });

  return {
    range: {
      from: String(body.range?.from ?? ""),
      to: String(body.range?.to ?? ""),
      days: num(body.range?.days),
    },
    granularity: (body.granularity ?? "month") as BillingReportGranularity,
    asOf: String(body.as_of ?? ""),
    generatedAt: String(body.generated_at ?? ""),
    organizationCurrency: body.organization_currency ?? "INR",
    timeZone: String(body.time_zone ?? ""),
    reports,
    notes: Array.isArray(body.notes) ? (body.notes as string[]) : [],
  };
};
