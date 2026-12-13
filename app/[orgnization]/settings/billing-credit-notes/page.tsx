"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Download, Loader2, Receipt } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  openCreditNotePdf,
  reqToDeleteCreditNote,
  reqToGetCreditNotes,
  reqToIssueCreditNote,
} from "@/lib/store/slices/creditNotesSlice";
import {
  CREDIT_NOTE_STATUS_FILTERS,
  CREDIT_NOTE_STATUS_LABEL,
  CREDIT_NOTE_STATUS_VARIANT,
  creditNoteErrorMessage,
  creditNoteReasonLabel,
  type CreditNoteRow,
  type CreditNoteStatusFilter,
} from "@/lib/credit-notes/types";
import { formatMinor } from "@/lib/invoices/types";
import { buildOrgRoute, invoiceRoute } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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

// SRS 7.6 (BI-X2): every credit note the organization has raised, in one list.
//
// Reading a credit note rides on `invoices.view`, not a key of its own: a credit note
// is part of the story of the invoice it credits, and a role that may read invoices
// has no reason to be shut out of their corrections. Issuing needs its own permission.
//
// A credit note is always raised from the invoice it credits, so there is no "new"
// button here — that would mean asking which invoice first, which is the invoice
// list's job. This screen is for finding, reading and issuing them.

const PER_PAGE = 25;

// The permission check sits in its own component so the workspace below — and every
// hook and request in it — never runs for somebody who may not read invoices. Checking
// inside the workspace would fire the list request first and show the refusal after.
export default function CreditNotesPage() {
  const { can } = useAuth();
  if (!can("invoices.view")) {
    return <NoAccess title="Credit notes" area="billing and invoices" module="invoices" />;
  }
  return <CreditNotesWorkspace />;
}

