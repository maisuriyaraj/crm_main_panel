"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarClock, History, Loader2 } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  clearActiveSchedule,
  reqToGetInvoiceSchedule,
  reqToGetScheduleRuns,
} from "@/lib/store/slices/invoiceSchedulesSlice";
import {
  SCHEDULE_FREQUENCY_LABEL,
  SCHEDULE_STATUS_HELP,
  RUN_OUTCOME_HELP,
  RUN_OUTCOME_LABEL,
  type InvoiceScheduleDetail,
  type ScheduleRun,
} from "@/lib/invoice-schedules/types";
import { runSummaryOf } from "@/lib/invoice-schedules/history";
import {
  anchorExplanation,
  upcomingRunDates,
  weeklyAnchorExplanation,
} from "@/lib/invoice-schedules/calc";
import { formatMinor, lineTaxLabel } from "@/lib/invoices/types";
import { todayIso } from "@/lib/invoices/calc";
import { buildOrgRoute, invoiceRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { ScheduleActions } from "@/components/billing/schedule-actions";
import { SchedulePauseReason } from "@/components/billing/schedule-pause-reason";
import {
  ScheduleAutoSendBadge,
  ScheduleStatusBadge,
} from "@/components/billing/schedule-status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// One standing arrangement: what it bills, when it bills next, what it has billed, and —
// if it has stopped itself — why.
//
// The page is ordered by what somebody arriving here needs first. If it is paused, the
// reason is at the top, above everything: an arrangement that stopped itself is a client
// not being billed, and a status badge alone does not say that.

export default function InvoiceSchedulePage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string; scheduleId: string }>();

  if (!can("invoices.view")) {
    return <NoAccess title="Recurring invoice" area="billing and invoices" module="invoices" />;
  }

  return (
    <ScheduleWorkspace
      scheduleId={params?.scheduleId ?? ""}
      orgSlug={params?.orgnization ?? ""}
    />
  );
}

function ScheduleWorkspace({ scheduleId, orgSlug }: { scheduleId: string; orgSlug: string }) {
  const dispatch = useAppDispatch();
  const {
    activeSchedule: schedule,
    isLoadingOne,
    error,
  } = useAppSelector((state) => state.invoiceSchedules);

  useEffect(() => {
    dispatch(reqToGetInvoiceSchedule({ data: { id: scheduleId } }));
    return () => {
      dispatch(clearActiveSchedule());
    };
  }, [dispatch, scheduleId]);

  const reload = () => dispatch(reqToGetInvoiceSchedule({ data: { id: scheduleId } }));

  if (isLoadingOne && !schedule) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading…
      </div>
    );
  }

  if (error && !schedule) {
    return (
      <div className="p-6">
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load that schedule</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!schedule) return null;

  return (
    <div className="flex flex-col gap-4 p-6">
      <Button variant="ghost" size="sm" className="w-fit" asChild>
        <Link href={buildOrgRoute(orgSlug, pageRoutes.invoiceSchedules)}>
          <ArrowLeft className="mr-1 size-4" aria-hidden />
          All recurring invoices
        </Link>
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{schedule.name}</h1>
            <ScheduleStatusBadge status={schedule.status} />
            <ScheduleAutoSendBadge autoSend={schedule.autoSend} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {SCHEDULE_STATUS_HELP[schedule.status] ?? ""}
          </p>
        </div>
        <ScheduleActions schedule={schedule} orgSlug={orgSlug} onChanged={reload} showEdit />
      </div>

      {/* First, above everything, when it applies: why this stopped. */}
      <SchedulePauseReason schedule={schedule} />

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-4">
          <WhenItBills schedule={schedule} />
          <WhatItBills schedule={schedule} />
        </div>

        <div className="flex flex-col gap-4">
          <NextInvoiceEstimate schedule={schedule} />
          <RunHistory schedule={schedule} orgSlug={orgSlug} />
        </div>
      </div>
    </div>
  );
}

