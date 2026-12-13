"use client";

import { formatMinor, formatRange } from "@/lib/billing-reports/format";
import type { TaxGroupRow, TaxSummaryBlock } from "@/lib/billing-reports/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ReportStat, ReportTable, type ReportColumn } from "./report-shell";

// BI-R1's tax summary, "GSTR-1-ready".
//
// **What that means, and what it does not.** These are the figures a GSTR-1 is filled in
// from, grouped the way the return groups them: B2B by buyer GSTIN, B2C by place of
// supply, each split by rate, with the taxable value and the CGST, SGST and IGST on it.
// Nothing is filed — there is no GST portal connection in this product — and the screen
// says so, because implying one would be worse than not having it.
//
// Every figure comes from what each invoice STORED when it was issued, never from the
// current tax rates or the client's current address: a return must say what was actually
// charged, and both of those may have changed since.
//
// Credit notes are subtracted, so what is shown is net of the tax reversed. The reversal
// is visible in its own right rather than only in its effect.

// One flat row per rate within a group, which is how it is read into a return.
interface FlatRow {
  key: string;
  section: "B2B" | "B2C";
  gstin: string | null;
  party: string | null;
  state: string | null;
  stateCode: string | null;
  ratePercent: number;
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  taxMinor: number;
  invoices: number;
}

const flatten = (groups: TaxGroupRow[], section: "B2B" | "B2C"): FlatRow[] =>
  groups.flatMap((group, groupIndex) =>
    group.rates.map((rate, rateIndex) => ({
      key: `${section}-${groupIndex}-${rateIndex}`,
      section,
      gstin: group.gstin,
      party: group.clientName,
      state: group.placeOfSupplyState,
      stateCode: group.placeOfSupplyStateCode,
      ratePercent: rate.ratePercent,
      taxableMinor: rate.taxableMinor,
      cgstMinor: rate.cgstMinor,
      sgstMinor: rate.sgstMinor,
      igstMinor: rate.igstMinor,
      taxMinor: rate.taxMinor,
      invoices: rate.invoices,
    })),
  );

export function TaxSummaryReport({ block }: { block: TaxSummaryBlock }) {
  const rows = [...flatten(block.b2b, "B2B"), ...flatten(block.b2c, "B2C")];

  const columns: ReportColumn<FlatRow>[] = [
    { key: "section", header: "Section", cell: (row) => row.section, className: "font-medium" },
    {
      key: "party",
      header: "Buyer / place of supply",
      cell: (row) => (
        <div className="min-w-44">
          {/* A B2B row is identified by its buyer's GSTIN, which is what the return keys
              on; a B2C row has no buyer to name, only a state. */}
          <p>{row.section === "B2B" ? (row.party ?? "(unnamed)") : (row.state ?? "(not recorded)")}</p>
          {row.gstin && <p className="text-xs text-muted-foreground">{row.gstin}</p>}
          {row.section === "B2B" && row.state && <p className="text-xs text-muted-foreground">{row.state}</p>}
        </div>
      ),
    },
    { key: "rate", header: "Rate", align: "right", cell: (row) => `${row.ratePercent.toFixed(2)}%` },
    {
      key: "taxable",
      header: "Taxable value",
      align: "right",
      cell: (row) => formatMinor(row.taxableMinor, block.currency),
    },
    {
      key: "cgst",
      header: "CGST",
      align: "right",
      cell: (row) => (row.cgstMinor ? formatMinor(row.cgstMinor, block.currency) : "—"),
    },
    {
      key: "sgst",
      header: "SGST",
      align: "right",
      cell: (row) => (row.sgstMinor ? formatMinor(row.sgstMinor, block.currency) : "—"),
    },
    {
      key: "igst",
      header: "IGST",
      align: "right",
      cell: (row) => (row.igstMinor ? formatMinor(row.igstMinor, block.currency) : "—"),
    },
    { key: "tax", header: "Total tax", align: "right", cell: (row) => formatMinor(row.taxMinor, block.currency) },
    { key: "invoices", header: "Invoices", align: "right", cell: (row) => row.invoices },
  ];

  const stateColumns: ReportColumn<(typeof block.byState)[number]>[] = [
    { key: "state", header: "Place of supply", cell: (row) => row.state ?? "(not recorded)", className: "font-medium" },
    { key: "code", header: "Code", cell: (row) => row.stateCode ?? "—" },
    {
      key: "taxable",
      header: "Taxable value",
      align: "right",
      cell: (row) => formatMinor(row.taxableMinor, block.currency),
    },
    { key: "tax", header: "Total tax", align: "right", cell: (row) => formatMinor(row.taxMinor, block.currency) },
    { key: "invoices", header: "Invoices", align: "right", cell: (row) => row.invoices },
  ];

  const excluded = block.excluded;
  const anyExcluded = excluded.noTaxInvoices > 0 || excluded.exportInvoices > 0;

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Invoices issued {formatRange(block.range.from, block.range.to)}, net of credit notes.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ReportStat label="Taxable value" value={formatMinor(block.totals.taxableMinor, block.currency)} />
        <ReportStat label="CGST + SGST" value={formatMinor(block.totals.cgstMinor + block.totals.sgstMinor, block.currency)} />
        <ReportStat label="IGST" value={formatMinor(block.totals.igstMinor, block.currency)} />
        <ReportStat
          label="Total tax"
          value={formatMinor(block.totals.taxMinor, block.currency)}
          hint={`Invoice value ${formatMinor(block.totals.invoiceTotalMinor, block.currency)}`}
        />
      </div>

      <Alert>
        <AlertDescription className="text-xs">
          These are the figures a GSTR-1 is filled in from, taken from what each invoice recorded when it was issued.
          Nothing is filed with the GST portal — your accountant takes these numbers into the return.
        </AlertDescription>
      </Alert>

      <ReportTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.key}
        totals={[
          "Total",
          "",
          "",
          formatMinor(block.totals.taxableMinor, block.currency),
          formatMinor(block.totals.cgstMinor, block.currency),
          formatMinor(block.totals.sgstMinor, block.currency),
          formatMinor(block.totals.igstMinor, block.currency),
          formatMinor(block.totals.taxMinor, block.currency),
          "",
        ]}
        emptyMessage="No GST was charged on anything issued in this period."
      />

      {block.byState.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">By state</h4>
          <p className="text-xs text-muted-foreground">
            A return is read state by state, so the same figures are grouped that way too.
          </p>
          <ReportTable
            columns={stateColumns}
            rows={block.byState}
            rowKey={(row, index) => row.stateCode ?? `unknown-${index}`}
            emptyMessage="No place of supply was recorded."
          />
        </div>
      )}

      {anyExcluded && (
        // Counted and named rather than quietly left out: an accountant reconciling this
        // against the invoices list has to be able to see where the difference went.
        <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Not in the figures above</p>
          {excluded.noTaxInvoices > 0 && (
            <p className="mt-1">
              {excluded.noTaxInvoices} {excluded.noTaxInvoices === 1 ? "invoice" : "invoices"} carried no GST, worth{" "}
              {formatMinor(excluded.noTaxMinor, block.currency)}.
            </p>
          )}
          {excluded.exportInvoices > 0 && (
            <p className="mt-1">
              {excluded.exportInvoices} zero-rated export {excluded.exportInvoices === 1 ? "invoice" : "invoices"},
              worth {formatMinor(excluded.exportMinor, block.currency)}. These go in their own section of a return.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
