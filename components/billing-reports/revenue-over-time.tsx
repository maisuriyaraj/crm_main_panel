"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { formatMinor, formatPeriod, toMajor } from "@/lib/billing-reports/format";
import type { RevenueOverTimeBlock } from "@/lib/billing-reports/types";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ReportEmpty, ReportStat, ReportTable, type ReportColumn } from "./report-shell";

// BI-R1's "revenue over time": billed against collected, period by period.
//
// **Two series, because they are two different questions.** Billed is what was invoiced
// in each period; collected is the money that came in during it, which may be against an
// invoice from an earlier one. An invoice raised in March and paid in April shows in
// March's billed and April's collected, and both are correct — so they are drawn as two
// series rather than reconciled into one misleading number.
//
// Bars, not lines: each period is a discrete amount that was billed, not a level that
// moved continuously between them. A line between two months implies values in between
// that do not exist.
export function RevenueOverTimeReport({ block }: { block: RevenueOverTimeBlock }) {
  const config: ChartConfig = useMemo(
    () => ({
      billed: { label: "Billed", color: "var(--chart-1)" },
      collected: { label: "Collected", color: "var(--chart-2)" },
    }),
    [],
  );

  // Recharts works in plain numbers, so money is handed over in whole major units. Every
  // label and tooltip goes back through `formatMinor`, so the currency is never dropped.
  const points = useMemo(
    () =>
      block.points.map((point) => ({
        period: point.period,
        label: formatPeriod(point.period, block.granularity),
        billed: toMajor(point.billedMinor),
        collected: toMajor(point.collectedMinor),
      })),
    [block.points, block.granularity],
  );

  const columns: ReportColumn<(typeof block.points)[number]>[] = [
    { key: "period", header: "Period", cell: (row) => formatPeriod(row.period, block.granularity) },
    { key: "billed", header: "Billed", align: "right", cell: (row) => formatMinor(row.billedMinor, block.currency) },
    {
      key: "collected",
      header: "Collected",
      align: "right",
      cell: (row) => formatMinor(row.collectedMinor, block.currency),
    },
    {
      key: "credited",
      header: "Credit notes",
      align: "right",
      // Shown beside the two series rather than subtracted from either: netting credits
      // off quietly would make the billed figure disagree with the invoices list.
      cell: (row) => (row.creditedMinor ? formatMinor(row.creditedMinor, block.currency) : "—"),
    },
    { key: "invoices", header: "Invoices", align: "right", cell: (row) => row.invoices },
    { key: "payments", header: "Receipts", align: "right", cell: (row) => row.payments },
  ];

  const anything = block.totals.billedMinor !== 0 || block.totals.collectedMinor !== 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ReportStat label="Billed in this period" value={formatMinor(block.totals.billedMinor, block.currency)} />
        <ReportStat
          label="Collected in this period"
          value={formatMinor(block.totals.collectedMinor, block.currency)}
          tone="positive"
          hint="May include payments against earlier invoices"
        />
        <ReportStat
          label="Credited back"
          value={formatMinor(block.totals.creditedMinor, block.currency)}
          tone={block.totals.creditedMinor > 0 ? "warning" : "default"}
        />
        <ReportStat label="Invoices issued" value={block.totals.invoices} hint={`${block.totals.payments} receipts`} />
      </div>

      {anything ? (
        <ChartContainer config={config} className="h-72 w-full">
          <BarChart data={points} margin={{ left: 4, right: 4 }}>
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
                  labelFormatter={(label) => String(label)}
                  formatter={(value) => formatMinor(Math.round(Number(value) * 100), block.currency)}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar dataKey="billed" fill="var(--color-billed)" radius={[3, 3, 0, 0]} />
            <Bar dataKey="collected" fill="var(--color-collected)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ChartContainer>
      ) : (
        <ReportEmpty message="Nothing was billed or collected in this period." />
      )}

      <ReportTable
        columns={columns}
        rows={block.points}
        rowKey={(row) => row.period}
        totals={[
          "Total",
          formatMinor(block.totals.billedMinor, block.currency),
          formatMinor(block.totals.collectedMinor, block.currency),
          formatMinor(block.totals.creditedMinor, block.currency),
          block.totals.invoices,
          block.totals.payments,
        ]}
        emptyMessage="There are no periods to show for these dates."
      />
    </div>
  );
}
