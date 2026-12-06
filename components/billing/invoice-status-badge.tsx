"use client";

import { cn } from "@/lib/utils";
import {
  INVOICE_STATUS_LABEL,
  INVOICE_STATUS_VARIANT,
  formatMinor,
  type Invoice,
  type InvoiceDisplayStatus,
} from "@/lib/invoices/types";
import { Badge } from "@/components/ui/badge";

// One badge for every place an invoice's state is shown, so the list, the detail
// and the approval queue cannot word or colour the same state three ways.
//
// It takes the display status, which a list row may report as "Partly paid" — a
// state worked out from the balance on read and never stored. The detail screen
// passes the stored status, which is simply a narrower set of the same values.
export function InvoiceStatusBadge({ status, className }: { status: InvoiceDisplayStatus; className?: string }) {
  return (
    <Badge variant={INVOICE_STATUS_VARIANT[status]} className={cn("whitespace-nowrap", className)}>
      {INVOICE_STATUS_LABEL[status]}
    </Badge>
  );
}

// "Viewed" is not a status either, for the same kind of reason: a client can open
// an invoice and still not pay it, so it sits beside the status rather than
// replacing it. Collapsing the two would hide the one that matters — an overdue
// invoice that has been read is still overdue.
//
// Shown only when there is a record of a view. A null date means nothing was
// recorded, which is also true of every invoice sent before this was tracked, so
// no "Not viewed" badge is drawn: that would read as proof the client ignored it.
export function ViewedBadge({
  invoice,
  className,
}: {
  invoice: Pick<Invoice, "viewed">;
  className?: string;
}) {
  if (!invoice.viewed) return null;
  return (
    <Badge variant="viewed" className={cn("whitespace-nowrap", className)}>
      Viewed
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
