"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Loader2, Receipt, Trash2 } from "lucide-react";
import { notify } from "@/lib/commonFunctions";

import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  openCreditNotePdf,
  reqToDeleteCreditNote,
  reqToGetCreditNotesForInvoice,
  reqToIssueCreditNote,
} from "@/lib/store/slices/creditNotesSlice";
import {
  CREDIT_NOTE_STATUS_LABEL,
  CREDIT_NOTE_STATUS_VARIANT,
  creditNoteErrorMessage,
  creditNoteReasonLabel,
  type CreditNoteRow,
} from "@/lib/credit-notes/types";
import { formatMinor } from "@/lib/invoices/types";
import { useDateFormat } from "@/hooks/useDateFormat";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// The credit notes raised against one invoice, on that invoice's own page.
//
// **Issuing is gated on its own permission.** `credit_notes.create` lets somebody
// write a draft; `credit_notes.issue` is what lets them commit it, because issuing
// gives money back and reduces a debt already billed. The two are deliberately
// separate on the server, so the button is hidden rather than left to be refused — a
// button that always fails is worse than no button.

export function InvoiceCreditNotes({
  invoiceId,
  onChanged,
}: {
  invoiceId: string;
  // Called after anything that changes what the invoice owes, so the page can re-read
  // it: the credited figure and the badge both come from the invoice, not from here.
  onChanged?: () => void;
}) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const { formatDate } = useDateFormat();
  const { forInvoice, isLoadingForInvoice, isActing } = useAppSelector((state) => state.creditNotes);

  const canIssue = can("credit_notes.issue");
  const canDraft = can("credit_notes.create");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    dispatch(reqToGetCreditNotesForInvoice({ data: { invoiceId } }));
  }, [dispatch, invoiceId]);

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
            )} has come off what this client owes.`,
            { type: "success" },
          );
          onChanged?.();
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
          onChanged?.();
        },
        onFailure: (failure: any) =>
          notify(creditNoteErrorMessage(failure, "Couldn't delete that credit note"), {
            type: "error",
          }),
      }),
    );

  if (isLoadingForInvoice && !forInvoice.length) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Credit notes</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden />
            Loading…
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!forInvoice.length) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Credit notes
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            against this invoice
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {forInvoice.map((row) => (
          <div
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Receipt className="size-4 text-muted-foreground" aria-hidden />
                <span className="font-medium">
                  {row.creditNoteNumber ?? "Draft (no number yet)"}
                </span>
                <Badge variant={CREDIT_NOTE_STATUS_VARIANT[row.status]}>
                  {CREDIT_NOTE_STATUS_LABEL[row.status]}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {formatMinor(row.totalMinor, row.currency)} · {creditNoteReasonLabel(row.reason)} ·{" "}
                {formatDate(row.issueDate)}
                {row.status === "draft" && " · credits nothing until it is issued"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => download(row)}
                disabled={downloadingId === row.id}
              >
                {downloadingId === row.id ? (
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                ) : (
                  <Download className="mr-2 size-4" aria-hidden />
                )}
                PDF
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
                        {formatMinor(row.totalMinor, row.currency)} comes off what this
                        client owes. An issued credit note can&apos;t be changed or
                        deleted — it is itself the correction.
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

              {/* Said rather than silently missing: somebody who drafted it should know
                  why they cannot finish it, and whom to ask. */}
              {row.status === "draft" && !canIssue && (
                <span className="text-xs text-muted-foreground">
                  Needs the &quot;Issue credit notes&quot; permission
                </span>
              )}

              {row.status === "draft" && canDraft && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isActing}
                      aria-label="Delete this draft credit note"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
                      <AlertDialogDescription>
                        It has no number and has credited nothing, so deleting it leaves
                        no gap and changes nothing the client owes.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep it</AlertDialogCancel>
                      <AlertDialogAction onClick={() => remove(row)}>Delete</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
