"use client";

import { useState } from "react";
import Link from "next/link";
import { Pause, Play, RefreshCw } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToDeleteInvoiceSchedule,
  reqToPauseInvoiceSchedule,
  reqToResumeInvoiceSchedule,
} from "@/lib/store/slices/invoiceSchedulesSlice";
import {
  isScheduleCancellable,
  isScheduleDeletable,
  isScheduleEditable,
  isSchedulePausable,
  isScheduleRefreshable,
  isScheduleResumable,
  scheduleErrorMessage,
  type InvoiceScheduleDetail,
  type InvoiceScheduleRow,
  type ScheduleLinesRefresh,
} from "@/lib/invoice-schedules/types";
import { buildOrgRoute, invoiceScheduleEditRoute } from "@/lib/constants";

import { ScheduleCancelDialog } from "@/components/billing/schedule-cancel-dialog";
import { ScheduleRefreshDialog } from "@/components/billing/schedule-refresh-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Everything you can do to a standing arrangement, in one component, so the list row and
// the arrangement's own page can never offer different buttons or different rules.
//
// **There is no `schedules.*` permission and that is deliberate.** Setting up an
// arrangement that raises invoices on its own IS invoice creation — a weaker key for it
// would be a way around `invoices.create`, letting somebody who may not bill a client
// arrange for them to be billed every month forever. So everything that changes an
// arrangement rides on `invoices.create`, exactly as the server checks it.
//
// Read-only visitors still see the arrangement and its state; the buttons are drawn
// disabled with the reason, rather than hidden, so somebody who finds a client's billing
// stopped knows there is an action and who can take it.

function DisabledWithReason({ label, reason }: { label: string; reason: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button size="sm" variant="outline" disabled aria-label={`${label} — ${reason}`}>
              {label}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

const NEEDS_CREATE = 'Needs the "Create invoices" permission — a schedule raises real invoices';

export function ScheduleActions({
  schedule,
  orgSlug,
  onChanged,
  // The list keeps a tight row of buttons; the arrangement's own page has room for the
  // edit link, which would be noise in a table.
  showEdit = false,
}: {
  schedule: InvoiceScheduleRow | InvoiceScheduleDetail;
  orgSlug: string;
  onChanged?: () => void;
  showEdit?: boolean;
}) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const { isActing } = useAppSelector((state) => state.invoiceSchedules);

  const [refreshOpen, setRefreshOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const canManage = can("invoices.create");

  const pause = () =>
    dispatch(
      reqToPauseInvoiceSchedule({
        data: { id: schedule.id },
        onSuccess: () => {
          notify(`${schedule.name} paused — nothing will be billed until you resume it`, {
            type: "success",
          });
          onChanged?.();
        },
        onFailure: (error: any) =>
          notify(scheduleErrorMessage(error, "Couldn't pause that schedule"), { type: "error" }),
      }),
    );

  const resume = () =>
    dispatch(
      reqToResumeInvoiceSchedule({
        data: { id: schedule.id },
        onSuccess: (resumed: InvoiceScheduleDetail) => {
          notify(
            resumed.nextRunDate
              ? `${schedule.name} resumed — next invoice on ${resumed.nextRunDate}`
              : `${schedule.name} resumed`,
            { type: "success" },
          );
          onChanged?.();
        },
        onFailure: (error: any) =>
          notify(scheduleErrorMessage(error, "Couldn't resume that schedule"), { type: "error" }),
      }),
    );

  const remove = () =>
    dispatch(
      reqToDeleteInvoiceSchedule({
        data: { id: schedule.id },
        onSuccess: () => {
          notify(`${schedule.name} deleted`, { type: "success" });
          onChanged?.();
        },
        onFailure: (error: any) =>
          notify(scheduleErrorMessage(error, "Couldn't delete that schedule"), { type: "error" }),
      }),
    );

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {showEdit && isScheduleEditable(schedule.status) && canManage && (
        <Button variant="outline" size="sm" asChild>
          <Link href={buildOrgRoute(orgSlug, invoiceScheduleEditRoute(schedule.id))}>Edit</Link>
        </Button>
      )}

      {isSchedulePausable(schedule.status) &&
        (canManage ? (
          <Button variant="outline" size="sm" onClick={pause} disabled={isActing}>
            <Pause className="size-4" aria-hidden />
            Pause
          </Button>
        ) : (
          <DisabledWithReason label="Pause" reason={NEEDS_CREATE} />
        ))}

      {isScheduleResumable(schedule.status) &&
        (canManage ? (
          // Resuming bills from today, never for the cycles missed while paused. Said on
          // the button's own confirm rather than only in a toast afterwards, because
          // somebody resuming a long-paused arrangement often expects the back cycles.
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="sm" disabled={isActing}>
                <Play className="size-4" aria-hidden />
                Resume
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Start billing this again?</AlertDialogTitle>
                <AlertDialogDescription>
                  It picks up from the next date due from today. The cycles that passed
                  while it was paused are not billed — if the client owes for that time,
                  raise those invoices yourself.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Leave it paused</AlertDialogCancel>
                <AlertDialogAction onClick={resume}>Resume</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <DisabledWithReason label="Resume" reason={NEEDS_CREATE} />
        ))}

      {isScheduleRefreshable(schedule.status) &&
        (canManage ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => setRefreshOpen(true)}>
              <RefreshCw className="size-4" aria-hidden />
              Update prices
            </Button>
            <ScheduleRefreshDialog
              schedule={schedule}
              open={refreshOpen}
              onOpenChange={setRefreshOpen}
              onRefreshed={(_result: ScheduleLinesRefresh) => onChanged?.()}
            />
          </>
        ) : (
          <DisabledWithReason label="Update prices" reason={NEEDS_CREATE} />
        ))}

      {isScheduleCancellable(schedule.status) &&
        (canManage ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>
              Cancel
            </Button>
            <ScheduleCancelDialog
              schedule={schedule}
              open={cancelOpen}
              onOpenChange={setCancelOpen}
              onCancelled={() => onChanged?.()}
            />
          </>
        ) : (
          <DisabledWithReason label="Cancel" reason={NEEDS_CREATE} />
        ))}

      {isScheduleDeletable(schedule) && canManage && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="sm" disabled={isActing}>
              Delete
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this schedule?</AlertDialogTitle>
              <AlertDialogDescription>
                It has never raised an invoice, so there is nothing to keep a record of.
                Invoices are never deleted with a schedule — but this one has none.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
