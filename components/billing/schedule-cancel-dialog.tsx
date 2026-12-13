"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToCancelInvoiceSchedule } from "@/lib/store/slices/invoiceSchedulesSlice";
import {
  scheduleErrorMessage,
  type InvoiceScheduleDetail,
  type InvoiceScheduleRow,
} from "@/lib/invoice-schedules/types";
import { mapCancelScheduleToApi } from "@/lib/invoice-schedules/mappers";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

// Stopping a standing arrangement for good.
//
// Cancelling and pausing both stop the billing, and the difference is one-way: a cancelled
// arrangement cannot be restarted, its terms can no longer be changed, and the only way
// back is to set up a new one. So the dialog's job is to make sure Pause was considered
// first — most people reaching for this want Pause.
//
// Invoices already raised are untouched, and that is said plainly: the fear that stopping
// an arrangement wipes out what a client already owes is the reason somebody leaves a
// broken schedule running.

export function ScheduleCancelDialog({
  schedule,
  open,
  onOpenChange,
  onCancelled,
}: {
  schedule: InvoiceScheduleDetail | InvoiceScheduleRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled?: () => void;
}) {
  const dispatch = useAppDispatch();
  const { isActing } = useAppSelector((state) => state.invoiceSchedules);
  const [reason, setReason] = useState("");

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setReason("");
  };

  const cancel = () =>
    dispatch(
      reqToCancelInvoiceSchedule({
        data: { id: schedule.id, values: mapCancelScheduleToApi(reason) },
        onSuccess: () => {
          notify(`${schedule.name} cancelled — it won't bill again`, { type: "success" });
          onCancelled?.();
          close(false);
        },
        onFailure: (error: any) =>
          notify(scheduleErrorMessage(error, "Couldn't cancel that schedule"), { type: "error" }),
      }),
    );

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop billing {schedule.name} for good?</DialogTitle>
          <DialogDescription>
            This can&apos;t be undone. A cancelled schedule can&apos;t be resumed or edited —
            starting again means setting up a new one.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <Alert>
            <AlertTitle>Pause instead if this might come back</AlertTitle>
            <AlertDescription>
              Pausing stops the billing too, keeps the terms, and can be resumed in one
              click. Cancel is for an arrangement that has genuinely ended.
            </AlertDescription>
          </Alert>

          <p className="text-sm text-muted-foreground">
            Invoices this schedule has already raised are not affected. Anything the client
            owes stays owed, and the record of what was billed stays as it is.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">Why it ended (optional)</Label>
            <Textarea
              id="cancel-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              placeholder="Contract ended, client moved to a different plan…"
              disabled={isActing}
            />
            <p className="text-xs text-muted-foreground">
              Kept with the schedule. Worth a line — in a year this is the only thing that
              explains why a client stopped being billed.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => close(false)} disabled={isActing}>
            Keep it
          </Button>
          <Button variant="destructive" onClick={cancel} disabled={isActing}>
            {isActing && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Cancel this schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
