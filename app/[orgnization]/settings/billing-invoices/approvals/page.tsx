"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Ban, CircleAlert, Stamp } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToApproveInvoice,
  reqToGetInvoices,
  reqToVoidInvoice,
} from "@/lib/store/slices/invoicesSlice";
import {
  creditLimitRefusalOf,
  formatMinor,
  invoiceErrorMessage,
  isCreditLimitRefusal,
  type CreditLimitRefusal,
  type InvoiceRow,
} from "@/lib/invoices/types";
import { buildOrgRoute, invoiceRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { InvoiceVoidDialog } from "@/components/billing/invoice-void-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

// BI-C8's approval step, as a queue. Every invoice somebody has submitted and
// nobody has decided on yet.
//
// Approving is one decision and submitting is another, which is the whole point
// of the step: approving needs `invoices.approve`, which the role that raises
// invoices deliberately does not hold. Approving also **sends** the invoice —
// there is no "approved but not sent" state, because an approved invoice that
// nobody sent would just be a draft with a nicer name.
//
// **About rejecting.** There is no route that sends an invoice back to its
// author to fix, so this page does not pretend there is. What it offers instead
// is the real action that exists: voiding it with a reason, which withdraws it
// for good. The button says so, and it is only offered to somebody who may
// actually void. An invoice that just needs a correction is better left here and
// edited — it is still a draft as far as the client is concerned.
export default function InvoiceApprovalsPage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string }>();

  // Only offered to people who can actually approve: for anybody else this
  // would be a list of buttons they cannot press.
  if (!can("invoices.approve")) {
    return <NoAccess title="Invoices waiting for approval" area="billing and invoices" module="invoices" />;
  }

  return <ApprovalsWorkspace orgSlug={params?.orgnization ?? ""} />;
}

