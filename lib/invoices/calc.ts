// SRS 7.3, BI-C5 and BI-C6: what an invoice comes to, worked out in the panel so
// the totals move **while somebody is typing**, before anything is saved.
//
// This is the panel's copy of `crm_backend/src/services/invoices/calc.js`, for
// the same reason `lib/clients/credit-limit.ts` copies the server's credit rule:
// a total that only appeared after a save would be no use on a form. Every rule
// below is the server's, deliberately repeated rather than reinterpreted:
//
//   subtotal   = sum of the line totals (quantity x rate, less each line's discount)
//   tax        = from the LINE totals, grouped per rate slab, split by the GST mode
//   pre-round  = subtotal - invoice discount + shipping + tax
//   round off  = what it takes to reach the nearest whole currency unit
//   total      = pre-round + round off
//
// Two things to know about these figures:
//   - The invoice-level discount and the shipping charge sit OUTSIDE the taxable
//     amount: tax is charged on the line totals alone. That is the server's rule,
//     so the two agree; it is flagged in the spec as a question for an accountant.
//   - **The server is the authority.** What is saved is whatever the API worked
//     out, and the screen shows that afterwards. If this file and the server ever
//     disagree, the server wins and this is the bug — it decides nothing, it only
//     shows someone what the invoice will come to.
//
// Rounding is half up on whole minor units, matching the server's. JavaScript's
// `Math.round` is half up for positives, which is all these amounts are.

import { GST_STATES } from "@/lib/gst";
import type { InvoiceTaxLine, InvoiceTaxMode } from "./types";

const BASIS_POINTS = 10000;
const QUANTITY_SCALE = 1000;
export const MINOR_UNITS_PER_MAJOR = 100;

// a x b / d on whole minor units, rounded half up, for amounts of 0 or more —
// which is all an invoice line ever holds.
const shareOf = (amountMinor: number, numerator: number, denominator: number): number =>
  Math.round((Math.round(amountMinor) * numerator) / denominator);

// ─── Which GST applies (BI-C6) ───────────────────────────────────────────────

const STATE_CODE_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(GST_STATES).map(([code, name]) => [name.toLowerCase(), code]),
);

// A tenant types "Gujarat" into an address, not "24", so a name has to be
// matched back to its code — the code is what decides CGST + SGST against IGST.
export const stateCodeOf = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (/^\d{1,2}$/.test(text)) {
    const padded = text.padStart(2, "0");
    return GST_STATES[padded] ? padded : null;
  }
  return STATE_CODE_BY_NAME[text.toLowerCase()] ?? null;
};

// A GSTIN's first two characters are the state it is registered in — the most
// reliable place of supply there is, because it is on the client's own tax
// registration rather than typed into an address field.
export const stateCodeFromGstin = (gstin: string | null | undefined): string | null => {
  if (!gstin) return null;
  const prefix = String(gstin).trim().slice(0, 2);
  return /^\d{2}$/.test(prefix) && GST_STATES[prefix] ? prefix : null;
};

export interface TaxSeller {
  country: string | null;
  stateCode: string | null;
}

export interface TaxClient {
  gstin?: string | null;
  taxExempt?: boolean;
  billingAddress?: { state?: string | null; country?: string | null } | null;
}

export interface ResolvedTax {
  mode: InvoiceTaxMode;
  sellerStateCode: string | null;
  placeOfSupplyCountry: string | null;
  placeOfSupplyStateCode: string | null;
  placeOfSupplySource: "client_gstin" | "billing_address" | null;
  // Blocking warnings stop the invoice being sent, so the form says what to fix
  // rather than letting somebody find out when the send is refused.
  warnings: Array<{ code: string; blocking: boolean; message: string; field: string | null }>;
  notes: string[];
}

