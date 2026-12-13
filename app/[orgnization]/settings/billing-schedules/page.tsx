"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CalendarClock, Loader2, Plus } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetInvoiceSchedules } from "@/lib/store/slices/invoiceSchedulesSlice";
import {
  SCHEDULE_FREQUENCY_LABEL,
  SCHEDULE_STATUS_FILTERS,
  type ScheduleFrequency,
  type ScheduleStatusFilter,
} from "@/lib/invoice-schedules/types";
import {
  buildOrgRoute,
  invoiceScheduleRoute,
  pageRoutes,
} from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { ScheduleActions } from "@/components/billing/schedule-actions";
import {
  ScheduleAutoSendBadge,
  ScheduleStatusBadge,
} from "@/components/billing/schedule-status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// Every standing billing arrangement the organization has, in one list.
//
// The column that matters most is "Next bill": these arrangements raise invoices with
// nobody present, so the question a person comes here with is almost always "what is about
// to go out, and to whom". A paused row is drawn plainly as not billing, because an
// arrangement nobody noticed stopping is this feature's quiet failure.
//
// Reading rides on `invoices.view` and changing anything on `invoices.create`, with no key
// of its own: arranging for a client to be billed every month IS invoice creation, and a
// separate weaker key would be a way around it.

const PER_PAGE = 25;

export default function InvoiceSchedulesPage() {
  const { can } = useAuth();
  if (!can("invoices.view")) {
    return <NoAccess title="Recurring invoices" area="billing and invoices" module="invoices" />;
  }
  return <InvoiceSchedulesWorkspace />;
}

function InvoiceSchedulesWorkspace() {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const { can } = useAuth();
  const { formatDate } = useDateFormat();

  const canManage = can("invoices.create");

  const { schedules, pagination, isLoading, error } = useAppSelector(
    (state) => state.invoiceSchedules,
  );

  const [status, setStatus] = useState<ScheduleStatusFilter>("all");
  const [frequency, setFrequency] = useState<"all" | ScheduleFrequency>("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    dispatch(
      reqToGetInvoiceSchedules({
        data: {
          page,
          limit: PER_PAGE,
          ...(status === "all" ? {} : { status }),
          ...(frequency === "all" ? {} : { frequency }),
        },
      }),
    );
  }, [dispatch, page, status, frequency]);

  const refresh = () =>
    dispatch(
      reqToGetInvoiceSchedules({
        data: {
          page,
          limit: PER_PAGE,
          ...(status === "all" ? {} : { status }),
          ...(frequency === "all" ? {} : { frequency }),
        },
      }),
    );

  const totalPages = pagination?.totalPages ?? 1;

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Recurring invoices</h1>
          <p className="text-sm text-muted-foreground">
            Arrangements that bill a client on their own, on a rhythm you set. Each one
            raises a real invoice on its date, whether or not anybody is here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={status}
            onValueChange={(next) => {
              setStatus(next as ScheduleStatusFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SCHEDULE_STATUS_FILTERS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={frequency}
            onValueChange={(next) => {
              setFrequency(next as "all" | ScheduleFrequency);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any rhythm</SelectItem>
              {(Object.keys(SCHEDULE_FREQUENCY_LABEL) as ScheduleFrequency[]).map((option) => (
                <SelectItem key={option} value={option}>
                  {SCHEDULE_FREQUENCY_LABEL[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {canManage && (
            <Button asChild>
              <Link href={buildOrgRoute(orgSlug, pageRoutes.invoiceScheduleNew)}>
                <Plus className="mr-1 size-4" aria-hidden />
                New recurring invoice
              </Link>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load your schedules</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Schedule</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>How often</TableHead>
                <TableHead>Next bill</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && !schedules.length && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                    <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden />
                    Loading…
                  </TableCell>
                </TableRow>
              )}

              {!isLoading && !schedules.length && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center">
                    <CalendarClock
                      className="mx-auto mb-2 size-6 text-muted-foreground"
                      aria-hidden
                    />
                    <p className="font-medium">
                      {status === "all" && frequency === "all"
                        ? "No recurring invoices yet"
                        : "Nothing matches that filter"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {status === "all" && frequency === "all"
                        ? "Set one up for a retainer or a subscription, and it bills on its own from then on."
                        : "Try a different filter."}
                    </p>
                  </TableCell>
                </TableRow>
              )}

              {schedules.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={buildOrgRoute(orgSlug, invoiceScheduleRoute(row.id))}
                        className="font-medium underline"
                      >
                        {row.name}
                      </Link>
                      <ScheduleStatusBadge status={row.status} />
                      {/* Whether it emails the client by itself belongs on the row, not
                          only on the detail page: it is the difference between a draft
                          waiting for somebody and a message already gone. */}
                      <ScheduleAutoSendBadge autoSend={row.autoSend} />
                    </div>
                    {row.occurrencesCount > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.occurrencesCount}{" "}
                        {row.occurrencesCount === 1 ? "invoice" : "invoices"} raised so far
                        {row.lastRunDate ? ` · last on ${formatDate(row.lastRunDate)}` : ""}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">
                    {row.client?.companyName ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {SCHEDULE_FREQUENCY_LABEL[row.frequency] ?? row.frequency}
                  </TableCell>
                  <TableCell className="text-sm">
                    {/* A date here on a paused or cancelled arrangement would be a lie:
                        the server keeps the field, but nothing will be billed on it. */}
                    {row.status === "active" && row.nextRunDate ? (
                      <span className="font-medium">{formatDate(row.nextRunDate)}</span>
                    ) : row.status === "paused" ? (
                      <span className="text-muted-foreground">Paused — not billing</span>
                    ) : row.status === "finished" ? (
                      <span className="text-muted-foreground">Finished</span>
                    ) : row.status === "cancelled" ? (
                      <span className="text-muted-foreground">Cancelled</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <ScheduleActions schedule={row} orgSlug={orgSlug} onChanged={refresh} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1 || isLoading}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            disabled={page >= totalPages || isLoading}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