function ApprovalsWorkspace({ orgSlug }: { orgSlug: string }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { can } = useAuth();
  const { formatDate, formatDateTime } = useDateFormat();
  const canVoid = can("invoices.void");

  const { invoices, isLoading, isActing, error } = useAppSelector((state) => state.invoices);

  const [rejecting, setRejecting] = useState<InvoiceRow | null>(null);
  const [overLimit, setOverLimit] = useState<{ refusal: CreditLimitRefusal; invoice: InvoiceRow } | null>(null);

  const refresh = useCallback(() => {
    dispatch(
      reqToGetInvoices({
        data: { status: "pending_approval", sort_by: "created_at", sort_dir: "ASC", per_page: 50 },
      }),
    );
  }, [dispatch]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const approve = (invoice: InvoiceRow, confirmOverLimit: boolean) => {
    dispatch(
      reqToApproveInvoice({
        data: { id: invoice.id, confirmOverLimit },
        onSuccess: (result) => {
          setOverLimit(null);
          notify(
            result.client?.email
              ? `Approved and sent to ${result.client.email}.`
              : "Approved and marked as sent. This client has no email address, so nothing was emailed.",
            { type: "success" },
          );
          refresh();
        },
        onFailure: (failure: any) => {
          if (isCreditLimitRefusal(failure)) {
            const refusal = creditLimitRefusalOf(failure);
            if (refusal) {
              setOverLimit({ refusal, invoice });
              return;
            }
          }
          notify(invoiceErrorMessage(failure, "Couldn't approve that invoice"), { type: "error" });
          // Somebody may have approved it a moment ago, so the queue is reread.
          refresh();
        },
      }),
    );
  };

  const reject = (reason: string) => {
    if (!rejecting) return;
    dispatch(
      reqToVoidInvoice({
        data: { id: rejecting.id, reason },
        onSuccess: () => {
          setRejecting(null);
          notify("Rejected and voided. It is kept with its reason, and nothing was sent to the client.", {
            type: "success",
          });
          refresh();
        },
        onFailure: (failure: any) => notify(invoiceErrorMessage(failure, "Couldn't reject that invoice"), { type: "error" }),
      }),
    );
  };

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <Stamp className="size-6 text-primary" aria-hidden /> Waiting for approval
          </h1>
          <p className="text-sm text-muted-foreground">
            Invoices your team has submitted. Approving one also sends it to the client.
          </p>
        </div>
        <Button variant="ghost" asChild>
          <Link href={buildOrgRoute(orgSlug, pageRoutes.invoices)}>
            <ArrowLeft className="mr-2 size-4" aria-hidden />
            All invoices
          </Link>
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load the queue</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {isLoading && invoices.length === 0 && (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {!isLoading && invoices.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="font-medium">Nothing is waiting</p>
            <p className="mt-1 text-sm text-muted-foreground">
              When somebody submits an invoice for approval, it appears here.
            </p>
          </CardContent>
        </Card>
      )}

      {invoices.map((invoice) => (
        <Card key={invoice.id}>
          <CardContent className="flex flex-wrap items-start justify-between gap-4 p-4">
            <div className="min-w-0 space-y-1">
              <Link
                href={buildOrgRoute(orgSlug, invoiceRoute(invoice.id))}
                className="font-medium underline-offset-2 hover:underline"
              >
                {invoice.client?.companyName ?? "Unknown client"} ·{" "}
                {formatMinor(invoice.totalMinor, invoice.currency)}
              </Link>
              <p className="text-sm text-muted-foreground">
                {invoice.invoiceNumber ?? "No number yet — one is taken when it is approved"} · issued{" "}
                {formatDate(invoice.issueDate)} · due {formatDate(invoice.dueDate)}
              </p>
              <p className="text-xs text-muted-foreground">
                Submitted {invoice.submittedAt ? formatDateTime(invoice.submittedAt) : "recently"}
                {invoice.createdBy ? ` by ${invoice.createdBy.fullName}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" asChild>
                <Link href={buildOrgRoute(orgSlug, invoiceRoute(invoice.id))}>Look at it first</Link>
              </Button>

              {canVoid && (
                <Button variant="outline" disabled={isActing} onClick={() => setRejecting(invoice)}>
                  <Ban className="mr-2 size-4" aria-hidden />
                  Reject
                </Button>
              )}

              <Button disabled={isActing} onClick={() => approve(invoice, false)}>
                <Stamp className="mr-2 size-4" aria-hidden />
                Approve and send
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}

      {invoices.length > 0 && !canVoid && (
        <p className="text-xs text-muted-foreground">
          Turning an invoice down withdraws it, which needs the &quot;Void invoices&quot; permission. Without it you can
          approve one or leave it here.
        </p>
      )}

      {/* Rejecting is voiding, so it asks the same way voiding does — and the
          dialog is the same one, because it is the same action. */}
      <InvoiceVoidDialog
        open={!!rejecting}
        purpose="reject"
        invoiceNumber={rejecting?.invoiceNumber ?? null}
        clientName={rejecting?.client?.companyName ?? null}
        working={isActing}
        onOpenChange={(open) => !open && setRejecting(null)}
        onConfirm={reject}
      />

      <Dialog open={!!overLimit} onOpenChange={(open) => !open && setOverLimit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {overLimit?.invoice.client?.companyName ?? "This client"} would go over their credit limit
            </DialogTitle>
            <DialogDescription>This is a warning, not a block. Nothing has been sent yet.</DialogDescription>
          </DialogHeader>

          {overLimit && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <Figure
                label="Credit limit"
                value={formatMinor(overLimit.refusal.limitMinor, overLimit.refusal.currency ?? overLimit.invoice.currency)}
              />
              <Figure
                label="Already owed"
                value={formatMinor(overLimit.refusal.outstandingMinor, overLimit.refusal.currency ?? overLimit.invoice.currency)}
              />
              <Figure
                label="With this invoice"
                value={formatMinor(overLimit.refusal.newTotalMinor, overLimit.refusal.currency ?? overLimit.invoice.currency)}
              />
              <Figure
                label="Over by"
                value={formatMinor(overLimit.refusal.overByMinor, overLimit.refusal.currency ?? overLimit.invoice.currency)}
              />
            </div>
          )}

          <Alert variant="warning">
            <CircleAlert className="size-4" aria-hidden />
            <AlertDescription>
              If you approve it anyway, OrbitOps records that you were warned and who decided to send it.
            </AlertDescription>
          </Alert>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOverLimit(null)} disabled={isActing}>
              Go back
            </Button>
            <Button
              onClick={() => overLimit && approve(overLimit.invoice, true)}
              disabled={isActing || overLimit?.refusal.confirmable === false}
            >
              {isActing ? "Approving..." : "Approve anyway"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="tabular-nums">{value}</p>
    </div>
  );
}
