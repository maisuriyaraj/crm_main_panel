"use client";

import { useAuth } from "@/hooks/useAuth";
import { NoAccess } from "@/components/auth/no-access";
import { BillingReportsView } from "@/components/billing-reports/reports-view";

// SRS 7.9 (BI-R1 to BI-R3): the reports over the invoices this organization sends its
// own clients — revenue over time, aging, the collection rate, revenue by client and by
// product, the GSTR-1-ready tax summary and payments received.
//
// `invoices.view` is the whole gate, and it is the same key the invoices themselves need:
// a report is a different view of records the member may already read, not a new thing to
// be allowed. The two roles the SRS names for this screen, Accountant and Tenant Admin,
// both hold it. The API checks it again.
//
// With billing switched off for the organization's plan, `/auth/me` drops the invoices
// keys altogether, so this one check covers the flag and the role together and `NoAccess`
// explains whichever it was. Nothing is fetched in that case.
export default function BillingReportsPage() {
  const { can } = useAuth();

  if (!can("invoices.view")) {
    return <NoAccess title="Billing reports" area="billing and invoices" module="invoices" />;
  }

  return <BillingReportsView />;
}
