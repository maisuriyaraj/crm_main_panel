"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetBillingReports } from "@/lib/store/slices/billingReportsSlice";
import {
  BILLING_REPORT_TAB_LABEL,
  BILLING_REPORT_TYPES,
  type AgingBlock,
  type BillingReportGranularity,
  type BillingReportType,
  type CollectionRateBlock,
  type PaymentsReceivedBlock,
  type RevenueByClientBlock,
  type RevenueByProductBlock,
  type RevenueOverTimeBlock,
  type TaxSummaryBlock,
} from "@/lib/billing-reports/types";
import { formatDay } from "@/lib/billing-reports/format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReportFilters, type ReportPeriod } from "./report-filters";
import { ReportExportButton } from "./report-export-button";
import { ReportEmpty, ReportShell, ReportSkeleton } from "./report-shell";
import { RevenueOverTimeReport } from "./revenue-over-time";
import { AgingReport } from "./aging-report";
import { CollectionRateReport } from "./collection-rate";
import { RevenueByClientReport } from "./revenue-by-client";
import { RevenueByProductReport } from "./revenue-by-product";
import { TaxSummaryReport } from "./tax-summary";
import { PaymentsReceivedReport } from "./payments-received";

// SRS 7.9 (BI-R1 to BI-R3): the billing reports screen.
//
// **All seven reports come from one request.** They share the period and most of the
// underlying invoices, and reading them together is what makes them agree: asking for
// revenue and the collection rate separately could return two different answers if an
// invoice were paid in between. So changing the dates refetches once, and switching tabs
// costs nothing at all.
//
// The currency choice is per report rather than global. Each report answers in whichever
// currencies it has figures in, and those sets differ — a client may have been billed in
// dollars in a period where every receipt came in rupees — so one global picker would
// have to offer currencies that some reports had nothing for.

// The first day of the current month, in the browser's own timezone. The server resolves
// "today" in the organization's timezone, so this is only the initial value of the date
// inputs; whatever the server actually used comes back in the answer and is shown.
const openingPeriod = (): ReportPeriod => {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const text = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return { from: text(first), to: text(now) };
};

