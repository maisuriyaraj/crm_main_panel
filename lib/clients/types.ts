// The clients this organization invoices (SRS 7.7). `lib/clients/mappers.ts`
// converts the API's snake_case wire format into these camelCase shapes.
//
// These are the organization's own customers — not its CRM contacts, and not
// the OrbitOps invoices it receives itself (that is `lib/store/slices/billingSlice`).
//
// A client's invoices, outstanding balance and totals are real since the invoice
// feature shipped. Its `payments` list is still empty — payments listed across a
// client's invoices are a later feature — which `paymentsAvailable` says out
// loud, because an empty list would otherwise read as "never paid".

export type ClientStatus = "active" | "inactive";

export type ClientPaymentTerms = "net_30" | "net_60" | "net_90" | "due_on_receipt";

// SRS 7.7's Net 30/60/90, plus paying on receipt.
export const PAYMENT_TERMS: Array<{ value: ClientPaymentTerms; label: string }> = [
  { value: "net_30", label: "Net 30 — due 30 days after the invoice" },
  { value: "net_60", label: "Net 60 — due 60 days after the invoice" },
  { value: "net_90", label: "Net 90 — due 90 days after the invoice" },
  { value: "due_on_receipt", label: "Due on receipt — payable straight away" },
];

export const PAYMENT_TERMS_SHORT: Record<ClientPaymentTerms, string> = {
  net_30: "Net 30",
  net_60: "Net 60",
  net_90: "Net 90",
  due_on_receipt: "On receipt",
};

// How many days each term is, for the invoice form's due date (BI-C3). The same
// numbers the API holds, kept beside the terms themselves so a term and its days
// cannot drift apart. The API also sends `paymentTermsDays` on a client, which is
// what the form uses when it has a client loaded; this is for the case where only
// the term name is to hand.
export const PAYMENT_TERM_DAYS: Record<ClientPaymentTerms, number> = {
  net_30: 30,
  net_60: 60,
  net_90: 90,
  due_on_receipt: 0,
};

export interface ClientAddress {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
}

// The lead this client was converted from (BI-CL2). `path` is the route back to
// it, which the API builds so neither panel has to know the other's URLs.
export interface ClientSourceLead {
  id: string;
  publicId: string | null;
  name: string | null;
  deleted: boolean | null;
  path: string | null;
}

export interface BillingClient {
  id: string;
  companyName: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  billingAddress: ClientAddress | null;
  shippingAddress: ClientAddress | null;
  // Derived by the API from an empty shipping address, not a stored flag.
  shippingSameAsBilling: boolean;
  paymentTerms: ClientPaymentTerms;
  paymentTermsDays: number | null;
  // Whole minor units (paise for INR). null means no credit limit at all, which
  // is a different thing from a limit of 0 ("no credit, pays up front").
  creditLimitMinor: number | null;
  creditLimitCurrency: string;
  taxExempt: boolean;
  notes: string | null;
  status: ClientStatus;
  sourceLead: ClientSourceLead | null;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string | null;
  updatedAt: string | null;
}

// What the detail read adds on top of the client itself. Every money figure is
// null today, because no invoice exists to add up.
export interface ClientCredit {
  // The currency these figures are in. What a client owes in one currency is not part
  // of what it owes in another, so a limit is judged inside a single currency and
  // never against a sum across them.
  currency: string;
  hasLimit: boolean;
  limitMinor: number | null;
  outstandingMinor: number | null;
  availableMinor: number | null;
  exceeds: boolean | null;
  // True when this client has invoices in currencies these figures leave out. The
  // screen must say which, rather than showing one currency's balance as the whole
  // relationship.
  isPartialView: boolean;
  excludedCurrencies: string[];
}

export interface ClientTotals {
  currency: string;
  invoicedMinor: number | null;
  paidMinor: number | null;
  // What credit notes have given back. Not part of `paidMinor` — a credit is not
  // money received — but `outstandingMinor` is already net of it, because that is
  // what is still owed.
  creditedMinor: number | null;
  outstandingMinor: number | null;
  overdueMinor: number | null;
  invoiceCount: number;
  paymentCount: number;
}

// One of this client's invoices, as the client detail lists them. The list is
// capped by the API — a client page shows recent invoices, not a ledger — so the
// totals beside it are not a sum of these rows.
export interface ClientInvoiceSummary {
  id: string;
  number: string | null;
  status: string;
  totalMinor: number;
  currency: string;
  issueDate: string | null;
  dueDate: string | null;
  amountPaidMinor: number;
  balanceMinor: number;
}

export interface BillingClientDetail extends BillingClient {
  // Real since the invoice feature shipped.
  invoices: ClientInvoiceSummary[];
  // Still empty: listing a client's payments across its invoices is a later
  // feature, which `paymentsAvailable` says rather than leaving an empty list to
  // be read as "never paid".
  payments: unknown[];
  outstandingBalance: number | null;
  totals: ClientTotals;
  credit: ClientCredit;
  // Every currency this client has actually been invoiced in. One entry means the
  // figures above tell the whole story; more than one means they do not.
  currencies: string[];
  invoicesAvailable: boolean;
  paymentsAvailable: boolean;
  // The API's own plain-words explanation, shown rather than reworded here so a
  // change to the wording ships from the API alone.
  messages: string[];
}