// The whole of BI-C6:
//   - the organization is not registered in India   -> no GST at all
//   - the client is marked tax exempt               -> no tax
//   - the client is outside India                   -> zero rated, export
//   - the client is in India, in the seller's state -> CGST + SGST
//   - the client is in India, in another state      -> IGST
//
// When either state is unknown, nothing is guessed: no tax, and a blocking
// warning says what is missing. Guessing either way would put the wrong tax on a
// tax invoice.
export const resolveTax = (seller: TaxSeller | null | undefined, client: TaxClient | null | undefined): ResolvedTax => {
  const sellerCountry = seller?.country ? String(seller.country).trim().toUpperCase() : null;
  const sellerState = stateCodeOf(seller?.stateCode);
  const address = client?.billingAddress ?? {};
  const supplyCountry = address?.country ? String(address.country).trim().toUpperCase() : sellerCountry;
  const fromGstin = stateCodeFromGstin(client?.gstin);
  const fromAddress = stateCodeOf(address?.state);
  const supplyState = fromGstin ?? fromAddress;

  const base: Omit<ResolvedTax, "mode"> = {
    sellerStateCode: sellerState,
    placeOfSupplyCountry: supplyCountry ?? null,
    placeOfSupplyStateCode: supplyState,
    placeOfSupplySource: fromGstin ? "client_gstin" : fromAddress ? "billing_address" : null,
    warnings: [],
    notes: [],
  };

  if (sellerCountry && sellerCountry !== "IN") {
    return { ...base, mode: "none", notes: ["No GST is applied: your organization isn't registered in India."] };
  }

  if (client?.taxExempt === true) {
    return { ...base, mode: "none", notes: ["No tax is applied: this client is marked tax exempt."] };
  }

  if (supplyCountry && supplyCountry !== "IN") {
    return {
      ...base,
      mode: "export",
      notes: ["Export or out of scope: the client is outside India, so no GST is charged."],
    };
  }

  if (!sellerCountry) {
    return {
      ...base,
      mode: "none",
      warnings: [{
        code: "SELLER_COUNTRY_MISSING",
        blocking: true,
        message: "Set your organization's country in Invoice settings before this invoice can carry tax.",
        field: "billing_settings.country",
      }],
    };
  }

  if (!sellerState) {
    return {
      ...base,
      mode: "none",
      warnings: [{
        code: "SELLER_STATE_MISSING",
        blocking: true,
        message: "Set your organization's GST state in Invoice settings: it decides CGST + SGST against IGST.",
        field: "billing_settings.state_code",
      }],
    };
  }

  if (!supplyState) {
    return {
      ...base,
      mode: "none",
      warnings: [{
        code: "PLACE_OF_SUPPLY_UNKNOWN",
        blocking: true,
        message: "Add this client's state (or their GSTIN) so the right GST can be applied.",
        field: "client.billing_address.state",
      }],
    };
  }

  return { ...base, mode: supplyState === sellerState ? "cgst_sgst" : "igst" };
};

// ─── Tax lines ───────────────────────────────────────────────────────────────

export interface PricedLine {
  taxRateBp: number | null;
  lineTotalMinor: number;
}

// A GST invoice shows its tax per rate slab, not per line: an invoice with 18%
// and 5% items shows CGST 9% / SGST 9% on one taxable amount and CGST 2.5% /
// SGST 2.5% on another. So lines are grouped by their rate and the tax is
// rounded once per group — which is also why no per-line tax amount exists: a
// per-line figure would not add up to the filed one.
const taxableByRate = (lines: PricedLine[]): Array<[number, number]> => {
  const groups = new Map<number, number>();
  lines.forEach((line) => {
    const rateBp = Number(line.taxRateBp) || 0;
    if (rateBp <= 0) return;
    const taxable = Number(line.lineTotalMinor) || 0;
    if (taxable <= 0) return;
    groups.set(rateBp, (groups.get(rateBp) ?? 0) + taxable);
  });
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
};

// CGST and SGST each take half the rate. An odd number of basis points gives the
// extra one to SGST, and each half is rounded on its own — the server's rule.
const splitForMode = (mode: InvoiceTaxMode, rateBp: number, taxableMinor: number): InvoiceTaxLine[] => {
  if (mode === "igst") {
    return [{
      tax: "IGST",
      rateBp,
      ratePercent: rateBp / 100,
      taxableMinor,
      amountMinor: shareOf(taxableMinor, rateBp, BASIS_POINTS),
    }];
  }
  const central = Math.floor(rateBp / 2);
  const state = rateBp - central;
  return [
    { tax: "CGST", rateBp: central, ratePercent: central / 100, taxableMinor, amountMinor: shareOf(taxableMinor, central, BASIS_POINTS) },
    { tax: "SGST", rateBp: state, ratePercent: state / 100, taxableMinor, amountMinor: shareOf(taxableMinor, state, BASIS_POINTS) },
  ];
};

