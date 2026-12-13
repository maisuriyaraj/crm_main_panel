"use client";

import { useParams } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";
import { NoAccess } from "@/components/auth/no-access";
import { QuoteForm } from "@/components/billing/quote-form";

// A new quote. Its own page rather than a dialog, for the same reason a new invoice is:
// a document with line items, tax and terms does not fit in a box over a list.
//
// Drafting needs `quotes.create`, which is deliberately not `invoices.create` — making an
// offer commits the organization to nothing, so a role that may quote need not be a role
// that may bill.
export default function NewQuotePage() {
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const { can } = useAuth();

  if (!can("quotes.create")) {
    return <NoAccess title="New quote" area="billing and invoices" module="invoices" />;
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="text-2xl font-semibold">New quote</h1>
        <p className="text-sm text-muted-foreground">
          What you are offering, before anything is billed. It takes its number as soon as
          you save, and nothing goes to the client until you send it.
        </p>
      </div>
      <QuoteForm orgSlug={orgSlug} />
    </div>
  );
}
