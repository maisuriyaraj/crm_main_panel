"use client";

import { useParams } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";
import { NoAccess } from "@/components/auth/no-access";
import { ScheduleForm } from "@/components/billing/schedule-form";

// A new standing arrangement. Its own page, not a dialog: it carries line items, tax, a
// rhythm and a currency, which is more than fits over a list.
//
// Gated on `invoices.create` and deliberately not a key of its own. Setting up an
// arrangement that raises invoices every month without anybody present is invoice
// creation — a weaker key for it would let somebody who may not bill a client arrange for
// them to be billed indefinitely.
export default function NewInvoiceSchedulePage() {
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const { can } = useAuth();

  if (!can("invoices.create")) {
    return <NoAccess title="New recurring invoice" area="billing and invoices" module="invoices" />;
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="text-2xl font-semibold">New recurring invoice</h1>
        <p className="text-sm text-muted-foreground">
          Set this up once and it bills on its own from then on. Nothing is billed today
          unless the first date is today.
        </p>
      </div>
      <ScheduleForm orgSlug={orgSlug} />
    </div>
  );
}
