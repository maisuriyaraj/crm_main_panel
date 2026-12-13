"use client";

import { PauseCircle, Send, TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  scheduleStatusLabel,
  scheduleStatusVariant,
  type InvoiceSchedule,
} from "@/lib/invoice-schedules/types";
import type { SchedulePauseExplanation } from "@/lib/invoice-schedules/history";
import { Badge } from "@/components/ui/badge";

// One badge for every place an arrangement's state is shown, so the list and the detail
// cannot word or colour the same state two ways.
//
// It takes the raw status string rather than the union, and looks the label up through a
// helper that falls back to the value itself: a status added on the server then shows as
// its own name instead of an empty badge.
export function ScheduleStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <Badge variant={scheduleStatusVariant(status)} className={cn("whitespace-nowrap", className)}>
      {scheduleStatusLabel(status)}
    </Badge>
  );
}

// **A pause a person chose and a pause the worker gave up on look identical in the status
// column, and they are not the same news at all.** One was a decision; the other is
// billing that has silently stopped and will stay stopped until somebody fixes it.
//
// So a system pause gets its own badge beside the status. Drawn only when there is real
// evidence of one — the worker's own notice — never inferred from the status alone, because
// guessing would label a deliberate pause as a fault.
export function ScheduleAutoPausedBadge({
  schedule,
  explanation,
  className,
}: {
  schedule: Pick<InvoiceSchedule, "status">;
  explanation: SchedulePauseExplanation | null;
  className?: string;
}) {
  if (schedule.status !== "paused" || !explanation) return null;

  const count = explanation.consecutiveFailures;
  return (
    <Badge
      variant="destructive"
      className={cn("inline-flex items-center gap-1 whitespace-nowrap", className)}
      title={explanation.message ?? undefined}
    >
      <TriangleAlert className="size-3" aria-hidden />
      {explanation.reason === "client_inactive"
        ? "Stopped: client archived"
        : count
          ? `Stopped after ${count} failures`
          : "Stopped by the system"}
    </Badge>
  );
}

// Whether each raised invoice goes out by itself. Worth its own indicator in the list: it
// is the difference between an arrangement that drafts invoices for somebody to check and
// one that emails clients with nobody present, and that is not something to discover.
export function ScheduleAutoSendBadge({
  autoSend,
  className,
}: {
  autoSend: boolean;
  className?: string;
}) {
  if (!autoSend) {
    return (
      <span
        className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground", className)}
        title="Each invoice is raised as a draft for somebody to check and send."
      >
        <PauseCircle className="size-3" aria-hidden />
        Draft only
      </span>
    );
  }
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-xs text-primary", className)}
      title="Each invoice is emailed to the client automatically. If you require approval on invoices, it waits for that first."
    >
      <Send className="size-3" aria-hidden />
      Sends itself
    </span>
  );
}