function WhenItBills({ schedule }: { schedule: InvoiceScheduleDetail }) {
  const { formatDate } = useDateFormat();

  // Worked out the same way the worker works it out, so these are the dates it will
  // actually bill on — including February landing short and March going back.
  const upcoming =
    schedule.status === "active"
      ? upcomingRunDates(
          {
            frequency: schedule.frequency,
            startDate: schedule.startDate,
            endDate: schedule.endDate,
            anchorDay: schedule.anchorDay,
            after: schedule.lastRunDate,
            today: todayIso(),
          },
          4,
        )
      : [];

  const clampNote =
    schedule.frequency === "weekly"
      ? weeklyAnchorExplanation(schedule.anchorDay)
      : anchorExplanation(schedule.frequency, schedule.anchorDay);

  return (
    <Card>
      <CardHeader>
        <CardTitle>When it bills</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <dl className="grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Client</dt>
            <dd className="text-sm font-medium">{schedule.client?.companyName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">How often</dt>
            <dd className="text-sm font-medium">
              {SCHEDULE_FREQUENCY_LABEL[schedule.frequency] ?? schedule.frequency}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Next bill</dt>
            <dd className="text-sm font-medium">
              {schedule.status === "active" && schedule.nextRunDate
                ? formatDate(schedule.nextRunDate)
                : "Not billing"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Started</dt>
            <dd className="text-sm">
              {schedule.startDate ? formatDate(schedule.startDate) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Ends</dt>
            <dd className="text-sm">
              {schedule.endDate ? formatDate(schedule.endDate) : "No end date"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Days to pay</dt>
            <dd className="text-sm">
              {schedule.paymentTermsDays === null
                ? "The client's own terms"
                : `${schedule.paymentTermsDays} days`}
            </dd>
          </div>
        </dl>

        {upcoming.length > 0 && (
          <Alert>
            <CalendarClock className="size-4" aria-hidden />
            <AlertTitle>Coming up</AlertTitle>
            <AlertDescription>
              <div className="flex flex-col gap-1">
                <span className="font-medium text-foreground">
                  {upcoming.map((date) => formatDate(date)).join("  ·  ")}
                </span>
                {clampNote && <span>{clampNote}</span>}
              </div>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function WhatItBills({ schedule }: { schedule: InvoiceScheduleDetail }) {
  const { formatDateTime } = useDateFormat();

  return (
    <Card>
      <CardHeader>
        <CardTitle>What it bills</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 p-0 sm:px-6 sm:pb-6">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead>Tax</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {schedule.lineItems.map((line, index) => (
              <TableRow key={`${index}-${line.description}`}>
                <TableCell className="max-w-[260px]">
                  <p className="truncate font-medium">{line.description}</p>
                  {line.hsnSacCode && (
                    <p className="text-xs text-muted-foreground">HSN/SAC {line.hsnSacCode}</p>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {line.quantity} {line.unit}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMinor(line.rateMinor, schedule.currency)}
                </TableCell>
                <TableCell className="text-sm">{lineTaxLabel(line)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMinor(line.lineTotalMinor, schedule.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="px-6 pb-2 text-xs text-muted-foreground sm:px-0">
          {/* The snapshot rule, said where the frozen prices are shown. A run never reads
              the catalogue, so a repriced item does not reach this arrangement by itself. */}
          <p>
            These prices were fixed when the schedule was saved. Every invoice it raises
            uses them, whatever your catalogue says today.
          </p>
          {schedule.linesRefreshedAt && (
            <p className="mt-1">
              Last brought up to date with your catalogue on{" "}
              {formatDateTime(schedule.linesRefreshedAt)}.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function NextInvoiceEstimate({ schedule }: { schedule: InvoiceScheduleDetail }) {
  const preview = schedule.nextInvoicePreview;

  if (!preview) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>What the next invoice would come to</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No estimate is available for this schedule.
          </p>
        </CardContent>
      </Card>
    );
  }

  const row = (label: string, value: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className={strong ? "font-medium" : "text-muted-foreground"}>{label}</span>
      <span className={strong ? "font-semibold tabular-nums" : "tabular-nums"}>{value}</span>
    </div>
  );

  return (
    <Card>
      <CardHeader>
        {/* Called an estimate in the heading, not only in the small print: no total is
            stored on an arrangement, nothing is owed on it, and each invoice works its own
            figure out again on the day it is raised. */}
        <CardTitle>Estimated next invoice</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {row("Subtotal", formatMinor(preview.subtotalMinor, preview.currency))}
        {preview.discountMinor > 0 &&
          row("Discount", `− ${formatMinor(preview.discountMinor, preview.currency)}`)}
        {preview.taxLines.map((taxLine) => (
          <div
            key={`${taxLine.label}-${taxLine.ratePercent}`}
            className="flex items-baseline justify-between gap-3 text-sm"
          >
            <span className="text-muted-foreground">
              {taxLine.label} {taxLine.ratePercent}%
            </span>
            <span className="tabular-nums">
              {formatMinor(taxLine.amountMinor, preview.currency)}
            </span>
          </div>
        ))}
        {preview.roundOffApplied &&
          preview.roundOffMinor !== 0 &&
          row("Rounding", formatMinor(preview.roundOffMinor, preview.currency))}

        <div className="mt-1 border-t pt-2">
          {row("Estimated total", formatMinor(preview.totalMinor, preview.currency), true)}
        </div>

        <p className="mt-1 text-xs text-muted-foreground">
          An estimate, not a figure anybody owes. Nothing is stored on a schedule — this is
          worked out from today&apos;s tax rules and the client&apos;s details as they are
          now, and each invoice works it out again on its own date.
        </p>
      </CardContent>
    </Card>
  );
}

function RunOutcomeBadge({ outcome }: { outcome: ScheduleRun["outcome"] }) {
  // A failure is the one outcome somebody needs to spot while scanning, so only it
  // gets the loud variant; a skipped cycle is quieter but still not a success.
  const variant =
    outcome === "raised" ? "success" : outcome === "failed" ? "destructive" : "warning";
  return (
    <Badge variant={variant} title={RUN_OUTCOME_HELP[outcome]}>
      {RUN_OUTCOME_LABEL[outcome]}
    </Badge>
  );
}

function RunHistory({
  schedule,
  orgSlug,
}: {
  schedule: InvoiceScheduleDetail;
  orgSlug: string;
}) {
  const dispatch = useAppDispatch();
  const { formatDate, formatDateTime } = useDateFormat();
  const summary = runSummaryOf(schedule);
  const { runHistory, isLoadingRuns } = useAppSelector((state) => state.invoiceSchedules);

  useEffect(() => {
    dispatch(reqToGetScheduleRuns({ data: { id: schedule.id, limit: 25 } }));
  }, [dispatch, schedule.id]);

  const runs = runHistory?.runs ?? [];
  const failures = runHistory?.consecutiveFailures ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>What it has billed</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <History className="size-5 text-muted-foreground" aria-hidden />
          <div>
            <p className="text-lg font-semibold tabular-nums">{summary.invoicesRaised}</p>
            <p className="text-xs text-muted-foreground">
              {summary.invoicesRaised === 1 ? "invoice raised" : "invoices raised"}
            </p>
          </div>
        </div>

        {/* Said here as well as at the top of the page, because somebody scrolling the
            history is looking straight at the run that caused it. */}
        {failures > 0 && (
          <Alert variant={failures >= 3 ? "destructive" : "warning"}>
            <AlertTitle>
              {failures >= 3
                ? `Paused itself after ${failures} failed attempts in a row`
                : `${failures} failed ${failures === 1 ? "attempt" : "attempts"} in a row`}
            </AlertTitle>
            <AlertDescription>
              {runHistory?.lastFailure?.reason ??
                "The server did not say why. The rows below carry each attempt's own reason."}
              {failures > 0 && failures < 3 && (
                <> It pauses itself at three, so {3 - failures} more would stop the billing.</>
              )}
            </AlertDescription>
          </Alert>
        )}

        {isLoadingRuns && runs.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading its history…
          </p>
        ) : runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {summary.hasEverRun
              ? "Its per-cycle history could not be loaded just now. The invoices it raised are under Invoices."
              : "It hasn't billed anything yet."}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cycle</TableHead>
                <TableHead>What happened</TableHead>
                <TableHead>Invoice / reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((run) => (
                <TableRow key={run.id}>
                  <TableCell>
                    <span className="font-medium">
                      {run.periodStartDate ? formatDate(run.periodStartDate) : "—"}
                    </span>
                    {run.ranAt && (
                      /* The cycle billed for and the day the worker ran are different
                         dates on a catch-up, and confusing them makes a correct
                         invoice look late. */
                      <span className="block text-xs text-muted-foreground">
                        ran {formatDateTime(run.ranAt)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <RunOutcomeBadge outcome={run.outcome} />
                    {run.cyclesSkipped > 0 && (
                      /* Cycles it jumped rather than billed. Said plainly because this
                         is billing that will never happen, not billing that is late. */
                      <span className="block text-xs text-muted-foreground">
                        skipped {run.cyclesSkipped}{" "}
                        {run.cyclesSkipped === 1 ? "earlier cycle" : "earlier cycles"} — not billed
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {run.outcome === "raised" && run.invoiceId ? (
                      <Link
                        href={buildOrgRoute(orgSlug, invoiceRoute(run.invoiceId))}
                        className="underline"
                      >
                        {run.invoiceNumber ?? "View invoice"}
                      </Link>
                    ) : run.reason ? (
                      <>
                        {/* The worker's own sentence, not a general one of this screen's
                            invention: a tenant can only fix what actually went wrong. */}
                        <span className="text-sm">{run.reason}</span>
                        {run.reasonCode && (
                          <Badge variant="outline" className="ml-2 font-mono text-xs">
                            {run.reasonCode}
                          </Badge>
                        )}
                      </>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {summary.lastRunDate && (
          <p className="text-sm text-muted-foreground">
            Last billed for the cycle starting{" "}
            <span className="font-medium">{formatDate(summary.lastRunDate)}</span>.{" "}
            <Link href={buildOrgRoute(orgSlug, pageRoutes.invoices)} className="underline">
              All invoices
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
