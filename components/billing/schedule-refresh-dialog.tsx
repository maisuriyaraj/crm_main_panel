"use client";

import { useState } from "react";
import { ArrowRight, Loader2, RefreshCw } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToRefreshInvoiceScheduleLines } from "@/lib/store/slices/invoiceSchedulesSlice";
import {
  refreshChangeCounts,
  scheduleErrorMessage,
  type InvoiceScheduleDetail,
  type InvoiceScheduleRow,
  type ScheduleLineChange,
  type ScheduleLinesRefresh,
} from "@/lib/invoice-schedules/types";
import { formatMinor } from "@/lib/invoices/types";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// Taking today's catalogue prices into a standing arrangement.
//
// This is the one action in billing that deliberately overwrites an agreed price, so it is
// in two halves. Before: what it will do, and that it cannot be undone. After: line by
// line what actually moved, old figure beside new.
//
// The result is shown rather than summarised as "3 lines updated", because a price change
// on a recurring arrangement repeats every cycle until somebody notices. Seeing 1,200 →
// 1,800 is what makes a wrong catalogue price obvious while it can still be fixed; a count
// hides it.
//
// Lines the server skipped are listed with its own reason, not dropped. A line whose
// product has been made inactive keeps its old price and keeps billing, which is sensible
// and also surprising — so it is said out loud.

const rateCell = (
  before: number | null,
  after: number | null,
  currency: string,
  changed: boolean,
) => {
  if (before === null && after === null) return <span className="text-muted-foreground">—</span>;
  if (!changed || before === after) {
    return <span className="tabular-nums">{formatMinor(after ?? before ?? 0, currency)}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <span className="text-muted-foreground line-through">
        {formatMinor(before ?? 0, currency)}
      </span>
      <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
      <span className="font-medium">{formatMinor(after ?? 0, currency)}</span>
    </span>
  );
};

const taxCell = (before: number | null, after: number | null, changed: boolean) => {
  const text = (bp: number | null) => (bp === null ? "No tax" : `${bp / 100}%`);
  if (!changed || before === after) {
    return <span className="tabular-nums">{text(after ?? before)}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <span className="text-muted-foreground line-through">{text(before)}</span>
      <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
      <span className="font-medium">{text(after)}</span>
    </span>
  );
};

function ChangeTable({
  changes,
  currency,
}: {
  changes: ScheduleLineChange[];
  currency: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Line</TableHead>
          <TableHead>Price</TableHead>
          <TableHead>Tax</TableHead>
          <TableHead className="text-right">Line total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {changes.map((change) => {
          const updated = change.status === "updated";
          return (
            <TableRow key={`${change.line}-${change.description}`}>
              <TableCell className="max-w-[220px]">
                <p className="truncate font-medium">{change.description}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {updated && <Badge variant="warning">Repriced</Badge>}
                  {change.status === "unchanged" && (
                    <Badge variant="outline">Already current</Badge>
                  )}
                  {change.status === "skipped" && <Badge variant="secondary">Left alone</Badge>}
                </div>
                {/* The server's own reason, which is the only thing that explains why a
                    line it was asked to update was left as it was. */}
                {change.reason && (
                  <p className="mt-1 text-xs text-muted-foreground">{change.reason}</p>
                )}
              </TableCell>
              <TableCell className="text-sm">
                {rateCell(change.rateMinorBefore, change.rateMinorAfter, currency, updated)}
              </TableCell>
              <TableCell className="text-sm">
                {taxCell(change.taxRateBpBefore, change.taxRateBpAfter, updated)}
              </TableCell>
              <TableCell className="text-right text-sm">
                {rateCell(
                  change.lineTotalMinorBefore,
                  change.lineTotalMinorAfter,
                  currency,
                  updated,
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function ScheduleRefreshDialog({
  schedule,
  open,
  onOpenChange,
  onRefreshed,
}: {
  schedule: InvoiceScheduleDetail | InvoiceScheduleRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefreshed?: (result: ScheduleLinesRefresh) => void;
}) {
  const dispatch = useAppDispatch();
  const { isRefreshing } = useAppSelector((state) => state.invoiceSchedules);

  // Held here rather than read from the slice, so closing and reopening the dialog starts
  // clean instead of showing the previous arrangement's changes.
  const [result, setResult] = useState<ScheduleLinesRefresh | null>(null);

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setResult(null);
  };

  const refresh = () =>
    dispatch(
      reqToRefreshInvoiceScheduleLines({
        data: { id: schedule.id },
        onSuccess: (refreshed: ScheduleLinesRefresh) => {
          setResult(refreshed);
          const counts = refreshChangeCounts(refreshed.changes);
          notify(
            counts.updated
              ? `${counts.updated} ${counts.updated === 1 ? "line" : "lines"} repriced`
              : "Nothing changed — these prices are already current",
            { type: "success" },
          );
          onRefreshed?.(refreshed);
        },
        onFailure: (error: any) =>
          notify(scheduleErrorMessage(error, "Couldn't update those prices"), { type: "error" }),
      }),
    );

  const counts = result ? refreshChangeCounts(result.changes) : null;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {result ? "What changed" : "Update prices from your catalogue"}
          </DialogTitle>
          <DialogDescription>
            {result
              ? "Every invoice this schedule raises from now on uses the prices below."
              : `${schedule.name} bills the prices that were set when it was saved. This replaces them with today's catalogue prices and tax rates.`}
          </DialogDescription>
        </DialogHeader>

        {!result && (
          <div className="flex flex-col gap-3">
            <Alert>
              <AlertTitle>This changes what the client is charged</AlertTitle>
              <AlertDescription>
                It affects future invoices only — nothing already billed is touched, and
                there is no undo. You&apos;ll see exactly what moved before you leave this
                box.
              </AlertDescription>
            </Alert>
            <p className="text-sm text-muted-foreground">
              Lines typed by hand, and lines whose product is no longer active, keep the
              price they have. Those are listed too, with the reason.
            </p>
          </div>
        )}

        {result && (
          <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant={counts?.updated ? "warning" : "outline"}>
                {counts?.updated ?? 0} repriced
              </Badge>
              <Badge variant="outline">{counts?.unchanged ?? 0} already current</Badge>
              {/* Only drawn when there are any: a zero here would read as a problem. */}
              {!!counts?.skipped && <Badge variant="secondary">{counts.skipped} left alone</Badge>}
            </div>

            {result.changes.length ? (
              <ChangeTable changes={result.changes} currency={result.schedule.currency} />
            ) : (
              <p className="text-sm text-muted-foreground">
                This schedule has no lines linked to catalogue items, so there was nothing to
                update.
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={() => close(false)}>Done</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => close(false)} disabled={isRefreshing}>
                Leave the prices as they are
              </Button>
              <Button onClick={refresh} disabled={isRefreshing}>
                {isRefreshing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="size-4" aria-hidden />
                )}
                Take today&apos;s prices
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
