"use client";

import { useState } from "react";
import { Loader2, Mail, MailX } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToSendQuote } from "@/lib/store/slices/quotesSlice";
import { quoteErrorMessage, type QuoteDetail, type QuoteRow } from "@/lib/quotes/types";
import { formatMinor } from "@/lib/invoices/types";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

// Sending the offer. Also how a quote is re-sent — there is no separate resend, because
// sending again is the same act — so the wording changes for a quote that has gone out
// before rather than the dialog pretending it is the first time.
//
// Nothing about a credit limit here, unlike the invoice send: a credit limit is about
// money owed, and nothing is owed on an offer.
export function QuoteSendDialog({
  quote,
  open,
  onOpenChange,
  onSent,
  trigger,
}: {
  quote: QuoteRow | QuoteDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: (quote: QuoteDetail) => void;
  trigger?: React.ReactNode;
}) {
  const dispatch = useAppDispatch();
  const { isActing } = useAppSelector((state) => state.quotes);
  const [skipEmail, setSkipEmail] = useState(false);

  const resend = quote.status !== "draft";
  const email = quote.client?.email ?? null;
  // With no address on the client there is nothing to email, so the choice is not offered
  // as a choice: the PDF is stored and the quote is marked sent either way.
  const canEmail = !!email;

  const close = () => {
    onOpenChange(false);
    setSkipEmail(false);
  };

  const send = () => {
    dispatch(
      reqToSendQuote({
        data: {
          id: quote.id,
          values: skipEmail || !canEmail ? { skip_email: true } : {},
        },
        onSuccess: (sent: QuoteDetail) => {
          notify(
            skipEmail || !canEmail
              ? `Quote ${sent.quoteNumber} is marked as sent. The PDF is ready to download.`
              : `Quote ${sent.quoteNumber} is on its way to ${email}.`,
            { type: "success" },
          );
          onSent?.(sent);
          close();
        },
        onFailure: (error: any) =>
          notify(quoteErrorMessage(error, "Couldn't send that quote"), { type: "error" }),
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      {trigger}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{resend ? "Send this quote again?" : "Send this quote?"}</DialogTitle>
          <DialogDescription>
            Quote {quote.quoteNumber} for {formatMinor(quote.totalMinor, quote.currency)} goes
            to {quote.client?.companyName ?? "the client"}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {resend && (
            <Alert>
              <AlertTitle>This quote has already gone out</AlertTitle>
              <AlertDescription>
                Sending it again replaces the copy the client has. Nothing is owed on a
                quote, so there is no harm in a second copy — but make sure the terms are
                the ones you want them to see.
              </AlertDescription>
            </Alert>
          )}

          {canEmail ? (
            <div className="flex items-start gap-2">
              <Checkbox
                id="quote-skip-email"
                checked={skipEmail}
                onCheckedChange={(checked) => setSkipEmail(checked === true)}
                disabled={isActing}
              />
              <div className="space-y-1">
                <Label htmlFor="quote-skip-email" className="font-normal">
                  Don&apos;t email it — I&apos;ll hand it over myself
                </Label>
                <p className="text-xs text-muted-foreground">
                  The quote is still marked as sent and the PDF is still made, ready to
                  download or print.
                </p>
              </div>
            </div>
          ) : (
            <Alert variant="warning">
              <MailX className="size-4" aria-hidden />
              <AlertTitle>No email address for this client</AlertTitle>
              <AlertDescription>
                The quote will be marked as sent and its PDF made, but nothing will be
                emailed. Add an address to the client if you want it sent for you.
              </AlertDescription>
            </Alert>
          )}

          {canEmail && !skipEmail && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Mail className="size-4" aria-hidden />
              {email}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={isActing}>
            Cancel
          </Button>
          <Button onClick={send} disabled={isActing}>
            {isActing && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
            {resend ? "Send again" : "Send it"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
