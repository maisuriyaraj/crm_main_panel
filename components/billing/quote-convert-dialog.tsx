"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, TrendingDown, TrendingUp } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToConvertQuote } from "@/lib/store/slices/quotesSlice";
import { mapConvertToApi } from "@/lib/quotes/mappers";
import {
  convertedInvoiceIdOf,
  quoteErrorMessage,
  type QuoteConversion,
  type QuoteDetail,
  type QuoteRow,
  type QuoteTotalChange,
} from "@/lib/quotes/types";
import { formatMinor } from "@/lib/invoices/types";
import { buildOrgRoute, invoiceRoute } from "@/lib/constants";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Turning an accepted quote into a real invoice. The one step in this feature that
// creates money owed, which is why it is a dialog that says what will happen rather than
// a button that just does it.
//
// **The total may move, and this screen says so instead of hiding it.** The invoice's tax
// is worked out against the rules in force today, not the rules when the quote was
// written — which is correct, because tax must be current. So an 18% quote converted
// after a rise to 28% bills more than was offered. The server allows this and reports the
// difference as a non-blocking note; it does not refuse. This dialog shows the figures
// afterwards, in words, with the direction made plain.

// The figures, once the invoice exists. Deliberately not styled as an error: nothing went
// wrong, the invoice is real and correct, and the only thing being reported is that the
// tax rules moved since the offer was made.
function TotalChangeNotice({
  change,
  currency,
}: {
  change: QuoteTotalChange;
  currency: string;
}) {
  const more = change.deltaMinor > 0;
  // The delta carries the server's sign: positive means the invoice costs more. Shown as
  // a size with the direction in the wording, so "₹10,000.00 more" never reads as
  // "-₹10,000.00 more".
  const size = formatMinor(Math.abs(change.deltaMinor), currency);
  const Icon = more ? TrendingUp : TrendingDown;

  return (
    <Alert variant="warning">
      <Icon className="size-4" aria-hidden />
      <AlertTitle>Tax has changed since this quote</AlertTitle>
      <AlertDescription className="space-y-2">
        <p>
          The invoice is{" "}
          <span className="font-semibold tabular-nums">
            {formatMinor(change.invoiceTotalMinor, currency)}
          </span>
          , {size} {more ? "more" : "less"} than the{" "}
          <span className="tabular-nums">
            {formatMinor(change.quotedTotalMinor, currency)}
          </span>{" "}
          you quoted.
        </p>
        {/* The server's own sentence, which explains why. Shown rather than reworded, so
            the reason does not drift from what the API actually said. */}
        {change.message && <p className="text-muted-foreground">{change.message}</p>}
        <p className="text-muted-foreground">
          The invoice is correct: tax is charged at today&apos;s rates, not the rates when
          the offer was written. If the client agreed the quoted figure, tell them about
          the difference before you send this.
        </p>
      </AlertDescription>
    </Alert>
  );
}

// What the conversion produced, shown after it has happened: the invoice, a link to it,
// and the figures if they moved. This stays open until it is dismissed, because the
// difference is the one thing somebody must actually read.
function ConversionResult({
  conversion,
  orgSlug,
  onClose,
}: {
  conversion: QuoteConversion;
  orgSlug: string;
  onClose: () => void;
}) {
  // Read off the INVOICE, not the quote: this block is about the bill that now exists.
  // Taking the currency or the total from `conversion.quote` would show the old offer's
  // figure under a heading that says invoice.
  const { invoice, quote, totalChange } = conversion;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Invoice raised</DialogTitle>
        <DialogDescription>
          Quote {quote.quoteNumber} is now an invoice. The quote stays on the record as
          what you offered.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <span className="text-sm text-muted-foreground">Invoice</span>
          <Link
            href={buildOrgRoute(orgSlug, invoiceRoute(invoice.id))}
            className="font-medium underline"
          >
            {/* A new invoice is a draft and has no number yet: it takes one from the
                gapless GST series when it is sent. Saying so is better than showing an
                empty space where a number should be. */}
            {invoice.invoiceNumber ?? "Open the draft invoice"}
          </Link>
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
          <span className="font-semibold tabular-nums">
            {formatMinor(invoice.totalMinor, invoice.currency)}
          </span>
        </div>

        {totalChange ? (
          <TotalChangeNotice change={totalChange} currency={invoice.currency} />
        ) : (
          <p className="text-sm text-muted-foreground">
            The invoice comes to exactly what you quoted.
          </p>
        )}

        <p className="text-sm text-muted-foreground">
          It is a draft: nothing has gone to the client yet. Open it to check it over and
          send it.
        </p>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button asChild>
          <Link href={buildOrgRoute(orgSlug, invoiceRoute(invoice.id))}>Open the invoice</Link>
        </Button>
      </DialogFooter>
    </>
  );
}