export const taxLinesFor = (mode: InvoiceTaxMode, lines: PricedLine[]): InvoiceTaxLine[] => {
  if (mode !== "cgst_sgst" && mode !== "igst") return [];
  return taxableByRate(lines).flatMap(([rateBp, taxable]) => splitForMode(mode, rateBp, taxable));
};

// ─── One line (BI-C4) ────────────────────────────────────────────────────────

// quantity x rate, less this line's own discount, rounded once — so a fractional
// quantity can never leave a fraction of a paisa behind.
export const lineTotalMinor = ({
  quantity = 1,
  rateMinor = 0,
  discountMinor = 0,
}: { quantity?: number; rateMinor?: number; discountMinor?: number }): number => {
  const gross = shareOf(rateMinor, Math.round(quantity * QUANTITY_SCALE), QUANTITY_SCALE);
  return gross - (Number(discountMinor) || 0);
};

// ─── The whole invoice (BI-C5) ───────────────────────────────────────────────

export interface TotalsInput {
  lines: Array<{ quantity?: number; rateMinor?: number; discountMinor?: number; taxRateBp: number | null }>;
  discountMinor?: number;
  shippingMinor?: number;
  taxMode?: InvoiceTaxMode;
  roundOffApplied?: boolean;
}

export interface Totals {
  lineTotals: number[];
  subtotalMinor: number;
  discountMinor: number;
  shippingMinor: number;
  taxMode: InvoiceTaxMode;
  taxLines: InvoiceTaxLine[];
  taxTotalMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  roundOffApplied: boolean;
  roundOffMinor: number;
  totalMinor: number;
}

export const computeTotals = ({
  lines = [],
  discountMinor = 0,
  shippingMinor = 0,
  taxMode = "none",
  roundOffApplied = false,
}: TotalsInput): Totals => {
  const lineTotals = lines.map((line) =>
    lineTotalMinor({ quantity: line.quantity ?? 1, rateMinor: line.rateMinor ?? 0, discountMinor: line.discountMinor ?? 0 }),
  );

  const priced: PricedLine[] = lines.map((line, index) => ({
    taxRateBp: line.taxRateBp,
    lineTotalMinor: lineTotals[index],
  }));

  const subtotal = lineTotals.reduce((sum, total) => sum + total, 0);
  const discount = Number(discountMinor) || 0;
  const shipping = Number(shippingMinor) || 0;

  const taxLines = taxLinesFor(taxMode, priced);
  const taxTotal = taxLines.reduce((sum, line) => sum + line.amountMinor, 0);
  const perTax = (name: string) =>
    taxLines.filter((line) => line.tax === name).reduce((sum, line) => sum + line.amountMinor, 0);

  const preRound = subtotal - discount + shipping + taxTotal;
  const rounded = Math.round(preRound / MINOR_UNITS_PER_MAJOR) * MINOR_UNITS_PER_MAJOR;
  const roundOff = roundOffApplied ? rounded - preRound : 0;

  return {
    lineTotals,
    subtotalMinor: subtotal,
    discountMinor: discount,
    shippingMinor: shipping,
    taxMode,
    taxLines,
    taxTotalMinor: taxTotal,
    cgstMinor: perTax("CGST"),
    sgstMinor: perTax("SGST"),
    igstMinor: perTax("IGST"),
    roundOffApplied,
    roundOffMinor: roundOff,
    totalMinor: preRound + roundOff,
  };
};

// ─── Dates (BI-C3) ───────────────────────────────────────────────────────────

const DAY_MS = 86400000;

export const todayIso = (): string => {
  const now = new Date();
  // The browser's own day, which is the person's day. The server dates an
  // invoice in the organization's time zone and may disagree by a few hours; it
  // sends back what it decided, and the form shows that.
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export const addDays = (iso: string, days: number): string => {
  const base = Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(base)) return iso;
  return new Date(base + (Number(days) || 0) * DAY_MS).toISOString().slice(0, 10);
};

// BI-C3: the due date is the issue date plus the client's payment terms, then
// the SRS's 30 days when a client has none.
export const dueDateFor = (issueDate: string, termDays: number | null | undefined, fallbackDays = 30): string =>
  addDays(issueDate, termDays === null || termDays === undefined ? fallbackDays : termDays);
