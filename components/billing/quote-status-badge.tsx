"use client";

import { cn } from "@/lib/utils";
import {
  quoteStatusLabel,
  quoteStatusVariant,
  type Quote,
} from "@/lib/quotes/types";
import { Badge } from "@/components/ui/badge";

// One badge for every place a quote's state is shown, so the list and the detail cannot
// word or colour the same state two ways.
//
// It takes the raw status string rather than the union, and looks the label up through a
// helper that falls back to the value itself: a status added on the server then shows as
// its own name instead of an empty badge.
export function QuoteStatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant={quoteStatusVariant(status)} className={cn("whitespace-nowrap", className)}>
      {quoteStatusLabel(status)}
    </Badge>
  );
}

// Expired is NOT a status, so it is a separate badge rather than a sixth value in the one
// above. A quote can be expired and still be a draft, or expired and already accepted,
// and collapsing the two would hide whichever matters: an accepted quote whose offer has
// run out is still accepted, and still worth invoicing.
//
// The server works this out on read from `valid_until` against the organization's own
// today, so there is nothing to compute here. A quote with no `valid_until` is an open
// offer and never expired.
//
// Not drawn once a quote has become an invoice: the offer has been taken up, so whether
// it would still stand is no longer a question anybody is asking.
export function QuoteExpiredBadge({
  quote,
  className,
}: {
  quote: Pick<Quote, "expired" | "status">;
  className?: string;
}) {
  if (!quote.expired || quote.status === "converted") return null;
  return (
    <Badge variant="warning" className={cn("whitespace-nowrap", className)}>
      Expired
    </Badge>
  );
}