export function QuoteConvertDialog({
  quote,
  orgSlug,
  open,
  onOpenChange,
  onConverted,
  trigger,
}: {
  quote: QuoteRow | QuoteDetail;
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Called once the invoice exists, so the list behind the dialog can refresh. The dialog
  // stays open showing the result; this is not a close callback.
  onConverted?: (conversion: QuoteConversion) => void;
  trigger?: React.ReactNode;
}) {
  const dispatch = useAppDispatch();
  const { isConverting } = useAppSelector((state) => state.quotes);

  const [issueDate, setIssueDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [result, setResult] = useState<QuoteConversion | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [alreadyInvoiceId, setAlreadyInvoiceId] = useState<string | null>(null);

  const close = () => {
    onOpenChange(false);
    // Cleared on the way out rather than on the way in, so the result stays readable for
    // as long as the dialog is open.
    setResult(null);
    setFailure(null);
    setAlreadyInvoiceId(null);
    setIssueDate("");
    setDueDate("");
  };

  const convert = () => {
    setFailure(null);
    setAlreadyInvoiceId(null);
    dispatch(
      reqToConvertQuote({
        data: {
          id: quote.id,
          // `acknowledge_total_change` is deliberately not sent here. It records that a
          // warning was read, and nobody has seen one yet: the figures only arrive with
          // the answer. Sending it on the first attempt would claim the tenant had
          // acknowledged something it was never shown.
          values: mapConvertToApi({ issueDate, dueDate }),
        },
        onSuccess: (conversion: QuoteConversion) => {
          setResult(conversion);
          onConverted?.(conversion);
          // The toast says the plain fact; the dialog behind it carries the figures. A
          // toast that tried to explain a tax change would be gone before it was read.
          notify(
            conversion.totalChange
              ? "Invoice raised — the total has changed since the quote"
              : "Invoice raised",
            // `info` rather than `success` when the figure moved: nothing failed, but
            // calling a changed total a success would wave past the thing to read.
            { type: conversion.totalChange ? "info" : "success" },
          );
        },
        onFailure: (error: any) => {
          setFailure(quoteErrorMessage(error, "Couldn't turn that quote into an invoice"));
          // An already-converted refusal carries the invoice it became, so the dialog
          // offers a link rather than leaving the tenant to go and search for it.
          setAlreadyInvoiceId(convertedInvoiceIdOf(error));
        },
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      {trigger}
      <DialogContent className="sm:max-w-lg">
        {result ? (
          <ConversionResult conversion={result} orgSlug={orgSlug} onClose={close} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Turn this quote into an invoice?</DialogTitle>
              <DialogDescription>
                Quote {quote.quoteNumber} becomes a draft invoice for{" "}
                {quote.client?.companyName ?? "this client"}. The quote itself stays as the
                record of what you offered.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {failure && (
                <Alert variant="destructive">
                  <AlertTitle>Couldn&apos;t convert this quote</AlertTitle>
                  <AlertDescription className="space-y-2">
                    <p>{failure}</p>
                    {alreadyInvoiceId && (
                      <Link
                        href={buildOrgRoute(orgSlug, invoiceRoute(alreadyInvoiceId))}
                        className="font-medium underline"
                      >
                        Open that invoice
                      </Link>
                    )}
                  </AlertDescription>
                </Alert>
              )}

              {/* Said before the fact as well as after: somebody who knows the rates have
                  moved should not be surprised by the figure, and somebody who does not
                  has been told where it can come from. */}
              <Alert>
                <AlertTitle>The total may not match the quote</AlertTitle>
                <AlertDescription>
                  The invoice works its tax out against today&apos;s rates. If they have
                  changed since you quoted{" "}
                  {formatMinor(quote.totalMinor, quote.currency)}, the invoice will differ
                  — and this will tell you by how much.
                </AlertDescription>
              </Alert>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="convert-issue-date">Invoice date</Label>
                  <Input
                    id="convert-issue-date"
                    type="date"
                    value={issueDate}
                    onChange={(event) => setIssueDate(event.target.value)}
                    disabled={isConverting}
                  />
                  <p className="text-xs text-muted-foreground">Today, if you leave it blank.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="convert-due-date">Due date</Label>
                  <Input
                    id="convert-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(event) => setDueDate(event.target.value)}
                    disabled={isConverting}
                  />
                  <p className="text-xs text-muted-foreground">
                    From the client&apos;s payment terms, if you leave it blank.
                  </p>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={close} disabled={isConverting}>
                Cancel
              </Button>
              <Button onClick={convert} disabled={isConverting}>
                {isConverting && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
                {isConverting ? "Raising the invoice…" : "Raise the invoice"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
