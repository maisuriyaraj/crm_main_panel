"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  clearActiveSchedule,
  reqToGetInvoiceSchedule,
} from "@/lib/store/slices/invoiceSchedulesSlice";
import { isScheduleEditable } from "@/lib/invoice-schedules/types";
import { buildOrgRoute, invoiceScheduleRoute } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { ScheduleForm } from "@/components/billing/schedule-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

// Editing a standing arrangement.
//
// An active or paused one can be changed: the terms of an ongoing arrangement genuinely do
// change, and the next invoice should carry the new ones. A finished or cancelled one
// cannot — its terms are the record of what was billed, and the server refuses, so this
// page says so rather than opening a form whose save would fail.
//
// Changes apply to invoices NOT YET raised. Anything already billed stays as it went out,
// which is said on the page because "I fixed the price" sounds like it fixes past invoices
// too.
export default function EditInvoiceSchedulePage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string; scheduleId: string }>();

  if (!can("invoices.create")) {
    return (
      <NoAccess title="Edit recurring invoice" area="billing and invoices" module="invoices" />
    );
  }

  return (
    <EditScheduleWorkspace
      scheduleId={params?.scheduleId ?? ""}
      orgSlug={params?.orgnization ?? ""}
    />
  );
}

function EditScheduleWorkspace({
  scheduleId,
  orgSlug,
}: {
  scheduleId: string;
  orgSlug: string;
}) {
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

  const back = (
    <Button variant="ghost" size="sm" className="w-fit" asChild>
      <Link href={buildOrgRoute(orgSlug, invoiceScheduleRoute(schedule.id))}>
        <ArrowLeft className="mr-1 size-4" aria-hidden />
        Back to the schedule
      </Link>
    </Button>
  );

  if (!isScheduleEditable(schedule.status)) {
    return (
      <div className="flex flex-col gap-4 p-6">
        {back}
        <Alert variant="warning">
          <AlertTitle>This schedule can&apos;t be changed</AlertTitle>
          <AlertDescription>
            {schedule.status === "cancelled"
              ? "It was cancelled, so its terms stay as the record of what was billed. Set up a new schedule to start billing again."
              : "It has reached its end date and finished. Set up a new schedule to start billing again."}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      {back}

      <div>
        <h1 className="text-2xl font-semibold">Edit {schedule.name}</h1>
        <p className="text-sm text-muted-foreground">
          {schedule.occurrencesCount > 0
            ? `This has already raised ${schedule.occurrencesCount} ${
                schedule.occurrencesCount === 1 ? "invoice" : "invoices"
              }. Changes apply to the ones still to come — what has been billed stays as it went out.`
            : "It hasn't billed anything yet, so changes here apply to every invoice it raises."}
        </p>
      </div>

      <ScheduleForm schedule={schedule} orgSlug={orgSlug} />
    </div>
  );
}
