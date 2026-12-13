"use client";

import { useMemo } from "react";

import { formatDay, formatMinor } from "@/lib/billing-reports/format";
import type { AgingBlock, AgingBucketKey } from "@/lib/billing-reports/types";
import { ReportStat, ReportTable, type ReportColumn } from "./report-shell";

// BI-R1's aging report: what is still owed, bucketed by how far past due it is.
//
// **This report ignores the date filter, and says so.** Aging is a statement about today:
// an invoice raised two years ago and still unpaid is exactly the row the report exists
// to show, so bounding it by the chosen period would hide the oldest debt — the one thing
// it is for.
//
// The amount in each bucket is the remaining BALANCE, less credit notes, plus unwaived
// late fees — the same composition the invoices list uses, so a client's aging and their
// balance always agree. A client who has paid half a large invoice owes half of it, not
// all of it.
//
// One row per client and one column per bucket, because that is how the report is acted
// on: a row is a conversation to have, and a column is how overdue it is.
const BUCKET_ORDER: AgingBucketKey[] = ["0_30", "31_60", "61_90", "90_plus"];

export function AgingReport({ block }: { block: AgingBlock }) {
  const labels = useMemo(() => {
    const byKey = new Map(block.buckets.map((bucket) => [bucket.key, bucket.label]));
    return BUCKET_ORDER.map((key) => ({ key, label: byKey.get(key) ?? key }));
  }, [block.buckets]);

  const bucketTotal = (key: AgingBucketKey) =>
    block.buckets.find((bucket) => bucket.key === key)?.outstandingMinor ?? 0;

  const columns: ReportColumn<(typeof block.clients)[number]>[] = [
    {
      key: "client",
      header: "Client",
      cell: (row) => row.clientName ?? "(no client)",
      className: "font-medium",
    },
    ...labels.map(({ key, label }) => ({
      key,
      header: label,
      align: "right" as const,
      cell: (row: (typeof block.clients)[number]) => {
        const bucket = row.buckets[key];
        // Zero reads as an em dash, not 0.00: a dense grid where only the real debts
        // carry a figure is the one somebody can actually scan.
        return bucket.outstandingMinor ? formatMinor(bucket.outstandingMinor, block.currency) : "—";
      },
    })),
    {
      key: "total",
      header: "Total owed",
      align: "right",
      cell: (row) => formatMinor(row.outstandingMinor, block.currency),
    },
    { key: "invoices", header: "Invoices", align: "right", cell: (row) => row.invoices },
  ];

  // The oldest bucket is the one worth flagging: a large 90+ figure is a different
  // problem from a large current one, even when the totals match.
  const oldestBucket = bucketTotal("90_plus");

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        As of {formatDay(block.asOf)} — this report always shows what is owed today, not what was owed during the dates
        above.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ReportStat
          label="Total outstanding"
          value={formatMinor(block.totals.outstandingMinor, block.currency)}
          hint={`${block.totals.invoices} unpaid invoices`}
        />
        <ReportStat label="Current (0–30 days)" value={formatMinor(bucketTotal("0_30"), block.currency)} />
        <ReportStat
          label="Over 90 days"
          value={formatMinor(oldestBucket, block.currency)}
          tone={oldestBucket > 0 ? "negative" : "default"}
        />
        <ReportStat
          label="Oldest overdue"
          value={block.oldestDaysOverdue === null ? "Nothing overdue" : `${block.oldestDaysOverdue} days`}
          tone={block.oldestDaysOverdue && block.oldestDaysOverdue > 90 ? "negative" : "default"}
        />
      </div>

      <ReportTable
        columns={columns}
        rows={block.clients}
        rowKey={(row, index) => row.clientId ?? `none-${index}`}
        totals={[
          "Total",
          ...BUCKET_ORDER.map((key) => formatMinor(bucketTotal(key), block.currency)),
          formatMinor(block.totals.outstandingMinor, block.currency),
          block.totals.invoices,
        ]}
        emptyMessage="Nothing is outstanding. Every issued invoice has been paid or credited."
      />
    </div>
  );
}
