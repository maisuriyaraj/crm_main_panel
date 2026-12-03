"use client";

import { cn } from "@/lib/utils";
import {
  INVOICE_STATUS_LABEL,
  INVOICE_STATUS_VARIANT,
  formatMinor,
  type Invoice,
  type InvoiceStatus,
} from "@/lib/invoices/types";
import { Badge } from "@/components/ui/badge";

// One badge for every place an invoice's state is shown, so the list, the detail
// and the approval queue cannot word or colour the same state three ways.
export function InvoiceStatusBadge({ status, className }: { status: InvoiceStatus; className?: string }) {
  return (
    <Badge variant={INVOICE_STATUS_VARIANT[status]} className={cn("whitespace-nowrap", className)}>
      {INVOICE_STATUS_LABEL[status]}
    </Badge>
  );
}

// "Part paid" is not a status — it is a balance — so it is said beside the badge
// rather than inside it. Shown only when something has been paid and something
// is still owed, which is the one case the status alone cannot tell you about.
export function PartlyPaidNote({
  invoice,
  className,
}: {
  invoice: Pick<Invoice, "amountPaidMinor" | "balanceMinor" | "currency">;
  className?: string;
}) {
  if (invoice.amountPaidMinor <= 0 || invoice.balanceMinor <= 0) return null;
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      {formatMinor(invoice.amountPaidMinor, invoice.currency)} paid,{" "}
      {formatMinor(invoice.balanceMinor, invoice.currency)} still owed
    </p>
  );
}
