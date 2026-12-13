"use client";

import { formatMinor, formatPercentBp, formatRange } from "@/lib/billing-reports/format";
import type { CollectionRateBlock } from "@/lib/billing-reports/types";
import { Progress } from "@/components/ui/progress";
import { ReportStat } from "./report-shell";

// BI-R1's collection rate: paid ÷ billed, exactly as the SRS defines it.
//
// **Billed here is net of credit notes.** An invoice that was credited back was never
// collectable, so counting it would make a month in which everything was collected look
// like a failure. The gross figure and the credit are both shown, so the division can be
// checked rather than taken on trust.
//
// **Both halves measure the same invoices.** This is what was received against the
// period's invoices — not money received during the period, which is what the payments
// report answers. A receipt in March against February's invoice belongs to February's
// collection rate and March's collected revenue, and neither is wrong.
//
// A period in which nothing was billed has NO rate rather than a rate of zero: 0% would
// read as a month in which everybody refused to pay.
export function CollectionRateReport({ block }: { block: CollectionRateBlock }) {
  const rate = block.collectionRateBp;
  const percent = rate === null ? 0 : Math.min(100, rate / 100);

  // A band rather than a precise judgement: what counts as good collection differs by
  // business, so the colour only separates "most of it" from "very little of it".
  const tone = rate === null ? "default" : rate >= 9000 ? "positive" : rate >= 7000 ? "warning" : "negative";

  return (
    <div className="space-y-5">
      <div className="rounded-md border bg-card p-5">
        <p className="text-xs text-muted-foreground">
          Collected against invoices issued {formatRange(block.range.from, block.range.to)}
        </p>
        <p
          className={`mt-1 text-4xl font-semibold tabular-nums ${
            tone === "positive"
              ? "text-success"
              : tone === "warning"
                ? "text-warning"
                : tone === "negative"
                  ? "text-destructive"
                  : ""
          }`}
        >
          {formatPercentBp(rate, 2)}
        </p>
        {rate === null ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Nothing was billed in this period, so there is no rate to report.
          </p>
        ) : (
          <>
            <Progress value={percent} className="mt-4" />
            <p className="mt-2 text-sm text-muted-foreground">
              {formatMinor(block.collectedMinor, block.currency)} received of{" "}
              {formatMinor(block.collectableMinor, block.currency)} collectable
            </p>
          </>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <ReportStat
          label="Billed"
          value={formatMinor(block.billedMinor, block.currency)}
          hint={`${block.invoices} invoices issued`}
        />
        <ReportStat
          label="Credit notes"
          value={formatMinor(block.creditedMinor, block.currency)}
          hint="Taken off before the rate is worked out"
          tone={block.creditedMinor > 0 ? "warning" : "default"}
        />
        <ReportStat
          label="Collectable"
          value={formatMinor(block.collectableMinor, block.currency)}
          hint="Billed, less credit notes"
        />
        <ReportStat
          label="Collected"
          value={formatMinor(block.collectedMinor, block.currency)}
          tone="positive"
          hint="Part payments included"
        />
        <ReportStat
          label="Still outstanding"
          value={formatMinor(block.outstandingMinor, block.currency)}
          tone={block.outstandingMinor > 0 ? "warning" : "default"}
        />
        <ReportStat
          label="Paid in full"
          value={`${block.paidInFull} of ${block.invoices}`}
          hint="Invoices settled completely"
        />
      </div>
    </div>
  );
}