function CreditNotesWorkspace() {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const { can } = useAuth();
  const { formatDate } = useDateFormat();

  const canIssue = can("credit_notes.issue");
  const canDraft = can("credit_notes.create");

  const { creditNotes, pagination, summaries, isLoading, isActing, error } = useAppSelector(
    (state) => state.creditNotes,
  );

  const [status, setStatus] = useState<CreditNoteStatusFilter>("all");
  const [page, setPage] = useState(1);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    dispatch(
      reqToGetCreditNotes({
        data: { page, limit: PER_PAGE, ...(status === "all" ? {} : { status }) },
      }),
    );
  }, [dispatch, page, status]);

  const totalPages = pagination?.totalPages ?? 1;

  // Figures per currency, never one total: adding a dollar credit note to a rupee one
  // would give a number in no currency at all.
  const cards = summaries;

  const refresh = () =>
    dispatch(
      reqToGetCreditNotes({
        data: { page, limit: PER_PAGE, ...(status === "all" ? {} : { status }) },
      }),
    );

  const download = async (row: CreditNoteRow) => {
    setDownloadingId(row.id);
    try {
      await openCreditNotePdf(row.id);
    } catch (failure) {
      notify(creditNoteErrorMessage(failure, "The credit note PDF couldn't be opened"), {
        type: "error",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const issue = (row: CreditNoteRow) =>
    dispatch(
      reqToIssueCreditNote({
        data: { id: row.id },
        onSuccess: (issued) => {
          notify(
            `Credit note ${issued.creditNoteNumber ?? ""} issued. ${formatMinor(
              issued.totalMinor,
              issued.currency,
            )} has come off what the client owes.`,
            { type: "success" },
          );
          refresh();
        },
        onFailure: (failure: any) =>
          notify(creditNoteErrorMessage(failure, "Couldn't issue that credit note"), {
            type: "error",
          }),
      }),
    );

  const remove = (row: CreditNoteRow) =>
    dispatch(
      reqToDeleteCreditNote({
        data: { id: row.id },
        onSuccess: () => {
          notify("Draft credit note deleted", { type: "success" });
          refresh();
        },
        onFailure: (failure: any) =>
          notify(creditNoteErrorMessage(failure, "Couldn't delete that credit note"), {
            type: "error",
          }),
      }),
    );

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Credit notes</h1>
          <p className="text-sm text-muted-foreground">
            What you have credited back against invoices you had already sent.
          </p>
        </div>
        <Select
          value={status}
          onValueChange={(next) => {
            setStatus(next as CreditNoteStatusFilter);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CREDIT_NOTE_STATUS_FILTERS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load your credit notes</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* One row of figures per currency, side by side and never added together. An
          organization that only bills in one currency simply sees one row. */}
      {cards.map((totals) => (
        <div key={totals.currency} className="flex flex-wrap items-center gap-4 text-sm">
          {cards.length > 1 && <span className="font-medium">{totals.currency}</span>}
          <span>
            <span className="text-muted-foreground">Credited back: </span>
            <span className="font-semibold tabular-nums">
              {formatMinor(totals.creditedMinor, totals.currency)}
            </span>
            <span className="text-muted-foreground"> across {totals.counts.issued} issued</span>
          </span>
          {totals.counts.draft > 0 && (
            <span className="text-muted-foreground">
              Plus {totals.counts.draft === 1 ? "1 draft" : `${totals.counts.draft} drafts`} worth{" "}
              {formatMinor(totals.draftMinor, totals.currency)}, which credits nothing yet.
            </span>
          )}
        </div>
      ))}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Credit note</TableHead>
                <TableHead>Against</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Why</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && !creditNotes.length && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden />
                    Loading…
                  </TableCell>
                </TableRow>
              )}

              {!isLoading && !creditNotes.length && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center">
                    <Receipt className="mx-auto mb-2 size-6 text-muted-foreground" aria-hidden />
                    <p className="font-medium">
                      {status === "all"
                        ? "No credit notes yet"
                        : `No ${status} credit notes`}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {status === "all"
                        ? "You raise one from an invoice you have already sent, when you need to give some of it back."
                        : "Try a different filter."}
                    </p>
                  </TableCell>
                </TableRow>
              )}

              {creditNotes.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {row.creditNoteNumber ?? "Draft"}
                      </span>
                      <Badge variant={CREDIT_NOTE_STATUS_VARIANT[row.status]}>
                        {CREDIT_NOTE_STATUS_LABEL[row.status]}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    {row.invoice ? (
                      <Link
                        href={buildOrgRoute(orgSlug, invoiceRoute(row.invoice.id))}
                        className="underline"
                      >
                        {row.invoice.invoiceNumber ?? "that invoice"}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">
                    {row.client?.companyName ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {creditNoteReasonLabel(row.reason)}
                  </TableCell>
                  <TableCell className="text-sm">{formatDate(row.issueDate)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMinor(row.totalMinor, row.currency)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => download(row)}
                        disabled={downloadingId === row.id}
                        aria-label={`Download ${row.creditNoteNumber ?? "this draft"} as a PDF`}
                      >
                        {downloadingId === row.id ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                        ) : (
                          <Download className="size-4" aria-hidden />
                        )}
                      </Button>

                      {row.status === "draft" && canIssue && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="sm" disabled={isActing}>
                              Issue
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Issue this credit note?</AlertDialogTitle>
                              <AlertDialogDescription>
                                It takes the next credit note number and{" "}
                                {formatMinor(row.totalMinor, row.currency)} comes off what{" "}
                                {row.client?.companyName ?? "the client"} owes. An issued
                                credit note can&apos;t be changed or deleted.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => issue(row)}>
                                Issue it
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}

                      {/* A drafter who cannot issue is told why, not left looking for
                          a button that was never drawn. */}
                      {row.status === "draft" && !canIssue && (
                        <span className="text-xs text-muted-foreground">
                          Needs &quot;Issue credit notes&quot;
                        </span>
                      )}

                      {row.status === "draft" && canDraft && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="sm" disabled={isActing}>
                              Delete
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
                              <AlertDialogDescription>
                                It has no number and has credited nothing, so deleting it
                                leaves no gap and changes nothing the client owes.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Keep it</AlertDialogCancel>
                              <AlertDialogAction onClick={() => remove(row)}>
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {page} of {totalPages}
            {pagination ? ` · ${pagination.total} in total` : ""}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
