"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  CircleAlert,
  Copy,
  Download,
  Hash,
  Loader2,
  Pencil,
  Printer,
  ReceiptText,
  Send,
  Stamp,
  Trash2,
  Wallet,
} from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  clearActiveInvoice,
  openInvoicePdf,
  openInvoiceReceipt,
  printInvoicePdf,
  reqToApproveInvoice,
  reqToAssignInvoiceNumber,
  reqToDeleteInvoice,
  reqToDuplicateInvoice,
  reqToGetInvoice,
  reqToRecordInvoicePayment,
  reqToSubmitInvoice,
  reqToVoidInvoice,
  type RecordPaymentInput,
} from "@/lib/store/slices/invoicesSlice";
import { totalsFromInvoice } from "@/lib/invoices/mappers";
import {
  PAYMENT_METHOD_LABEL,
  creditLimitRefusalOf,
  daysOverdue,
  formatMinor,
  formatQuantity,
  invoiceErrorMessage,
  isCreditLimitRefusal,
  lineTaxLabel,
  type CreditLimitRefusal,
  type InvoiceDetail,
} from "@/lib/invoices/types";
import { PRODUCT_UNIT_SHORT } from "@/lib/products/types";
import { addressLines } from "@/lib/clients/types";
import { buildOrgRoute, invoiceDetailRoute, invoiceEditRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { CreditLimitWarning } from "@/components/billing/credit-limit-warning";
import { InvoiceAttachments } from "@/components/billing/invoice-attachments";
import { InvoicePaymentDialog } from "@/components/billing/invoice-payment-dialog";
import { amountStillOwed, CreditedNote } from "@/components/billing/invoice-credit-note";
import { CreditNoteDialog } from "@/components/billing/credit-note-dialog";
import { InvoiceCreditNotes } from "@/components/billing/invoice-credit-notes";
import { InvoiceEinvoice } from "@/components/billing/invoice-einvoice";
// SRS 7.5 (BI-P4 to BI-P6). Each draws nothing when it has nothing to say, so an
// invoice that was paid on time with no online link looks exactly as it did before.
import { InvoicePaymentLinks } from "@/components/billing/invoice-payment-links";
import { InvoiceLateFees } from "@/components/billing/invoice-late-fees";
import { InvoiceReminders } from "@/components/billing/invoice-reminders";
import { InvoiceStatusBadge, PartlyPaidNote, ViewedBadge } from "@/components/billing/invoice-status-badge";
import { InvoiceTotals } from "@/components/billing/invoice-totals";
import { InvoiceVersionHistory } from "@/components/billing/invoice-version-history";
import { InvoiceVoidDialog } from "@/components/billing/invoice-void-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// One invoice, and everything that can be done to it (SRS 7.3). Which buttons
// appear is the API's answer, not this page's guess: the detail read says what
// may be done next, worked out in one place, so a button is never offered that
// the API would refuse.
export default function InvoiceDetailPage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string; invoiceId: string }>();

  if (!can("invoices.view")) {
    return <NoAccess title="Invoice" area="billing and invoices" module="invoices" />;
  }

  return <InvoiceWorkspace invoiceId={params?.invoiceId ?? ""} orgSlug={params?.orgnization ?? ""} />;
}

