"use client";

import { useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import {
  billingReportExportErrorMessage,
  downloadBillingReport,
} from "@/lib/billing-reports/export";
import type {
  BillingReportExportQuery,
  BillingReportFormat,
} from "@/lib/billing-reports/types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// SRS 7.9 (BI-R2): downloads the report on screen as CSV, Excel or PDF.
//
// Its own component rather than the shared `ExportButton`, which offers two formats: a
// report adds PDF, which is the format it is actually sent to an accountant in. The
// download itself goes through the same shared helper underneath.
//
// The currency is part of what is exported, not a detail: a report answers per currency
// and a file is one table, so the block on screen is the block that gets written.
interface ReportExportButtonProps {
  query: BillingReportExportQuery;
  // Named so the menu can say which currency is about to be written, which matters the
  // moment an organization bills in more than one.
  currencyLabel?: string | null;
}

export function ReportExportButton({ query, currencyLabel }: ReportExportButtonProps) {
  const [busy, setBusy] = useState<BillingReportFormat | null>(null);

  const run = async (format: BillingReportFormat) => {
    setBusy(format);
    try {
      await downloadBillingReport({ ...query, format });
      notify("Report downloaded.", { type: "success" });
    } catch (error) {
      notify(billingReportExportErrorMessage(error, "The export didn't work. Please try again."), { type: "error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={busy !== null}>
          {busy ? <Loader2 className="animate-spin" /> : <Download />}
          Export
          <ChevronDown className="h-4 w-4 opacity-60" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {currencyLabel ? `This report, in ${currencyLabel}` : "This report, for the dates shown"}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => run("csv")} className="gap-2">
          <FileText className="h-4 w-4" />
          CSV (.csv)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run("xlsx")} className="gap-2">
          <FileSpreadsheet className="h-4 w-4" />
          Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run("pdf")} className="gap-2">
          <FileText className="h-4 w-4" />
          PDF (.pdf)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
