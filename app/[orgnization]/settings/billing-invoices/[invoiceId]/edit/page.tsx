"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetInvoice } from "@/lib/store/slices/invoicesSlice";
import { buildOrgRoute, invoiceRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { InvoiceForm } from "@/components/billing/invoice-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

// Editing an invoice (BI-C8). The same form as a new one, because it is the same
// invoice: what changes is what saving means.
//
//   - a draft, or one waiting for approval, is edited freely;
//   - a sent or overdue one records a revision and re-sends the corrected copy,
//     which the form says before anything is typed;
//   - a paid or voided one cannot be edited at all, so this page says so and
//     offers no form rather than letting somebody type into a refusal.
export default function EditInvoicePage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string; invoiceId: string }>();
  const orgSlug = params?.orgnization ?? "";
  const invoiceId = params?.invoiceId ?? "";

  if (!can("invoices.update")) {
    return <NoAccess title="Edit invoice" area="billing and invoices" module="invoices" />;
  }

  return <EditInvoiceWorkspace invoiceId={invoiceId} orgSlug={orgSlug} />;
}

function EditInvoiceWorkspace({ invoiceId, orgSlug }: { invoiceId: string; orgSlug: string }) {
  const dispatch = useAppDispatch();
  const { activeInvoice, isLoadingOne, error } = useAppSelector((state) => state.invoices);

  useEffect(() => {
    if (invoiceId) dispatch(reqToGetInvoice({ data: { id: invoiceId } }));
  }, [dispatch, invoiceId]);

  const invoice = activeInvoice?.id === invoiceId ? activeInvoice : null;

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <FileText className="size-6 text-primary" aria-hidden />
            {invoice?.invoiceNumber ? `Edit ${invoice.invoiceNumber}` : "Edit invoice"}
          </h1>
          {invoice?.client && <p className="text-sm text-muted-foreground">For {invoice.client.companyName}</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" asChild>
            <Link href={buildOrgRoute(orgSlug, invoiceId ? invoiceRoute(invoiceId) : pageRoutes.invoices)}>
              <ArrowLeft className="mr-2 size-4" aria-hidden />
              Back to the invoice
            </Link>
          </Button>
        </div>
      </div>

      {error && !invoice && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t open that invoice</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {isLoadingOne && !invoice && (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}

      {invoice && !invoice.actions.edit && (
        <Alert>
          <AlertTitle>This invoice can&apos;t be changed</AlertTitle>
          <AlertDescription>
            {invoice.status === "paid"
              ? "It has been paid in full, so it's a closed record. Correcting a paid invoice needs a credit note, which isn't built yet."
              : invoice.status === "void"
                ? "It has been voided, so nothing more can be done to it. Raise a new invoice instead."
                : "It isn't in a state that can be edited."}
          </AlertDescription>
        </Alert>
      )}

      {invoice && invoice.actions.edit && <InvoiceForm invoice={invoice} />}
    </div>
  );
}
