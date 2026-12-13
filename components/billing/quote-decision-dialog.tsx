"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToAcceptQuote, reqToRejectQuote } from "@/lib/store/slices/quotesSlice";
import { quoteErrorMessage, type QuoteDetail, type QuoteRow } from "@/lib/quotes/types";
import { formatMinor } from "@/lib/invoices/types";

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
import { Textarea } from "@/components/ui/textarea";

// Recording what the client said. Staff record it, because the client has no login here:
// a quote is usually answered on the phone or by reply, and somebody types in what
// happened.
//
// One dialog for both answers, because they are the same act with the same date field;
// only "no" takes a reason. An answer cannot be changed once recorded — the server
// refuses it — so the dialog says so before it is given rather than after.
export function QuoteDecisionDialog({
  quote,
  decision,
  open,
  onOpenChange,
  onDecided,
}: {
  quote: QuoteRow | QuoteDetail;
  decision: "accept" | "reject";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDecided?: (quote: QuoteDetail) => void;
}) {
  const dispatch = useAppDispatch();
  const { isActing } = useAppSelector((state) => state.quotes);

  const [decidedOn, setDecidedOn] = useState("");
  const [declineReason, setDeclineReason] = useState("");

  const accepting = decision === "accept";

  const close = () => {
    onOpenChange(false);
    setDecidedOn("");
    setDeclineReason("");
  };

  const record = () => {
    const done = (updated: QuoteDetail) => {
      notify(
        accepting
          ? `Quote ${updated.quoteNumber} is marked as accepted. You can turn it into an invoice now.`
          : `Quote ${updated.quoteNumber} is marked as rejected.`,
        { type: "success" },
      );
      onDecided?.(updated);
      close();
    };
    const failed = (error: any) =>
      notify(
        quoteErrorMessage(
          error,
          accepting ? "Couldn't record that the client accepted" : "Couldn't record that the client said no",
        ),
        { type: "error" },
      );

    if (accepting) {
      dispatch(
        reqToAcceptQuote({
          // An empty date box sends nothing, and the server dates the decision today in
          // the organization's own time zone. Sending today's date from the browser
          // instead could be the wrong day for the organization.
          data: { id: quote.id, values: decidedOn ? { decided_on: decidedOn } : {} },
          onSuccess: done,
          onFailure: failed,
        }),
      );
      return;
    }

    dispatch(
      reqToRejectQuote({
        data: {
          id: quote.id,
          values: {
            ...(decidedOn ? { decided_on: decidedOn } : {}),
            // Null clears it rather than leaving a stale reason, so the empty box is sent
            // as an explicit "none given".
            decline_reason: declineReason.trim() ? declineReason.trim() : null,
          },
        },
        onSuccess: done,
        onFailure: failed,
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {accepting ? "The client accepted this quote?" : "The client turned this quote down?"}
          </DialogTitle>
          <DialogDescription>
            Quote {quote.quoteNumber} for {formatMinor(quote.totalMinor, quote.currency)} to{" "}
            {quote.client?.companyName ?? "this client"}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Alert>
            <AlertTitle>This can&apos;t be undone</AlertTitle>
            <AlertDescription>
              {accepting
                ? "An accepted quote can't be edited or answered again — it is the record of what was agreed. If the terms change, raise a new quote."
                : "A rejected quote can't be answered again. If the client changes their mind, raise a new quote from this one's figures."}
            </AlertDescription>
          </Alert>

          {/* An offer that has expired can still be accepted: the server allows it and
              notes that it happened, because a client saying yes a day late is a deal, not
              an error. Saying so here stops somebody assuming they must redo the quote. */}
          {accepting && quote.expired && (
            <Alert variant="warning">
              <AlertTitle>This offer had already run out</AlertTitle>
              <AlertDescription>
                You can still record the acceptance, and it will be noted that it came after
                the offer expired. Check the prices still work for you — the invoice will
                charge today&apos;s tax rates either way.
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="quote-decided-on">
              {accepting ? "When did they accept?" : "When did they say no?"}
            </Label>
            <Input
              id="quote-decided-on"
              type="date"
              value={decidedOn}
              onChange={(event) => setDecidedOn(event.target.value)}
              disabled={isActing}
            />
            <p className="text-xs text-muted-foreground">
              Today, if you leave it blank. Set it if they told you earlier and you are
              catching up.
            </p>
          </div>

          {!accepting && (
            <div className="space-y-1.5">
              <Label htmlFor="quote-decline-reason">Why, if they said (optional)</Label>
              <Textarea
                id="quote-decline-reason"
                value={declineReason}
                onChange={(event) => setDeclineReason(event.target.value)}
                placeholder="Went with a cheaper supplier"
                rows={3}
                maxLength={500}
                disabled={isActing}
              />
              <p className="text-xs text-muted-foreground">
                In their words. It is kept on the quote so you can see later why deals were
                lost.
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={isActing}>
            Cancel
          </Button>
          <Button
            onClick={record}
            disabled={isActing}
            variant={accepting ? "default" : "destructive"}
          >
            {isActing && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
            {accepting ? "They accepted" : "They said no"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
