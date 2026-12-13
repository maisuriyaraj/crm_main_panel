"use client";

import { cn } from "@/lib/utils";
import { formatMinor, type Invoice } from "@/lib/invoices/types";
import { Badge } from "@/components/ui/badge";

// SRS 7.6 (BI-X2): what credit notes have taken off an invoice, said in one place so
// the detail screen, the list and the client page cannot word it three ways.
//
// **Nothing here works out a figure.** The server sends `creditedMinor`,
// `effectiveBalanceMinor`, `fullyCredited` and `partlyCredited` on every invoice read,
// already worked out and already following the precedence rule. Subtracting by hand
// here would be a second implementation of the same arithmetic, and the two would
// eventually disagree about what a client owes.

// The credited line. Drawn only when a credit note has actually taken something off,
// so an invoice with none is unchanged by this existing.
export function CreditedNote({
  invoice,
  className,
}: {
  invoice: Pick<
    Invoice,
    "creditedMinor" | "balanceMinor" | "effectiveBalanceMinor" | "currency" | "fullyCredited"
  >;
  className?: string;
}) {
  if (invoice.creditedMinor <= 0) return null;

  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      {formatMinor(invoice.creditedMinor, invoice.currency)} credited
      {invoice.fullyCredited ? (
        <> · nothing left to pay</>
      ) : (
        <> · {formatMinor(invoice.effectiveBalanceMinor, invoice.currency)} still owed</>
      )}
    </p>
  );
}

// The same thing as a badge, for a row in a table where a sentence would not fit.
// Separate from the status badge rather than folded into it: an invoice can be part
// paid AND part credited, and the status badge can only say one thing at a time.
export function CreditedBadge({
  invoice,
  className,
}: {
  invoice: Pick<Invoice, "creditedMinor" | "currency" | "fullyCredited">;
  className?: string;
}) {
  if (invoice.creditedMinor <= 0) return null;
  // A fully credited invoice already reads "Credited" on its status badge, so
  // repeating it here would say the same word twice in one row.
  if (invoice.fullyCredited) return null;
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap", className)}>
      {formatMinor(invoice.creditedMinor, invoice.currency)} credited
    </Badge>
  );
}

// What is left to pay, which on a credited invoice is not `balanceMinor`. Used where a
// screen shows one money figure for "owed" and has to show the right one.
export function amountStillOwed(
  invoice: Pick<Invoice, "balanceMinor" | "effectiveBalanceMinor" | "creditedMinor">,
): number {
  return invoice.creditedMinor > 0 ? invoice.effectiveBalanceMinor : invoice.balanceMinor;
}
