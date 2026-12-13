"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { openQuotePdf, reqToDeleteQuote } from "@/lib/store/slices/quotesSlice";
import {
  isQuoteConvertible,
  isQuoteDecidable,
  isQuoteDeletable,
  isQuoteEditable,
  isQuoteSendable,
  quoteErrorMessage,
  type QuoteConversion,
  type QuoteDetail,
  type QuoteRow,
} from "@/lib/quotes/types";
import { buildOrgRoute, quoteEditRoute } from "@/lib/constants";

import { QuoteConvertDialog } from "@/components/billing/quote-convert-dialog";
import { QuoteDecisionDialog } from "@/components/billing/quote-decision-dialog";
import { QuoteSendDialog } from "@/components/billing/quote-send-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Every action a quote offers, in one component, so the list row and the quote's own page
// cannot end up with different buttons or different rules about when they appear.
//
// **How permissions are handled here is the point.** Sending and converting are different
// keys, because they are different decisions: sending an offer commits the organization
// to nothing, while converting raises a real invoice and creates money owed. So a role
// with `quotes.create` but not `quotes.convert` can draft and send freely — and the
// Convert button is still DRAWN for them, disabled, with a label saying which permission
// it needs. Hiding it would leave somebody hunting for a button that was never there, and
// letting them press it would spend a request to be told no.

// A disabled button needs a wrapper to be hoverable at all — a disabled element fires no
// pointer events — so the tooltip hangs on a span around it.
function DisabledWithReason({ label, reason }: { label: string; reason: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button size="sm" variant="outline" disabled aria-label={`${label} — ${reason}`}>
              {label}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function QuoteActions({
  quote,
  orgSlug,
  onChanged,
  // The list shows a tight row of buttons; the quote's own page has room for the edit
  // link as well, which would be noise in a table.
  showEdit = false,
}: {
  quote: QuoteRow | QuoteDetail;
  orgSlug: string;
  // Called after anything that changed the quote, so the caller can refetch.
  onChanged?: (quote?: QuoteDetail | QuoteConversion) => void;
  showEdit?: boolean;
}) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const { isActing } = useAppSelector((state) => state.quotes);

  const [sendOpen, setSendOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [decision, setDecision] = useState<"accept" | "reject" | null>(null);
  const [downloading, setDownloading] = useState(false);

  const canDraft = can("quotes.create");
  const canSend = can("quotes.send");
  const canConvert = can("quotes.convert");

  const download = async () => {
    setDownloading(true);
    try {
      await openQuotePdf(quote.id);
    } catch (error) {
      notify(quoteErrorMessage(error, "The quote PDF couldn't be opened"), { type: "error" });
    } finally {
      setDownloading(false);
    }
  };

  const remove = () =>
    dispatch(
      reqToDeleteQuote({
        data: { id: quote.id },
        onSuccess: () => {
          notify("Draft quote deleted", { type: "success" });
          onChanged?.();
        },
        onFailure: (error: any) =>
          notify(quoteErrorMessage(error, "Couldn't delete that quote"), { type: "error" }),
      }),
    );

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={download}
        disabled={downloading}
        aria-label={`Download quote ${quote.quoteNumber} as a PDF`}
      >
        {downloading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Download className="size-4" aria-hidden />
        )}
      </Button>

      {showEdit && isQuoteEditable(quote.status) && canDraft && (
        <Button variant="outline" size="sm" asChild>
          <Link href={buildOrgRoute(orgSlug, quoteEditRoute(quote.id))}>Edit</Link>
        </Button>
      )}

      {isQuoteSendable(quote.status) &&
        (canSend ? (
          <>
            <Button size="sm" variant="outline" onClick={() => setSendOpen(true)}>
              {quote.status === "draft" ? "Send" : "Send again"}
            </Button>
            <QuoteSendDialog
              quote={quote}
              open={sendOpen}
              onOpenChange={setSendOpen}
              onSent={(sent) => onChanged?.(sent)}
            />
          </>
        ) : (
          <DisabledWithReason
            label={quote.status === "draft" ? "Send" : "Send again"}
            reason='Needs the "Send quotes" permission'
          />
        ))}

      {isQuoteDecidable(quote.status) &&
        (canSend ? (
          <>
            <Button size="sm" variant="outline" onClick={() => setDecision("accept")}>
              Accepted
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDecision("reject")}>
              Rejected
            </Button>
            {decision && (
              <QuoteDecisionDialog
                quote={quote}
                decision={decision}
                open={decision !== null}
                onOpenChange={(open) => !open && setDecision(null)}
                onDecided={(updated) => onChanged?.(updated)}
              />
            )}
          </>
        ) : (
          <DisabledWithReason
            label="Record the answer"
            reason='Needs the "Send quotes" permission — the person who sends the offer records the reply'
          />
        ))}

      {isQuoteConvertible(quote.status) &&
        (canConvert ? (
          <>
            <Button size="sm" onClick={() => setConvertOpen(true)}>
              Convert to invoice
            </Button>
            <QuoteConvertDialog
              quote={quote}
              orgSlug={orgSlug}
              open={convertOpen}
              onOpenChange={setConvertOpen}
              onConverted={(conversion) => onChanged?.(conversion)}
            />
          </>
        ) : (
          // Drawn, not hidden: the quote IS ready to invoice and somebody needs to know
          // that, even if they are not the person who may do it.
          <DisabledWithReason
            label="Convert to invoice"
            reason='Needs the "Convert quotes" permission — raising an invoice is a separate decision from quoting'
          />
        ))}

      {isQuoteDeletable(quote.status) && canDraft && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="sm" disabled={isActing}>
              Delete
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
              <AlertDialogDescription>
                Nobody has seen it, so deleting it changes nothing for the client. Its
                number leaves a gap in your quote series, which is harmless — nothing is
                filed from a quote.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
