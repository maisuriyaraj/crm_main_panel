"use client";

import { useState } from "react";
import { Check, Copy, CreditCard, Link2, Loader2 } from "lucide-react";

import { apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToCancelInvoicePaymentLink,
  reqToCreateInvoicePaymentLink,
} from "@/lib/store/slices/invoicesSlice";
import type { InvoicePaymentAttempt, PaymentAttemptStatus } from "@/lib/invoices/types";
import { useDateFormat } from "@/hooks/useDateFormat";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

// SRS 7.5 (BI-P4): the online payment links asked for against one invoice.
//
// **Creating a link does not mark anything paid.** The gateway tells OrbitOps over its
// webhook, and that is the only thing that records a payment — which is why there is no
// "mark this paid" button here, however convenient one would be.
//
// The URL is answered only by the call that creates the link: it is never in the list,
// because anyone holding it can pay the invoice. So it is shown once, to the person who
// just made it, for them to copy and send.

const STATUS_LABEL: Record<PaymentAttemptStatus, string> = {
  created: "Waiting to be paid",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Withdrawn",
  expired: "Expired",
};

const STATUS_VARIANT: Record<PaymentAttemptStatus, "default" | "secondary" | "outline" | "destructive"> = {
  created: "default",
  paid: "secondary",
  failed: "destructive",
  cancelled: "outline",
  expired: "outline",
};

const PROVIDER_LABEL: Record<string, string> = {
  razorpay: "Razorpay",
  stripe: "Stripe",
  paypal: "PayPal",
};

export function InvoicePaymentLinks({
  invoiceId,
  attempts,
  canCreate,
  gatewayAvailable,
  onChanged,
}: {
  invoiceId: string;
  attempts: InvoicePaymentAttempt[];
  // The API's own `actions.createPaymentLink`: a gateway is on, the invoice is sent and
  // something is still owed. Never worked out here, so the button and the route cannot
  // disagree about what is allowed.
  canCreate: boolean;
  gatewayAvailable: boolean;
  onChanged: () => void;
}) {
  const dispatch = useAppDispatch();
  const { isActing } = useAppSelector((state) => state.invoices);
  const { formatDate } = useDateFormat();
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<InvoicePaymentAttempt | null>(null);
  const [copied, setCopied] = useState(false);
  const [cancelling, setCancelling] = useState<InvoicePaymentAttempt | null>(null);

  const live = attempts.find((row) => row.status === "created");

  const create = async () => {
    setError(null);
    const action = await dispatch(
      reqToCreateInvoicePaymentLink({
        data: { id: invoiceId },
        onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't create a payment link.")),
      })
    );
    if (reqToCreateInvoicePaymentLink.fulfilled.match(action)) {
      // Held in local state, because this is the only moment the URL exists anywhere in
      // the panel: reloading the invoice below will not bring it back.
      setFresh(action.payload);
      setCopied(false);
      notify("Payment link created.", { type: "success" });
      onChanged();
    }
  };

  const cancel = async () => {
    if (!cancelling) return;
    setError(null);
    const action = await dispatch(
      reqToCancelInvoicePaymentLink({
        data: { id: invoiceId, attemptId: cancelling.id },
        onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't withdraw that link.")),
      })
    );
    if (reqToCancelInvoicePaymentLink.fulfilled.match(action)) {
      notify("Payment link withdrawn.", { type: "success" });
      if (fresh && fresh.id === cancelling.id) setFresh(null);
      onChanged();
    }
    setCancelling(null);
  };

  const copy = async () => {
    if (!fresh?.paymentUrl) return;
    try {
      await navigator.clipboard.writeText(fresh.paymentUrl);
      setCopied(true);
      notify("Link copied.", { type: "success" });
    } catch {
      // Some browsers refuse the clipboard without a user gesture they recognise. The
      // link is on screen and selectable, so this is a nuisance rather than a failure.
      setError("Couldn't copy automatically — select the link and copy it.");
    }
  };

  // Nothing at all to say: no gateway, and nobody has ever asked for a link. Drawn as
  // nothing rather than as an empty card, so an invoice that never used online payment
  // looks exactly as it did before this feature existed.
  if (!gatewayAvailable && attempts.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <CreditCard className="size-4 text-primary" aria-hidden /> Online payment
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {error && (
          <Alert variant="destructive">
            <AlertTitle>Couldn&apos;t do that</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Shown once, immediately after creating the link. This is the only place the
            URL ever appears, so it is made easy to copy and says so. */}
        {fresh?.paymentUrl && (
          <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
            <p className="font-medium">Send this link to your client</p>
            <div className="flex gap-2">
              <Input
                readOnly
                value={fresh.paymentUrl}
                className="font-mono text-xs"
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button variant="outline" size="sm" onClick={copy}>
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                <span className="sr-only">Copy the payment link</span>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Copy it now — for safety it isn&apos;t shown again. It also goes out in the next invoice email, and your
              client can pay from the invoice link they already have.
            </p>
          </div>
        )}

        {attempts.length === 0 ? (
          <p className="text-muted-foreground">
            No payment link has been created for this invoice.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {attempts.map((attempt) => (
              <li key={attempt.id} className="flex flex-wrap items-baseline justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    {attempt.amount || attempt.amountMinor}
                    <span className="text-muted-foreground">
                      · {PROVIDER_LABEL[attempt.provider] ?? attempt.provider}
                    </span>
                    <Badge variant={STATUS_VARIANT[attempt.status]}>{STATUS_LABEL[attempt.status]}</Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {attempt.createdAt ? `Created ${formatDate(attempt.createdAt)}` : null}
                    {attempt.paidAt ? ` · paid ${formatDate(attempt.paidAt)}` : ""}
                    {attempt.status === "created" && attempt.expiresAt
                      ? ` · expires ${formatDate(attempt.expiresAt)}`
                      : ""}
                    {attempt.providerReference ? ` · ${attempt.providerReference}` : ""}
                  </p>
                  {attempt.failureReason && (
                    <p className="text-xs text-muted-foreground">{attempt.failureReason}</p>
                  )}
                </div>

                {attempt.status === "created" && canCreate && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isActing}
                    onClick={() => setCancelling(attempt)}
                  >
                    Withdraw
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canCreate && (
          <>
            <Separator />
            <div className="space-y-2">
              <Button onClick={create} disabled={isActing}>
                {isActing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Link2 className="size-4" aria-hidden />
                )}
                {live ? "Replace the payment link" : "Create a payment link"}
              </Button>
              <p className="text-xs text-muted-foreground">
                {live
                  ? "The link above is withdrawn and a new one created, so your client can never pay twice."
                  : "Your client pays at the gateway and the invoice is marked paid on its own."}
              </p>
            </div>
          </>
        )}

        {/* The real dead end, named: not "this feature doesn't exist" but "you haven't
            set a gateway up", which is something the reader can act on. */}
        {!gatewayAvailable && (
          <p className="text-xs text-muted-foreground">
            No payment gateway is switched on, so this invoice can&apos;t offer a payment link. An owner or admin can
            set one up under Invoice settings → Payment gateways.
          </p>
        )}
      </CardContent>

      <AlertDialog open={!!cancelling} onOpenChange={(open) => !open && setCancelling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw this payment link?</AlertDialogTitle>
            <AlertDialogDescription>
              The link stops working, so a client who still has it can no longer pay with it. Anything already paid is
              unaffected. You can create a new link afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={cancel}>Withdraw</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
