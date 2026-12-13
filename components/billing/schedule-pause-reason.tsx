"use client";

import { useEffect } from "react";
import { AlertTriangle, PauseCircle } from "lucide-react";

import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { useDateFormat } from "@/hooks/useDateFormat";
import { reqToGetNotifications } from "@/lib/store/slices/notificationsSlice";
import {
  explainSchedulePause,
  findSchedulePauseNotice,
  pauseAdvice,
  pauseHeadline,
} from "@/lib/invoice-schedules/history";
import type { InvoiceScheduleDetail, InvoiceScheduleRow } from "@/lib/invoice-schedules/types";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";

// Why a paused arrangement is paused.
//
// A person pausing one and the worker giving up on one both leave the same word on the
// screen — "Paused" — and the difference is the only thing that matters: one was somebody's
// decision, the other is a client not being billed and nobody knowing. A status badge alone
// is the exact failure this panel is built to avoid, so when there is a real reason it is
// printed here, in the worker's own words.
//
// **Every sentence below comes from the server.** The headline counts the real failures,
// the message is the refusal the worker recorded, and the code is the code it recorded. The
// only thing written here is the advice, which is keyed off that code. If there is no
// evidence, this says there is none and who to ask — a plausible-sounding guess about why a
// client stopped being billed would be worse than an admission.

export function SchedulePauseReason({
  schedule,
}: {
  schedule: InvoiceScheduleDetail | InvoiceScheduleRow;
}) {
  const dispatch = useAppDispatch();
  const { formatDateTime } = useDateFormat();
  const { items, isLoaded } = useAppSelector((state) => state.notifications);

  // The pause notice lives in the notification feed, which a screen reached by direct
  // link may not have loaded yet.
  useEffect(() => {
    if (!isLoaded) dispatch(reqToGetNotifications({ data: { limit: 50 } }));
  }, [dispatch, isLoaded]);

  if (schedule.status !== "paused") return null;

  const explanation = explainSchedulePause(findSchedulePauseNotice(items, schedule.id));

  // Paused with nothing to go on. Most often somebody pressed Pause, which needs no
  // explanation — but it can also be a system pause whose notice has been cleared, and
  // claiming it was a person would be inventing the one fact that matters.
  if (!explanation) {
    return (
      <Alert>
        <PauseCircle className="size-4" aria-hidden />
        <AlertTitle>This schedule is paused</AlertTitle>
        <AlertDescription>
          Nothing will be billed until it is resumed. We can&apos;t tell from here whether
          somebody paused it or it stopped itself after failing — if you didn&apos;t pause
          it, check with an administrator before resuming, so the same problem doesn&apos;t
          stop it again.
        </AlertDescription>
      </Alert>
    );
  }

  const advice = pauseAdvice(explanation);

  return (
    <Alert variant="destructive">
      <AlertTriangle className="size-4" aria-hidden />
      <AlertTitle>{pauseHeadline(explanation)}</AlertTitle>
      <AlertDescription>
        <div className="flex flex-col gap-2">
          {/* The real refusal, in the words the worker recorded. Printing a generic
              "something went wrong" here would hide which of several different problems
              actually stopped the billing. */}
          {explanation.message && (
            <p className="font-medium text-foreground">{explanation.message}</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {explanation.reasonCode && (
              // Shown as well as the message because this is the string somebody
              // searches for or quotes to support.
              <Badge variant="outline" className="font-mono text-[11px]">
                {explanation.reasonCode}
              </Badge>
            )}
            {explanation.consecutiveFailures !== null && (
              <Badge variant="outline">
                {explanation.consecutiveFailures} failed{" "}
                {explanation.consecutiveFailures === 1 ? "attempt" : "attempts"} in a row
              </Badge>
            )}
            {explanation.at && (
              <span className="text-xs">Stopped {formatDateTime(explanation.at)}</span>
            )}
          </div>

          {explanation.reason === "consecutive_failures" && (
            <p>
              It tried three times and gave up rather than keep failing quietly. No invoice
              was raised for those cycles, and they will not be billed retrospectively.
            </p>
          )}

          {advice && <p>{advice}</p>}
        </div>
      </AlertDescription>
    </Alert>
  );
}
