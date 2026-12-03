"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { InvoiceForm } from "@/components/billing/invoice-form";
import { Button } from "@/components/ui/button";

// A new invoice (SRS 7.3). Its own page rather than a dialog: an invoice has a
// client, two dates, a table of lines and a totals panel, which does not fit in
// a dialog and should not have to.
export default function NewInvoicePage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";

  if (!can("invoices.create")) {
    return <NoAccess title="New invoice" area="billing and invoices" module="invoices" />;
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <FileText className="size-6 text-primary" aria-hidden /> New invoice
          </h1>
          <p className="text-sm text-muted-foreground">
            Nothing is sent until you choose to send it, and a draft takes no invoice number.
          </p>
        </div>
        <Button variant="ghost" asChild>
          <Link href={buildOrgRoute(orgSlug, pageRoutes.invoices)}>
            <ArrowLeft className="mr-2 size-4" aria-hidden />
            All invoices
          </Link>
        </Button>
      </div>

      <InvoiceForm />
    </div>
  );
}