function InvoiceWorkspace({ invoiceId, orgSlug }: { invoiceId: string; orgSlug: string }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { can } = useAuth();
  const { formatDate, formatDateTime } = useDateFormat();
  const { activeInvoice, isLoadingOne, isActing, error } = useAppSelector((state) => state.invoices);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [overLimit, setOverLimit] = useState<{ refusal: CreditLimitRefusal; action: "submit" | "approve" } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [receipting, setReceipting] = useState(false);
  const [creditDialogOpen, setCreditDialogOpen] = useState(false);

  // Re-read the invoice after a credit note is issued or deleted: the credited figure,
  // what is still owed and the badge are all the invoice's own, worked out by the
  // server, so the only correct way to refresh them is to ask for the invoice again.
  const reloadInvoice = () => {
    if (invoiceId) dispatch(reqToGetInvoice({ data: { id: invoiceId } }));
  };

  useEffect(() => {
    if (invoiceId) dispatch(reqToGetInvoice({ data: { id: invoiceId } }));
    // Dropped on the way out, so the next invoice never opens showing this
    // one's figures for a frame.
    return () => {
      dispatch(clearActiveInvoice());
    };
  }, [dispatch, invoiceId]);

  const invoice = activeInvoice?.id === invoiceId ? activeInvoice : null;

  if (isLoadingOne && !invoice) {
    return (
      <div className="space-y-3 p-6">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="p-6">
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t open that invoice</AlertTitle>
          <AlertDescription>{error ?? "It may have been removed while this page was open."}</AlertDescription>
        </Alert>
        <Button variant="ghost" className="mt-3" asChild>
          <Link href={buildOrgRoute(orgSlug, pageRoutes.invoices)}>
            <ArrowLeft className="mr-2 size-4" aria-hidden />
            All invoices
          </Link>
        </Button>
      </div>
    );
  }

  const canUpdate = can("invoices.update");
  const canSend = can("invoices.send");
  const canApprove = can("invoices.approve");
  const canVoid = can("invoices.void");
  const canDelete = can("invoices.delete");
  const canRecordPayment = can("invoices.record_payment");
  const canCreate = can("invoices.create");
  // Drafting a credit note is its own permission, separate from issuing one.
  const canCreditNotes = can("credit_notes.create");

  const late = invoice.status === "overdue" ? daysOverdue(invoice.dueDate) : 0;

  // BI-C8's "Save & Send", from the detail rather than the form: an invoice that
  // was saved as a draft earlier is sent from here.
  const send = (action: "submit" | "approve", confirmOverLimit: boolean) => {
    const thunk = action === "submit" ? reqToSubmitInvoice : reqToApproveInvoice;
    dispatch(
      thunk({
        data: { id: invoice.id, confirmOverLimit },
        onSuccess: (result: InvoiceDetail) => {
          setOverLimit(null);
          notify(
            result.outcome?.sent
              ? result.client?.email
                ? `Sent to ${result.client.email}`
                : "Marked as sent. This client has no email address, so nothing was emailed."
              : "Submitted for approval.",
            { type: "success" },
          );
        },
        onFailure: (failure: any) => {
          if (isCreditLimitRefusal(failure)) {
            const refusal = creditLimitRefusalOf(failure);
            if (refusal) {
              setOverLimit({ refusal, action });
              return;
            }
          }
          notify(invoiceErrorMessage(failure, "That didn't work"), { type: "error" });
        },
      }),
    );
  };

  const recordPayment = (values: RecordPaymentInput) => {
    dispatch(
      reqToRecordInvoicePayment({
        data: { id: invoice.id, values },
        onSuccess: (result) => {
          setPaymentOpen(false);
          notify(
            result.balanceMinor === 0
              ? "Payment recorded. This invoice is now paid in full."
              : `Payment recorded. ${formatMinor(result.balanceMinor, result.currency)} still owed.`,
            { type: "success" },
          );
        },
        onFailure: (failure: any) => notify(invoiceErrorMessage(failure, "Couldn't record that payment"), { type: "error" }),
      }),
    );
  };

  const voidInvoice = (reason: string) => {
    dispatch(
      reqToVoidInvoice({
        data: { id: invoice.id, reason },
        onSuccess: () => {
          setVoidOpen(false);
          notify("Invoice voided. It is kept with its number so your numbering stays whole.", { type: "success" });
        },
        onFailure: (failure: any) => notify(invoiceErrorMessage(failure, "Couldn't void that invoice"), { type: "error" }),
      }),
    );
  };

  const assignNumber = () => {
    dispatch(
      reqToAssignInvoiceNumber({
        data: { id: invoice.id },
        onSuccess: (result) => notify(`This invoice is now ${result.invoiceNumber}.`, { type: "success" }),
        onFailure: (failure: any) => notify(invoiceErrorMessage(failure, "Couldn't take a number"), { type: "error" }),
      }),
    );
  };

  const deleteDraft = () => {
    dispatch(
      reqToDeleteInvoice({
        data: { id: invoice.id },
        onSuccess: () => {
          notify("Draft deleted.", { type: "success" });
          router.push(buildOrgRoute(orgSlug, pageRoutes.invoices));
        },
        onFailure: (failure: any) => notify(invoiceErrorMessage(failure, "Couldn't delete that draft"), { type: "error" }),
      }),
    );
  };

  const downloadPdf = async () => {
    setDownloading(true);
    try {
      await openInvoicePdf(invoice.id);
    } catch (failure) {
      notify(invoiceErrorMessage(failure, "The PDF couldn't be opened"), { type: "error" });
    } finally {
      setDownloading(false);
    }
  };

  // Opens the same signed PDF in a tab and lets the browser print it.
  const printPdf = async () => {
    setPrinting(true);
    try {
      await printInvoicePdf(invoice.id);
    } catch (failure) {
      notify(invoiceErrorMessage(failure, "The PDF couldn't be opened for printing"), { type: "error" });
    } finally {
      setPrinting(false);
    }
  };

  const openReceipt = async () => {
    setReceipting(true);
    try {
      await openInvoiceReceipt(invoice.id);
    } catch (failure) {
      notify(invoiceErrorMessage(failure, "The receipt couldn't be opened"), { type: "error" });
    } finally {
      setReceipting(false);
    }
  };

  // The copy is a new unnumbered draft, so the only useful next step is to open
  // it: staying here would leave the user looking at the invoice they copied.
  const duplicate = () => {
    dispatch(
      reqToDuplicateInvoice({
        data: { id: invoice.id },
        onSuccess: (copy: InvoiceDetail) => {
          notify("A new draft has been created from this invoice.", { type: "success" });
          router.push(buildOrgRoute(orgSlug, invoiceDetailRoute(copy.id)));
        },
        onFailure: (failure: any) =>
          notify(invoiceErrorMessage(failure, "Couldn't duplicate that invoice"), { type: "error" }),
      }),
    );
  };

  const blocking = invoice.warnings.filter((warning) => warning.blocking);

  // What is left to credit. Only an invoice the client is holding can be credited at
  // all, and only up to its total less whatever has already been credited — the server
  // refuses anything beyond that, so the button follows the same rule.
  const creditableStatus =
    invoice.status === "sent" || invoice.status === "paid" || invoice.status === "overdue";
  const creditableMinor = creditableStatus
    ? Math.max(0, invoice.totalMinor - invoice.creditedMinor)
    : 0;

  return (
    <div className="flex flex-col gap-4 p-6">
      {/* Heading */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{invoice.invoiceNumber ?? "Draft invoice"}</h1>
            {/* The server's own badge status, which may be "Partly paid" or
                "Credited" — neither of which is a stored status. Drawing
                `invoice.status` here would say "Sent" where the list says
                "Credited" about the same invoice. */}
            <InvoiceStatusBadge status={invoice.displayStatus} />
            <ViewedBadge invoice={invoice} />
            {invoice.version > 1 && (
              <span className="text-xs text-muted-foreground">Revision {invoice.version}</span>
            )}
          </div>
          {/* The badge here shows the stored status, so a part-paid invoice reads
              "Sent" or "Overdue" — both true, but neither says money has come in.
              The list says so beside the total; without this the detail screen was
              the one place that didn't. */}
          <PartlyPaidNote invoice={invoice} className="mt-1" />
          {/* What credit notes have taken off, when any have. Shown beside the
              payment note rather than instead of it: an invoice can be part paid
              and part credited at once, and both facts matter. */}
          <CreditedNote invoice={invoice} className="mt-1" />
          <p className="text-sm text-muted-foreground">
            {invoice.client ? (
              <>
                For{" "}
                {invoice.client.path ? (
                  <Link href={buildOrgRoute(orgSlug, invoice.client.path)} className="underline">
                    {invoice.client.companyName}
                  </Link>
                ) : (
                  invoice.client.companyName
                )}{" "}
                · issued {formatDate(invoice.issueDate)} · due {formatDate(invoice.dueDate)}
              </>
            ) : (
              <>Issued {formatDate(invoice.issueDate)}</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href={buildOrgRoute(orgSlug, pageRoutes.invoices)}>
              <ArrowLeft className="mr-2 size-4" aria-hidden />
              All invoices
            </Link>
          </Button>

          {invoice.actions.downloadPdf && (
            <Button variant="outline" onClick={downloadPdf} disabled={downloading}>
              {downloading ? (
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
              ) : (
                <Download className="mr-2 size-4" aria-hidden />
              )}
              Download PDF
            </Button>
          )}

          {/* The same signed PDF, opened in a tab for the browser's print dialog.
              No separate print pipeline exists or is needed. */}
          {invoice.actions.downloadPdf && (
            <Button variant="outline" onClick={printPdf} disabled={printing}>
              {printing ? (
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
              ) : (
                <Printer className="mr-2 size-4" aria-hidden />
              )}
              Print
            </Button>
          )}

          {/* Only a paid invoice has a receipt. Drawn per request, so there is no
              signed link and nothing stored. */}
          {invoice.actions.convertToReceipt && (
            <Button variant="outline" onClick={openReceipt} disabled={receipting}>
              {receipting ? (
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
              ) : (
                <ReceiptText className="mr-2 size-4" aria-hidden />
              )}
              Convert to receipt
            </Button>
          )}

          {canUpdate && invoice.actions.edit && (
            <Button variant="outline" asChild>
              <Link href={buildOrgRoute(orgSlug, invoiceEditRoute(invoice.id))}>
                <Pencil className="mr-2 size-4" aria-hidden />
                Edit
              </Link>
            </Button>
          )}

          {/* Creating an invoice, so it needs `invoices.create` rather than update.
              Navigates to the new draft, which is the only way to see it. */}
          {canCreate && invoice.actions.duplicate && (
            <Button variant="outline" onClick={duplicate} disabled={isActing}>
              <Copy className="mr-2 size-4" aria-hidden />
              Duplicate
            </Button>
          )}

          {canUpdate && invoice.actions.assignNumber && (
            <Button variant="outline" onClick={assignNumber} disabled={isActing}>
              <Hash className="mr-2 size-4" aria-hidden />
              Take a number now
            </Button>
          )}

          {canSend && invoice.actions.submit && (
            <Button onClick={() => send("submit", false)} disabled={isActing || invoice.readyToIssue === false}>
              {invoice.requiresApproval ? (
                <Stamp className="mr-2 size-4" aria-hidden />
              ) : (
                <Send className="mr-2 size-4" aria-hidden />
              )}
              {invoice.requiresApproval ? "Submit for approval" : "Send to client"}
            </Button>
          )}

          {canApprove && invoice.actions.approve && (
            <Button onClick={() => send("approve", false)} disabled={isActing}>
              <Stamp className="mr-2 size-4" aria-hidden />
              Approve and send
            </Button>
          )}

          {canRecordPayment && invoice.actions.recordPayment && (
            <Button variant="outline" onClick={() => setPaymentOpen(true)}>
              <Wallet className="mr-2 size-4" aria-hidden />
              Record a payment
            </Button>
          )}

          {/* Only for an invoice the client is actually holding, and only while
              something is left to credit — crediting a draft is meaningless and the
              server refuses it, so no button is offered for one. */}
          {canCreditNotes && creditableMinor > 0 && (
            <Button variant="outline" onClick={() => setCreditDialogOpen(true)}>
              <ReceiptText className="mr-2 size-4" aria-hidden />
              Create credit note
            </Button>
          )}

          {canVoid && invoice.actions.void && (
            <Button variant="outline" onClick={() => setVoidOpen(true)}>
              <Ban className="mr-2 size-4" aria-hidden />
              Void
            </Button>
          )}

          {canDelete && invoice.actions.delete && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost">
                  <Trash2 className="mr-2 size-4" aria-hidden />
                  Delete draft
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
                  <AlertDialogDescription>
                    It has no invoice number yet, so deleting it leaves no gap in your numbering and nobody has seen
                    it. This can&apos;t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction onClick={deleteDraft}>Delete it</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {/* What is going on with this invoice, said once at the top. */}
      {invoice.status === "void" && (
        <Alert>
          <Ban className="size-4" aria-hidden />
          <AlertTitle>This invoice was voided</AlertTitle>
          <AlertDescription>
            {invoice.voidReason ? `Reason given: ${invoice.voidReason}. ` : ""}
            {invoice.voidedAt ? `Voided ${formatDateTime(invoice.voidedAt)}. ` : ""}
            It is kept with its number so your numbering stays whole. Raise a new invoice if this still needs billing.
          </AlertDescription>
        </Alert>
      )}

      {/* BI-C8's last rule: a paid invoice is locked, and the right tool for
          correcting one is a credit note — which is not built, so this says so
          rather than pointing at a screen that does not exist. */}
      {invoice.status === "paid" && !invoice.creditNotesAvailable && (
        <Alert>
          <AlertTitle>Paid and closed</AlertTitle>
          <AlertDescription>
            A paid invoice can&apos;t be changed. Correcting one needs a credit note, which isn&apos;t built in OrbitOps
            yet — so if something is wrong here, sort it with your client outside OrbitOps and raise a fresh invoice
            for anything still owed.
          </AlertDescription>
        </Alert>
      )}

      {invoice.status === "pending_approval" && (
        <Alert variant="warning">
          <Stamp className="size-4" aria-hidden />
          <AlertTitle>Waiting for approval</AlertTitle>
          <AlertDescription>
            {canApprove
              ? "You can approve it, which also sends it to the client."
              : "Someone with approval rights has to approve it before it goes to the client. Nothing has been emailed yet."}
          </AlertDescription>
        </Alert>
      )}

      {late > 0 && (
        <Alert variant="destructive">
          <CircleAlert className="size-4" aria-hidden />
          <AlertTitle>{late === 1 ? "1 day overdue" : `${late} days overdue`}</AlertTitle>
          <AlertDescription>
            {/* What is left once credit notes are off, not the stored balance: a
                credited invoice saying the full amount "is still owed" would be
                plainly wrong to anybody who had just credited it. */}
            {formatMinor(amountStillOwed(invoice), invoice.currency)} is still owed. Was due{" "}
            {formatDate(invoice.dueDate)}.
          </AlertDescription>
        </Alert>
      )}

      {/* A draft that cannot be sent yet says why here, rather than leaving
          somebody to find out from a greyed button. */}
      {invoice.status === "draft" && blocking.length > 0 && (
        <Alert variant="warning">
          <CircleAlert className="size-4" aria-hidden />
          <AlertTitle>This can&apos;t be sent yet</AlertTitle>
          <AlertDescription>
            {blocking.map((warning) => (
              <p key={warning.code}>{warning.message}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {invoice.creditLimitOverriddenAt && (
        <Alert variant="warning">
          <CircleAlert className="size-4" aria-hidden />
          <AlertTitle>Sent knowingly over the client&apos;s credit limit</AlertTitle>
          <AlertDescription>
            Somebody was warned that this took the client past their limit on{" "}
            {formatDateTime(invoice.creditLimitOverriddenAt)} and chose to go ahead. It is in the audit log.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          {/* The client as the invoice holds them. On a sent invoice these are
              the details copied onto it when it went out, which is why a later
              change to the client does not rewrite an invoice they are holding. */}
          {invoice.client && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Billed to</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                <p className="font-medium">{invoice.client.companyName}</p>
                {invoice.client.contactPerson && <p>{invoice.client.contactPerson}</p>}
                {addressLines(invoice.client.billingAddress).map((line) => (
                  <p key={line} className="text-muted-foreground">
                    {line}
                  </p>
                ))}
                {invoice.client.gstin && <p className="mt-1">GSTIN {invoice.client.gstin}</p>}
                {invoice.client.email && <p className="text-muted-foreground">{invoice.client.email}</p>}
                {invoice.client.status === "inactive" && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    This client is now inactive, so they can&apos;t be invoiced again — this invoice is unaffected.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">What was billed</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead>HSN/SAC</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Discount</TableHead>
                    <TableHead>Tax</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoice.lineItems.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-sm text-muted-foreground">
                        No lines on this invoice yet.
                      </TableCell>
                    </TableRow>
                  )}
                  {invoice.lineItems.map((line) => (
                    <TableRow key={line.id ?? `${line.description}-${line.sortOrder}`}>
                      <TableCell className="max-w-[260px]">
                        <p className="truncate">{line.description}</p>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{line.hsnSacCode ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatQuantity(line.quantity)} {PRODUCT_UNIT_SHORT[line.unit]}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMinor(line.rateMinor, invoice.currency)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {line.discountMinor ? formatMinor(line.discountMinor, invoice.currency) : "—"}
                      </TableCell>
                      <TableCell className="text-sm">{lineTaxLabel(line)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMinor(line.lineTotalMinor, invoice.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {(invoice.notes || invoice.terms) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Notes and terms</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {invoice.notes && (
                  <div>
                    <p className="text-xs text-muted-foreground">Notes</p>
                    <p className="whitespace-pre-wrap">{invoice.notes}</p>
                  </div>
                )}
                {invoice.terms && (
                  <div>
                    <p className="text-xs text-muted-foreground">Terms</p>
                    <p className="whitespace-pre-wrap">{invoice.terms}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Payments</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {invoice.payments.length === 0 ? (
                <p className="text-muted-foreground">
                  {invoice.sentAt
                    ? "Nothing recorded against this invoice yet."
                    : "This invoice hasn't been sent, so there is nothing to pay yet."}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {invoice.payments.map((payment) => (
                    <li key={payment.id} className="flex items-baseline justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p>
                          {formatMinor(payment.amountMinor, invoice.currency)} ·{" "}
                          {PAYMENT_METHOD_LABEL[payment.method]}
                          {payment.status === "reversed" ? " · reversed" : ""}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(payment.paidOn)}
                          {payment.reference ? ` · ${payment.reference}` : ""}
                          {payment.recordedBy ? ` · recorded by ${payment.recordedBy.fullName}` : ""}
                        </p>
                        {payment.note && <p className="text-xs text-muted-foreground">{payment.note}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {invoice.amountPaidMinor > 0 && (
                <>
                  <Separator />
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Paid so far</span>
                    <span className="tabular-nums">{formatMinor(invoice.amountPaidMinor, invoice.currency)}</span>
                  </div>
                  {/* BI-P6. `totalDueMinor` is the invoice less its receipts, less its
                      credit notes, plus its unwaived late fees — the figure the client
                      actually owes, and the one the client's own invoice page shows. The
                      fee line is spelled out beside it rather than folded in silently:
                      an amount larger than the invoice with no explanation reads as a
                      mistake. */}
                  {invoice.hasLateFees && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Late fees</span>
                      <span className="tabular-nums">
                        + {formatMinor(invoice.lateFeeMinor, invoice.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-medium">
                    <span>Still owed</span>
                    <span className="tabular-nums">{formatMinor(invoice.totalDueMinor, invoice.currency)}</span>
                  </div>
                </>
              )}

              {/* An invoice nobody has part paid still owes late fees, and the block
                  above only draws once a payment exists — so the fees get their own
                  line here when there is no payment history to hang them on. */}
              {invoice.amountPaidMinor === 0 && invoice.hasLateFees && (
                <>
                  <Separator />
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Late fees</span>
                    <span className="tabular-nums">+ {formatMinor(invoice.lateFeeMinor, invoice.currency)}</span>
                  </div>
                  <div className="flex justify-between font-medium">
                    <span>Still owed</span>
                    <span className="tabular-nums">{formatMinor(invoice.totalDueMinor, invoice.currency)}</span>
                  </div>
                </>
              )}

              {/* The one dead end left here. Online payment is built (BI-P4) and has
                  its own card below; reversing a recorded payment still has no route. */}
              <p className="text-xs text-muted-foreground">
                A payment written down here can&apos;t be reversed yet, so check the amount before saving it.
              </p>
            </CardContent>
          </Card>

          {/* BI-P4. Draws nothing when no gateway is on and no link was ever made, so
              an invoice that never used online payment looks exactly as it did. */}
          <InvoicePaymentLinks
            invoiceId={invoice.id}
            attempts={invoice.paymentAttempts}
            canCreate={canRecordPayment && invoice.actions.createPaymentLink}
            gatewayAvailable={invoice.paymentGatewayAvailable}
            onChanged={reloadInvoice}
          />

          {/* BI-P6. Draws nothing until a fee has actually been charged. */}
          <InvoiceLateFees
            invoiceId={invoice.id}
            lateFees={invoice.lateFees}
            chargedMinor={invoice.chargedMinor}
            currency={invoice.currency}
            canWaive={canRecordPayment}
            onChanged={reloadInvoice}
          />

          {/* BI-P5. Draws nothing until a reminder has actually gone out. */}
          <InvoiceReminders reminders={invoice.reminders} />

          {/* Draws nothing at all until this invoice has a credit note, so an
              invoice that has never been credited looks exactly as it did. */}
          <InvoiceCreditNotes invoiceId={invoice.id} onChanged={reloadInvoice} />

          {/* BI-X6. Draws nothing at all unless this organization registers its
              invoices on the Indian GST portal. */}
          <InvoiceEinvoice invoiceId={invoice.id} canSubmit={canSend} />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Attached files</CardTitle>
            </CardHeader>
            <CardContent>
              <InvoiceAttachments
                invoiceId={invoice.id}
                attachments={invoice.attachments}
                canAttach={invoice.actions.attachFiles}
                canManage={canUpdate}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Change history</CardTitle>
            </CardHeader>
            <CardContent>
              <InvoiceVersionHistory
                versions={invoice.versions}
                currency={invoice.currency}
                wasSent={!!invoice.sentAt}
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Totals</CardTitle>
            </CardHeader>
            <CardContent>
              {/* The figures the invoice stores, not a fresh calculation: this
                  is what the client is holding. */}
              <InvoiceTotals
                totals={totalsFromInvoice(invoice)}
                currency={invoice.currency}
                taxNotes={invoice.status === "draft" ? invoice.taxNotes : []}
                sellerStateCode={invoice.tax.sellerStateCode}
                placeOfSupplyStateCode={invoice.tax.placeOfSupplyStateCode}
                placeOfSupplyCountry={invoice.tax.placeOfSupplyCountry}
                placeOfSupplySource={invoice.placeOfSupplySource}
              />
            </CardContent>
          </Card>

          {invoice.client && invoice.credit?.hasLimit && (
            <CreditLimitWarning
              client={{ creditLimitMinor: invoice.credit.limitMinor }}
              clientName={invoice.client.companyName}
              currency={invoice.credit.currency ?? invoice.currency}
              newInvoiceTotalMinor={invoice.totalMinor}
              currentOutstandingMinor={invoice.credit.outstandingMinor}
              showWhenWithin
              excludedCurrencies={invoice.credit.excludedCurrencies}
            />
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Its life so far</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <Fact label="Created" value={invoice.createdAt ? formatDateTime(invoice.createdAt) : "—"} />
              {invoice.createdBy && <Fact label="Created by" value={invoice.createdBy.fullName} />}
              {invoice.numberedAt && <Fact label="Numbered" value={formatDateTime(invoice.numberedAt)} />}
              {invoice.submittedAt && <Fact label="Submitted" value={formatDateTime(invoice.submittedAt)} />}
              {invoice.approvedAt && <Fact label="Approved" value={formatDateTime(invoice.approvedAt)} />}
              {invoice.sentAt && <Fact label="Sent" value={formatDateTime(invoice.sentAt)} />}
              {invoice.lastEmailedAt && <Fact label="Last emailed" value={formatDateTime(invoice.lastEmailedAt)} />}
              {invoice.paidAt && <Fact label="Paid" value={formatDateTime(invoice.paidAt)} />}
              {invoice.voidedAt && <Fact label="Voided" value={formatDateTime(invoice.voidedAt)} />}
              {invoice.financialYear && <Fact label="Financial year" value={invoice.financialYear} />}
              {/* BI-X4. Shown only on a foreign-currency invoice, because on one in
                  the organization's own currency there is nothing to convert. Said as
                  reporting-only, since nothing on the invoice is worked out from it. */}
              {invoice.exchangeRate !== null && (
                <Fact
                  label="Exchange rate"
                  value={`1 ${invoice.currency} = ${invoice.exchangeRate} ${invoice.baseCurrency}`}
                />
              )}
              {invoice.baseTotalMinor !== null && (
                <Fact
                  label={`Total in ${invoice.baseCurrency} when sent`}
                  value={formatMinor(invoice.baseTotalMinor, invoice.baseCurrency)}
                />
              )}
              {invoice.exchangeRate !== null && (
                <p className="pt-1 text-xs text-muted-foreground">
                  The rate is kept for your reporting only. Every figure on this invoice
                  is in {invoice.currency}, and none of them is worked out from it.
                </p>
              )}
              {!invoice.pdfReady && invoice.sentAt && (
                <p className="pt-1 text-xs text-muted-foreground">
                  The PDF is being made in the background. It appears here a moment after an invoice is sent.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <CreditNoteDialog
        invoice={invoice}
        open={creditDialogOpen}
        onOpenChange={setCreditDialogOpen}
        onCreated={(created) => {
          notify(
            `Credit note saved as a draft for ${formatMinor(created.totalMinor, created.currency)}. It credits nothing until you issue it.`,
            { type: "success" },
          );
          reloadInvoice();
        }}
      />

      <InvoicePaymentDialog
        open={paymentOpen}
        balanceMinor={invoice.balanceMinor}
        currency={invoice.currency}
        invoiceNumber={invoice.invoiceNumber}
        working={isActing}
        onOpenChange={setPaymentOpen}
        onConfirm={recordPayment}
      />

      <InvoiceVoidDialog
        open={voidOpen}
        invoiceNumber={invoice.invoiceNumber}
        clientName={invoice.client?.companyName ?? null}
        working={isActing}
        onOpenChange={setVoidOpen}
        onConfirm={voidInvoice}
      />

      {/* BI-CL3's confirm step, with the server's own figures. */}
      <Dialog open={!!overLimit} onOpenChange={(open) => !open && setOverLimit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {invoice.client?.companyName ?? "This client"} would go over their credit limit
            </DialogTitle>
            <DialogDescription>
              This is a warning, not a block. Nothing has been sent yet.
            </DialogDescription>
          </DialogHeader>

          {overLimit && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <Fact
                label="Credit limit"
                value={formatMinor(overLimit.refusal.limitMinor, overLimit.refusal.currency ?? invoice.currency)}
              />
              <Fact
                label="Already owed"
                value={formatMinor(overLimit.refusal.outstandingMinor, overLimit.refusal.currency ?? invoice.currency)}
              />
              <Fact
                label="With this invoice"
                value={formatMinor(overLimit.refusal.newTotalMinor, overLimit.refusal.currency ?? invoice.currency)}
              />
              <Fact
                label="Over by"
                value={formatMinor(overLimit.refusal.overByMinor, overLimit.refusal.currency ?? invoice.currency)}
              />
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            If you go ahead, OrbitOps records that you were warned and who decided to send it anyway.
          </p>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOverLimit(null)} disabled={isActing}>
              Go back
            </Button>
            <Button
              onClick={() => overLimit && send(overLimit.action, true)}
              disabled={isActing || overLimit?.refusal.confirmable === false}
            >
              {isActing ? "Sending..." : "Send anyway"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
}
