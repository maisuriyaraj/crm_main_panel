"use client";

import { formatMinor, formatPercentBp } from "@/lib/billing-reports/format";
import type { RevenueByClientBlock } from "@/lib/billing-reports/types";
import { ReportStat, ReportTable, type ReportColumn } from "./report-shell";

// BI-R1's revenue by client: one row per client billed in the period, biggest first.
//
// Billed, credited and collected are each their own column rather than being folded
// together, because they answer different questions about the same client: what they were
// asked for, what was given back, and what has actually arrived. `Collected` is what has
// been received against THIS period's invoices, so a row's own figures reconcile with
// each other.
export function RevenueByClientReport({ block }: { block: RevenueByClientBlock }) {
  const columns: ReportColumn<(typeof block.clients)[number]>[] = [
    {
      key: "client",
      header: "Client",
      className: "font-medium",
      cell: (row) => (
        <div className="min-w-40">
          <p>{row.clientName ?? "(no client)"}</p>
          {row.clientEmail && <p className="text-xs text-muted-foreground">{row.clientEmail}</p>}
        </div>
      ),
    },
    { key: "billed", header: "Billed", align: "right", cell: (row) => formatMinor(row.billedMinor, block.currency) },
    {
      key: "credited",
      header: "Credited",
      align: "right",
      cell: (row) => (row.creditedMinor ? formatMinor(row.creditedMinor, block.currency) : "—"),
    },
    {
      key: "collected",
      header: "Collected",
      align: "right",
      cell: (row) => formatMinor(row.collectedMinor, block.currency),
    },
    {
      key: "outstanding",
      header: "Outstanding",
      align: "right",
      cell: (row) =>
        row.outstandingMinor ? (
          <span className="text-warning">{formatMinor(row.outstandingMinor, block.currency)}</span>
        ) : (
          "—"
        ),
    },
    { key: "invoices", header: "Invoices", align: "right", cell: (row) => row.invoices },
    { key: "share", header: "Share", align: "right", cell: (row) => formatPercentBp(row.shareBp) },
  ];

  const top = block.clients[0];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ReportStat label="Billed in this period" value={formatMinor(block.totals.billedMinor, block.currency)} />
        <ReportStat
          label="Collected"
          value={formatMinor(block.totals.collectedMinor, block.currency)}
          tone="positive"
        />
        <ReportStat
          label="Outstanding"
          value={formatMinor(block.totals.outstandingMinor, block.currency)}
          tone={block.totals.outstandingMinor > 0 ? "warning" : "default"}
        />
        <ReportStat
          label="Clients billed"
          value={block.clients.length}
          hint={top ? `Largest: ${top.clientName ?? "(no client)"} at ${formatPercentBp(top.shareBp)}` : undefined}
        />
      </div>

      <ReportTable
        columns={columns}
        rows={block.clients}
        rowKey={(row, index) => row.clientId ?? `none-${index}`}
        totals={[
          "Total",
          formatMinor(block.totals.billedMinor, block.currency),
          formatMinor(block.totals.creditedMinor, block.currency),
          formatMinor(block.totals.collectedMinor, block.currency),
          formatMinor(block.totals.outstandingMinor, block.currency),
          block.totals.invoices,
          "",
        ]}
        emptyMessage="No invoices were issued to anybody in this period."
      />
    </div>
  );
}
