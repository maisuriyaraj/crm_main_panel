"use client";

import { CircleAlert, Info } from "lucide-react";

import { cn } from "@/lib/utils";
import { gstStateName } from "@/lib/gst";
import type { Totals } from "@/lib/invoices/calc";
import {
  PLACE_OF_SUPPLY_SOURCE_LABEL,
  TAX_MODE_HELP,
  TAX_MODE_LABEL,
  formatMinor,
  type InvoiceWarning,
} from "@/lib/invoices/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";

// BI-C5's figures and BI-C6's split, in the order a tax invoice adds them up:
//
//   subtotal, less any invoice discount, plus shipping, plus the tax per rate
//   slab, then the round-off, then the total.
//
// Each tax row is one tax at one rate — CGST 9% and SGST 9% on one taxable
// amount, CGST 2.5% and SGST 2.5% on another — because that is how a GST invoice
// has to print it, not as a single "tax" line.
//
// One thing worth knowing while reading these numbers: the invoice-level
// discount and the shipping charge sit **outside** the taxable amount. Tax is
// charged on the line totals alone. That matches the server, and the panel says
// so under the discount rather than leaving somebody to work it out.

export function InvoiceTotals({
  totals,
  currency,
  warnings = [],
  taxNotes = [],
  placeOfSupplyStateCode,
  placeOfSupplyCountry,
  placeOfSupplySource,
  sellerStateCode,
  className,
}: {
  totals: Totals;
  currency: string;
  warnings?: InvoiceWarning[];
  taxNotes?: string[];
  placeOfSupplyStateCode?: string | null;
  placeOfSupplyCountry?: string | null;
  placeOfSupplySource?: "client_gstin" | "billing_address" | null;
  sellerStateCode?: string | null;
  className?: string;
}) {
  const blocking = warnings.filter((warning) => warning.blocking);
  const hasDiscount = totals.discountMinor > 0;
  const hasShipping = totals.shippingMinor > 0;

  return (
    <div className={cn("space-y-3", className)}>
      {/* Which GST applies, and where that answer came from — so nobody has to
          take the tax on trust. */}
      <div className="rounded-lg border border-border p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium">{TAX_MODE_LABEL[totals.taxMode]}</p>
          {placeOfSupplyStateCode && (
            <p className="text-xs text-muted-foreground">
              Supplied to {gstStateName(placeOfSupplyStateCode) ?? placeOfSupplyStateCode}
              {placeOfSupplySource ? ` (${PLACE_OF_SUPPLY_SOURCE_LABEL[placeOfSupplySource]})` : ""}
            </p>
          )}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{TAX_MODE_HELP[totals.taxMode]}</p>
        {sellerStateCode && totals.taxMode !== "export" && (
          <p className="mt-1 text-xs text-muted-foreground">
            You are registered in {gstStateName(sellerStateCode) ?? sellerStateCode}.
          </p>
        )}
        {!placeOfSupplyStateCode && placeOfSupplyCountry && placeOfSupplyCountry !== "IN" && (
          <p className="mt-1 text-xs text-muted-foreground">The client is in {placeOfSupplyCountry}.</p>
        )}
      </div>

      {blocking.map((warning) => (
        <Alert key={warning.code} variant="warning">
          <CircleAlert className="size-4" aria-hidden />
          <AlertTitle>The tax on this invoice can&apos;t be worked out yet</AlertTitle>
          <AlertDescription>
            {warning.message} You can keep this as a draft, but it can&apos;t be sent until that&apos;s sorted.
          </AlertDescription>
        </Alert>
      ))}

      {taxNotes.map((note) => (
        <Alert key={note}>
          <Info className="size-4" aria-hidden />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      ))}

      <dl className="space-y-1.5 text-sm">
        <Row label="Subtotal" value={formatMinor(totals.subtotalMinor, currency)} />

        {hasDiscount && (
          <Row label="Discount on the invoice" value={`− ${formatMinor(totals.discountMinor, currency)}`} />
        )}
        {hasShipping && <Row label="Shipping" value={formatMinor(totals.shippingMinor, currency)} />}

        {(hasDiscount || hasShipping) && (
          <p className="pt-0.5 text-xs text-muted-foreground">
            {hasDiscount && hasShipping
              ? "Tax below is worked out on the line amounts, so this discount and the shipping don't change it."
              : hasDiscount
                ? "Tax below is worked out on the line amounts, so this discount doesn't change it. To reduce the tax too, discount the lines instead."
                : "Tax below is worked out on the line amounts, so shipping isn't taxed."}
          </p>
        )}

        {totals.taxLines.length > 0 && (
          <>
            <Separator className="my-2" />
            {totals.taxLines.map((line, index) => (
              <Row
                key={`${line.tax}-${line.rateBp}-${index}`}
                label={`${line.tax} ${line.ratePercent}%`}
                hint={`on ${formatMinor(line.taxableMinor, currency)}`}
                value={formatMinor(line.amountMinor, currency)}
              />
            ))}
            <Row label="Total tax" value={formatMinor(totals.taxTotalMinor, currency)} muted />
          </>
        )}

        {totals.taxMode === "export" && (
          <Row label="GST" hint="Export / out of scope" value={formatMinor(0, currency)} muted />
        )}

        {totals.roundOffApplied && totals.roundOffMinor !== 0 && (
          <Row
            label="Round off"
            value={`${totals.roundOffMinor > 0 ? "+ " : "− "}${formatMinor(Math.abs(totals.roundOffMinor), currency)}`}
          />
        )}

        <Separator className="my-2" />
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-base font-semibold">Total</dt>
          <dd className="text-base font-semibold tabular-nums">{formatMinor(totals.totalMinor, currency)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Row({
  label,
  value,
  hint,
  muted = false,
}: {
  label: string;
  value: string;
  hint?: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={cn("min-w-0", muted && "text-muted-foreground")}>
        {label}
        {hint && <span className="ml-1 text-xs text-muted-foreground">{hint}</span>}
      </dt>
      <dd className={cn("shrink-0 tabular-nums", muted && "text-muted-foreground")}>{value}</dd>
    </div>
  );
}
