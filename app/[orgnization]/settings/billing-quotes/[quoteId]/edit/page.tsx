"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { clearActiveQuote, reqToGetQuote } from "@/lib/store/slices/quotesSlice";
import { isQuoteEditable } from "@/lib/quotes/types";
import { buildOrgRoute, quoteRoute } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { QuoteForm } from "@/components/billing/quote-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

// Editing a quote. A draft or a sent quote can both be changed — a sent one because an
// offer is often negotiated, and re-sending is the same act as sending.
//
// Once the client has answered, the terms are fixed: changing an accepted offer would
// rewrite what was agreed, and the server refuses it. So this page says so rather than
// opening a form whose save would fail.
export default function EditQuotePage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string; quoteId: string }>();

  if (!can("quotes.create")) {
    return <NoAccess title="Edit quote" area="billing and invoices" module="invoices" />;
  }

  return (
    <EditQuoteWorkspace
      quoteId={params?.quoteId ?? ""}
      orgSlug={params?.orgnization ?? ""}
    />
  );
}

function EditQuoteWorkspace({ quoteId, orgSlug }: { quoteId: string; orgSlug: string }) {
  const dispatch = useAppDispatch();
  const { activeQuote: quote, isLoadingOne, error } = useAppSelector((state) => state.quotes);

  useEffect(() => {
    dispatch(reqToGetQuote({ data: { id: quoteId } }));
    return () => {
      dispatch(clearActiveQuote());
    };
  }, [dispatch, quoteId]);

  if (isLoadingOne && !quote) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading…
      </div>
    );
  }

  if (error && !quote) {
    return (
      <div className="p-6">
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load that quote</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!quote) return null;

  if (!isQuoteEditable(quote.status)) {
    return (
      <div className="flex flex-col gap-4 p-6">
        <Button variant="ghost" size="sm" className="w-fit" asChild>
          <Link href={buildOrgRoute(orgSlug, quoteRoute(quote.id))}>
            <ArrowLeft className="mr-1 size-4" aria-hidden />
            Back to the quote
          </Link>
        </Button>
        <Alert variant="warning">
          <AlertTitle>This quote can&apos;t be changed</AlertTitle>
          <AlertDescription>
            {quote.status === "converted"
              ? "It has already become an invoice. Change the invoice instead — the quote stays as the record of what you offered."
              : "The client has already answered it, so its terms are what was agreed. Raise a new quote if the offer has changed."}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <Button variant="ghost" size="sm" className="w-fit" asChild>
        <Link href={buildOrgRoute(orgSlug, quoteRoute(quote.id))}>
          <ArrowLeft className="mr-1 size-4" aria-hidden />
          Back to the quote
        </Link>
      </Button>

      <div>
        <h1 className="text-2xl font-semibold">Edit {quote.quoteNumber}</h1>
        <p className="text-sm text-muted-foreground">
          {quote.status === "sent"
            ? "This quote has already gone out. Saving changes it here — send it again to give the client the new terms."
            : "Still a draft. Nobody has seen it yet."}
        </p>
      </div>

      <QuoteForm quote={quote} orgSlug={orgSlug} />
    </div>
  );
}