// What the form sends. Text left out of a save is cleared, because the API
// replaces the section as a whole.
export interface BillingClientInput {
  company_name?: string;
  contact_person?: string | null;
  email?: string | null;
  phone?: string | null;
  gstin?: string | null;
  billing_address?: Partial<Record<"line1" | "line2" | "city" | "state" | "postal_code" | "country", string | null>> | null;
  shipping_address?: Partial<Record<"line1" | "line2" | "city" | "state" | "postal_code" | "country", string | null>> | null;
  payment_terms?: ClientPaymentTerms;
  credit_limit_minor?: number | null;
  tax_exempt?: boolean;
  notes?: string | null;
}

// ─── Error codes, in plain words ─────────────────────────────────────────────

// The codes the clients and conversion routes answer with. Each one is turned
// into something a person can act on; anything else falls back to the API's own
// message, which is already written for a reader.
export const CLIENT_ERROR = {
  alreadyExists: "CLIENT_ALREADY_EXISTS",
  notFound: "CLIENT_NOT_FOUND",
  leadNotFound: "LEAD_NOT_FOUND",
  leadAlreadyConverted: "LEAD_ALREADY_CONVERTED",
  nameRequired: "CLIENT_NAME_REQUIRED",
  validationFailed: "VALIDATION_FAILED",
} as const;

export const clientErrorCodeOf = (error: any): string | undefined => error?.response?.data?.code;

// The client an error points at: the one that already exists, or the one a lead
// was already converted into. Both arrive under `data.client`.
export interface ClientErrorTarget {
  id: string;
  companyName: string;
  email: string | null;
  phone: string | null;
}

export const clientErrorTargetOf = (error: any): ClientErrorTarget | null => {
  const raw = error?.response?.data?.data?.client;
  if (!raw?.id) return null;
  return {
    id: String(raw.id),
    companyName: raw.company_name ?? "that client",
    email: raw.email ?? null,
    phone: raw.phone ?? null,
  };
};

// Which field the duplicate matched on, so the warning can name it.
export const clientErrorMatchedOn = (error: any): string[] => {
  const raw = error?.response?.data?.data?.matched_on;
  return Array.isArray(raw) ? raw.map(String) : [];
};

export const clientErrorMessage = (error: any, fallback: string): string => {
  const data = error?.response?.data;
  switch (data?.code) {
    case CLIENT_ERROR.alreadyExists: {
      const matched = clientErrorMatchedOn(error);
      const field = matched.includes("email") ? "email address" : matched.includes("phone") ? "phone number" : "email or phone";
      const target = clientErrorTargetOf(error);
      return target
        ? `${target.companyName} already uses this ${field}. Open that client instead of adding a second record for them.`
        : `Another client already uses this ${field}.`;
    }
    case CLIENT_ERROR.leadAlreadyConverted: {
      const target = clientErrorTargetOf(error);
      return target
        ? `This lead is already a client: ${target.companyName}.`
        : "This lead has already been turned into a client.";
    }
    case CLIENT_ERROR.nameRequired:
      return "This lead has no company or contact name, so there is nothing to call the client. Add a name to the lead first, or create the client by hand.";
    case CLIENT_ERROR.notFound:
      return "That client no longer exists. It may have been removed while this page was open.";
    case CLIENT_ERROR.leadNotFound:
      return "That lead no longer exists, or it is not one your role lets you open.";
    default:
      return data?.message ?? fallback;
  }
};

// ─── Money ───────────────────────────────────────────────────────────────────

// Minor units in, a readable amount out. Indian grouping for INR (SRS NFR-U4),
// the locale's own grouping otherwise.
export const formatMinor = (minor: number | null | undefined, currency: string): string => {
  if (minor === null || minor === undefined) return "—";
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
};

// The short form for a summary card, where the figure has to be read at a glance and
// the exact paise do not matter: ₹52.30 L, ₹1.20 Cr. Indian money is grouped in lakh
// and crore, so a number shortened as "₹5.2M" is not how anybody here reads it.
//
// Rupees only. Every other currency keeps its own international shortening (K, M, B)
// through Intl's own compact notation, because lakh and crore are not units those
// currencies are counted in.
//
// Use this on cards and the full `formatMinor` in tables: a table is read to find an
// exact amount, and a rounded one there would be wrong rather than merely brief.
const INR_SHORT_STEPS = [
  { at: 10000000, suffix: "Cr" },
  { at: 100000, suffix: "L" },
  { at: 1000, suffix: "K" },
] as const;

export const formatMinorShort = (minor: number | null | undefined, currency: string): string => {
  if (minor === null || minor === undefined) return "—";
  const major = minor / 100;

  if (currency !== "INR") {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(major);
  }

  const size = Math.abs(major);
  const step = INR_SHORT_STEPS.find((candidate) => size >= candidate.at);
  // Under a thousand there is nothing to shorten, so it is shown in full and still
  // reads correctly beside the shortened cards next to it.
  if (!step) return formatMinor(minor, currency);

  const scaled = major / step.at;
  const text = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(scaled);
  return `₹${text} ${step.suffix}`;
};

// What a credit limit says in words. The three cases read very differently and
// must not be flattened into one.
export const creditLimitLabel = (minor: number | null, currency: string): string => {
  if (minor === null) return "No limit set";
  if (minor === 0) return "No credit — pays up front";
  return formatMinor(minor, currency);
};

export const addressLines = (address: ClientAddress | null): string[] => {
  if (!address) return [];
  return [
    address.line1,
    address.line2,
    [address.city, address.state].filter(Boolean).join(", ") || null,
    [address.postalCode, address.country].filter(Boolean).join(" ") || null,
  ].filter((line): line is string => !!line && line.trim() !== "");
};