export function BillingReportsView() {
  const dispatch = useAppDispatch();
  const { reports, isLoading, error } = useAppSelector((state) => state.billingReports);

  const [period, setPeriod] = useState<ReportPeriod>(openingPeriod);
  const [granularity, setGranularity] = useState<BillingReportGranularity | null>(null);
  const [active, setActive] = useState<BillingReportType>("revenue_over_time");
  // Which currency each report is being read in. Per report, for the reason above, and
  // only set once the member has chosen: until then each report shows its own first
  // block, which is the one the server put first.
  const [currencies, setCurrencies] = useState<Partial<Record<BillingReportType, string>>>({});

  const load = useCallback(() => {
    // An incomplete date pair is not sent: the server would complete it from the other
    // end and report a period nobody asked for, which looks like a bug on screen.
    if (!period.from || !period.to) return;
    dispatch(
      reqToGetBillingReports({
        data: { from: period.from, to: period.to, ...(granularity ? { granularity } : {}) },
      }),
    );
  }, [dispatch, period.from, period.to, granularity]);

  useEffect(() => {
    load();
  }, [load]);

  const exportQueryFor = useCallback(
    (type: BillingReportType, currency: string | null) => ({
      report: type,
      from: reports?.range.from ?? period.from,
      to: reports?.range.to ?? period.to,
      // What the server actually bucketed by, not what was asked for: an export must
      // match the table it was taken from.
      granularity: reports?.granularity ?? granularity ?? undefined,
      ...(currency ? { currency } : {}),
    }),
    [reports?.range.from, reports?.range.to, reports?.granularity, period.from, period.to, granularity],
  );

  // The reports that came back, in the order the tab strip shows them.
  const available = useMemo(
    () => BILLING_REPORT_TYPES.filter((type) => reports?.reports[type]),
    [reports],
  );

  const renderReport = (type: BillingReportType) => {
    const report = reports?.reports[type];
    if (!report) return null;

    // Every report's `data` is a list of per-currency blocks; only the block's own
    // `currency` is read here, so one narrow shape covers the choice for all seven.
    const blocks = report.data as Array<{ currency: string }>;
    const codes = blocks.map((block) => block.currency);
    const chosen = currencies[type] ?? codes[0] ?? null;
    const block = blocks.find((entry) => entry.currency === chosen) ?? blocks[0] ?? null;

    return (
      <ReportShell
        title={report.title}
        note={report.note}
        currencies={codes}
        currency={chosen}
        onCurrencyChange={(currency) => setCurrencies((previous) => ({ ...previous, [type]: currency }))}
        actions={<ReportExportButton query={exportQueryFor(type, chosen)} currencyLabel={chosen} />}
      >
        {!block ? (
          // No block at all means the period held nothing for this report — not an error,
          // and not a blank panel, either of which reads as something being broken.
          <ReportEmpty message="There is nothing to report for these dates." />
        ) : type === "revenue_over_time" ? (
          <RevenueOverTimeReport block={block as RevenueOverTimeBlock} />
        ) : type === "aging" ? (
          <AgingReport block={block as AgingBlock} />
        ) : type === "collection_rate" ? (
          <CollectionRateReport block={block as CollectionRateBlock} />
        ) : type === "revenue_by_client" ? (
          <RevenueByClientReport block={block as RevenueByClientBlock} />
        ) : type === "revenue_by_product" ? (
          <RevenueByProductReport block={block as RevenueByProductBlock} />
        ) : type === "tax_summary" ? (
          <TaxSummaryReport block={block as TaxSummaryBlock} />
        ) : (
          <PaymentsReceivedReport block={block as PaymentsReceivedBlock} />
        )}
      </ReportShell>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Billing reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            What you billed, what came in, who still owes you, and the tax on all of it.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={load} disabled={isLoading}>
          <RefreshCw className={isLoading ? "animate-spin" : undefined} />
          Refresh
        </Button>
      </div>

      <ReportFilters
        period={period}
        onPeriodChange={setPeriod}
        granularity={granularity}
        onGranularityChange={setGranularity}
        resolvedGranularity={reports?.granularity ?? null}
        disabled={isLoading}
      />

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Couldn&apos;t load your reports</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{error}</p>
            <Button type="button" variant="outline" size="sm" onClick={load}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* The last good answer stays on screen behind a failed refresh, so a reload that
          did not work never blanks a report somebody is reading. */}
      {isLoading && !reports ? (
        <ReportSkeleton />
      ) : reports && available.length > 0 ? (
        <Tabs value={active} onValueChange={(value) => setActive(value as BillingReportType)} className="space-y-4">
          <TabsList className="flex-wrap">
            {available.map((type) => (
              <TabsTrigger key={type} value={type}>
                {BILLING_REPORT_TAB_LABEL[type]}
              </TabsTrigger>
            ))}
          </TabsList>

          {available.map((type) => (
            <TabsContent key={type} value={type} className="space-y-4">
              {renderReport(type)}
            </TabsContent>
          ))}
        </Tabs>
      ) : reports ? (
        <ReportEmpty message="There is nothing to report yet. Issue an invoice and the figures will appear here." />
      ) : null}

      {reports && (
        <div className="space-y-1.5 rounded-md border bg-muted/40 p-4 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">How these figures are worked out</p>
          {/* The notes come from the server, so both sides say the same thing about what a
              figure means instead of each writing its own wording. */}
          {reports.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <p className="pt-1">
            Covering {formatDay(reports.range.from)} to {formatDay(reports.range.to)} · generated{" "}
            {new Date(reports.generatedAt).toLocaleString("en-IN")}
          </p>
        </div>
      )}
    </div>
  );
}
