"use client";

import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// The furniture every report on this screen shares: its heading, the line explaining what
// its figures mean, the currency picker when there is more than one, and the export
// button beside them.
//
// The heading and the explanation come from the API, not from here. Both sides then say
// the same thing about what "billed" or "collected" means, instead of each writing its
// own wording and slowly drifting apart.

interface ReportShellProps {
  title: string;
  note: string;
  // Every currency this report has figures in. One is the normal case and the picker is
  // hidden; two or more and the member chooses, because adding a dollar invoice to a
  // rupee one would give a figure in no currency at all.
  currencies: string[];
  currency: string | null;
  onCurrencyChange: (currency: string) => void;
  actions?: ReactNode;
  children: ReactNode;
}

export function ReportShell({
  title,
  note,
  currencies,
  currency,
  onCurrencyChange,
  actions,
  children,
}: ReportShellProps) {
  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription className="max-w-3xl text-xs leading-relaxed">{note}</CardDescription>
          </div>

          <div className="flex items-center gap-2">
            {currencies.length > 1 && (
              <Select value={currency ?? currencies[0]} onValueChange={onCurrencyChange}>
                <SelectTrigger className="w-28" aria-label="Currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {currencies.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {actions}
          </div>
        </div>

        {currencies.length > 1 && (
          // Said plainly rather than left to be noticed: a figure that looks complete and
          // is not is worse than one that says what it leaves out.
          <p className="text-xs text-muted-foreground">
            You bill in {currencies.length} currencies. These figures are {currency ?? currencies[0]} only — amounts are
            never added across currencies.
          </p>
        )}
      </CardHeader>

      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

// What a report shows when the period genuinely holds nothing. Not an error and not a
// blank panel: either is read as something being broken.
export function ReportEmpty({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-dashed py-10 text-center">
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <Card>
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-3 w-full max-w-2xl" />
      </CardHeader>
      <CardContent className="space-y-3">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </CardContent>
    </Card>
  );
}

// A plain report table: the columns, the rows, and a totals row under them.
//
// Deliberately NOT `components/ui/data-table.tsx`, which owns its own search, sort and
// paging state. A report table is already sorted (biggest first, or by date) and already
// complete for its period — a statement, not a list to page through — and a totals row
// has to stay pinned under the rows rather than being sorted among them.
export interface ReportColumn<Row> {
  key: string;
  header: string;
  // Money and counts read right-aligned, so the digits line up and the eye can compare
  // them down the column.
  align?: "left" | "right";
  cell: (row: Row) => ReactNode;
  className?: string;
}

interface ReportTableProps<Row> {
  columns: ReportColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row, index: number) => string;
  totals?: ReactNode[];
  emptyMessage: string;
}

export function ReportTable<Row>({ columns, rows, rowKey, totals, emptyMessage }: ReportTableProps<Row>) {
  if (!rows.length) return <ReportEmpty message={emptyMessage} />;

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead
                key={column.key}
                className={column.align === "right" ? "text-right whitespace-nowrap" : "whitespace-nowrap"}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>

        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={rowKey(row, index)}>
              {columns.map((column) => (
                <TableCell
                  key={column.key}
                  className={[
                    column.align === "right" ? "text-right tabular-nums whitespace-nowrap" : "",
                    column.className ?? "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {column.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}

          {totals && (
            <TableRow className="bg-muted/50 font-medium">
              {totals.map((cell, index) => (
                <TableCell
                  key={columns[index]?.key ?? index}
                  className={columns[index]?.align === "right" ? "text-right tabular-nums whitespace-nowrap" : ""}
                >
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

// A figure above a table: the one number the table underneath explains.
export function ReportStat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "positive" | "warning" | "negative";
}) {
  const toneClass =
    tone === "positive"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "negative"
          ? "text-destructive"
          : "text-foreground";

  return (
    <div className="rounded-md border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${toneClass}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
