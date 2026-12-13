"use client";

import { formatMinor, formatPercentBp } from "@/lib/billing-reports/format";
import type { RevenueByProductBlock } from "@/lib/billing-reports/types";
import { Badge } from "@/components/ui/badge";
import { ReportStat, ReportTable, type ReportColumn } from "./report-shell";

// BI-R1's revenue by product, grouped from the invoice LINES — the only place what was
// sold is recorded.
//
// Two things follow from a line being a snapshot of what was sold, and the screen says
// both rather than hiding them:
//   - A **free-text line**, or one whose product has since been removed, is still counted,
//     grouped by its own description and marked "Free text". Dropping those lines would
//     make the report fail to add up to what was billed, which is the only way a revenue
//     report can be wrong that actually matters.
//   - The name shown is the **line's own description**, not the catalogue's current name,
//     so renaming a product does not rewrite history.
//
// Figures are before tax, and the invoice-level discount, shipping and round-off are not
// spread across products: they are not attributable to one, and apportioning them would
// invent a number.
export function RevenueByProductReport({ block }: { block: RevenueByProductBlock }) {
  const columns: ReportColumn<(typeof block.products)[number]>[] = [
    {
      key: "item",
      header: "Item",
      className: "font-medium",
      cell: (row) => (
        <div className="min-w-48 space-y-1">
          <p>{row.name ?? "(no description)"}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {row.sku && <span className="text-xs text-muted-foreground">{row.sku}</span>}
            {!row.isCatalogueItem && (
              <Badge variant="outline" className="text-xs font-normal">
                Free text
              </Badge>
            )}
          </div>
        </div>
      ),
    },
    { key: "hsn", header: "HSN/SAC", cell: (row) => row.hsnSacCode ?? "—" },
    { key: "quantity", header: "Quantity", align: "right", cell: (row) => row.quantity },
    {
      key: "revenue",
      header: "Revenue (before tax)",
      align: "right",
      cell: (row) => formatMinor(row.revenueMinor, block.currency),
    },
    { key: "tax", header: "Tax", align: "right", cell: (row) => formatMinor(row.taxMinor, block.currency) },
    { key: "invoices", header: "Invoices", align: "right", cell: (row) => row.invoices },
    { key: "share", header: "Share", align: "right", cell: (row) => formatPercentBp(row.shareBp) },
  ];

  const freeText = block.products.filter((product) => !product.isCatalogueItem).length;
  const top = block.products[0];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ReportStat
          label="Revenue before tax"
          value={formatMinor(block.totals.revenueMinor, block.currency)}
          hint="The invoice subtotal — discounts and shipping are not spread across items"
        />
        <ReportStat label="Tax on these lines" value={formatMinor(block.totals.taxMinor, block.currency)} />
        <ReportStat label="Items sold" value={block.products.length} hint={`${block.totals.lines} invoice lines`} />
        <ReportStat
          label="Best seller"
          value={top ? formatPercentBp(top.shareBp) : "—"}
          hint={top ? (top.name ?? "(no description)") : undefined}
        />
      </div>

      {freeText > 0 && (
        <p className="text-xs text-muted-foreground">
          {freeText} {freeText === 1 ? "row is" : "rows are"} free-text invoice lines rather than catalogue items. They
          are counted, so this report adds up to what was billed.
        </p>
      )}

      <ReportTable
        columns={columns}
        rows={block.products}
        rowKey={(row, index) => row.productId ?? `line-${index}`}
        totals={[
          "Total",
          "",
          "",
          formatMinor(block.totals.revenueMinor, block.currency),
          formatMinor(block.totals.taxMinor, block.currency),
          "",
          "",
        ]}
        emptyMessage="No invoice lines were issued in this period."
      />
    </div>
  );
}
