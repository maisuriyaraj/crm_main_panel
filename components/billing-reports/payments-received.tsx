"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import { formatMinor, formatPeriod, formatRange, toMajor } from "@/lib/billing-reports/format";
import {
  PAYMENT_METHOD_LABEL,
  type BillingReportGranularity,
  type PaymentsReceivedBlock,
} from "@/lib/billing-reports/types";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ReportEmpty, ReportStat, ReportTable, type ReportColumn } from "./report-shell";

// BI-R1's payments received: every receipt in the period, by the date it arrived.
//
// Broken down by **method**, because that is what a bank reconciliation is done against:
// the UPI total should match what the UPI account shows. Reversed receipts are excluded
// from the totals and counted separately — what was claimed stays on the record, so a
// report that silently dropped a reversal would not explain why a month's figure changed.
//
// A line here, unlike the bars on the revenue report: money arriving is a flow being
// tracked over time rather than a set of discrete amounts billed, and the question is
// whether collection is keeping up, which a line answers at a glance.
export function PaymentsReceivedReport({ block }: { block: PaymentsReceivedBlock }) {
  const granularity: BillingReportGranularity = block.granularity ?? "day";

  const config: ChartConfig = useMemo(
    () => ({ received: { label: "Received", color: "var(--chart-2)" } }),
    [],
  );

  const points = useMemo(
    () =>
      block.points.map((point) => ({
        period: point.period,
        label: formatPeriod(point.period, granularity),
        received: toMajor(point.receivedMinor),
      })),
    [block.points, granularity],
  );

  const methodColumns: ReportColumn<(typeof block.byMethod)[number]>[] = [
    {
      key: "method",
      header: "Method",
      className: "font-medium",
      cell: (row) => PAYMENT_METHOD_LABEL[row.method] ?? row.method,
    },
    {
      key: "received",
      header: "Received",
      align: "right",
      cell: (row) => formatMinor(row.receivedMinor, block.currency),
    },
    { key: "payments", header: "Receipts", align: "right", cell: (row) => row.payments },
  ];

  const clientColumns: ReportColumn<(typeof block.byClient)[number]>[] = [
    { key: "client", header: "Client", className: "font-medium", cell: (row) => row.clientName ?? "(no client)" },
    {
      key: "received",
      header: "Received",
      align: "right",
      cell: (row) => formatMinor(row.receivedMinor, block.currency),
    },
    { key: "payments", header: "Receipts", align: "right", cell: (row) => row.payments },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Receipts dated {formatRange(block.range.from, block.range.to)}, whichever period their invoice was raised in.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <ReportStat
          label="Received"
          value={formatMinor(block.totals.receivedMinor, block.currency)}
          tone="positive"
          hint={`${block.totals.payments} receipts`}
        />
        <ReportStat
          label="Methods used"
          value={block.byMethod.length}
          hint={
            block.byMethod[0]
              ? `Most by ${(PAYMENT_METHOD_LABEL[block.byMethod[0].method] ?? block.byMethod[0].method).toLowerCase()}`
              : undefined
          }
        />
        <ReportStat
          label="Reversed"
          value={formatMinor(block.totals.reversedMinor, block.currency)}
          tone={block.totals.reversedCount > 0 ? "warning" : "default"}
          hint={
            block.totals.reversedCount > 0
              ? `${block.totals.reversedCount} reversed and not counted above`
              : "Nothing was reversed"
          }
        />
      </div>

      {block.totals.receivedMinor > 0 ? (
        <ChartContainer config={config} className="h-64 w-full">
          <LineChart data={points} margin={{ left: 4, right: 4 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
            <YAxis
              tickLine={false}
              axisLine={false}
              fontSize={12}
              width={84}
              tickFormatter={(value: number) => formatMinor(Math.round(value * 100), block.currency)}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  formatter={(value) => formatMinor(Math.round(Number(value) * 100), block.currency)}
                />
              }
            />
            <Line
              dataKey="received"
              type="monotone"
              stroke="var(--color-received)"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ChartContainer>
      ) : (
        <ReportEmpty message="No money came in during this period." />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <h4 className="text-sm font-medium">By method</h4>
          <ReportTable
            columns={methodColumns}
            rows={block.byMethod}
            rowKey={(row) => row.method}
            totals={["Total", formatMinor(block.totals.receivedMinor, block.currency), block.totals.payments]}
            emptyMessage="No receipts in this period."
          />
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-medium">By client</h4>
          <ReportTable
            columns={clientColumns}
            rows={block.byClient}
            rowKey={(row, index) => row.clientId ?? `none-${index}`}
            emptyMessage="No receipts in this period."
          />
        </div>
      </div>
    </div>
  );
}
