"use client";

import { useState } from "react";
import { Hourglass } from "lucide-react";

import { apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToWaiveInvoiceLateFee } from "@/lib/store/slices/invoicesSlice";
import { formatMinor, type InvoiceLateFee } from "@/lib/invoices/types";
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
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

// SRS 7.5 (BI-P6): the late fees charged on one invoice.
//
// Waived fees are shown, marked as such, rather than hidden: what was once charged to a
// client stays on the record, which is the same rule the payment history follows about
// reversed receipts.
//
// Draws nothing at all when an invoice has never been charged a fee, so an invoice paid
// on time looks exactly as it did before this feature existed.

export function InvoiceLateFees({
  invoiceId,
  lateFees,
  chargedMinor,
  currency,
  canWaive,
  onChanged,
}: {
  invoiceId: string;
  lateFees: InvoiceLateFee[];
  chargedMinor: number;
  currency: string;
  canWaive: boolean;
  onChanged: () => void;
}) {
  const dispatch = useAppDispatch();
  const { isActing } = useAppSelector((state) => state.invoices);
  const { formatDate } = useDateFormat();
  const [waiving, setWaiving] = useState<InvoiceLateFee | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (lateFees.length === 0) return null;

  const waive = async () => {
    if (!waiving) return;
    setError(null);
    if (reason.trim().length < 3) {
      setError("Say briefly why this fee is being waived.");
      return;
    }

    const action = await dispatch(
      reqToWaiveInvoiceLateFee({
        data: { id: invoiceId, feeId: waiving.id, reason: reason.trim() },
        onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't waive that fee.")),
      })
    );
    if (reqToWaiveInvoiceLateFee.fulfilled.match(action)) {
      notify("Late fee waived.", { type: "success" });
      setWaiving(null);
      setReason("");
      onChanged();
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Hourglass className="size-4 text-primary" aria-hidden /> Late fees
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="divide-y divide-border">
          {lateFees.map((fee) => (
            <li key={fee.id} className="flex flex-wrap items-baseline justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  {fee.amount || formatMinor(fee.amountMinor, fee.currency || currency)}
                  {fee.waived && <Badge variant="outline">Waived</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(fee.chargedOn)}
                  {fee.daysOverdue !== null ? ` · ${fee.daysOverdue} days late` : ""}
                  {/* How it was worked out, so a client's question can be answered
                      without anyone reconstructing the arithmetic. */}
                  {fee.mode === "percent" && fee.percentBp !== null
                    ? ` · ${(fee.percentBp / 100).toFixed(2).replace(/\.?0+$/, "")}%${
                        fee.basisMinor !== null
                          ? ` of ${formatMinor(fee.basisMinor, fee.currency || currency)}`
                          : ""
                      }`
                    : ""}
                </p>
                {fee.waived && fee.waiverReason && (
                  <p className="text-xs text-muted-foreground">Waived: {fee.waiverReason}</p>
                )}
              </div>

              {!fee.waived && canWaive && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isActing}
                  onClick={() => {
                    setWaiving(fee);
                    setReason("");
                    setError(null);
                  }}
                >
                  Waive
                </Button>
              )}
            </li>
          ))}
        </ul>

        <Separator />
        <div className="flex justify-between font-medium">
          <span>Charged in late fees</span>
          <span className="tabular-nums">{formatMinor(chargedMinor, currency)}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Late fees are added to what your client owes. They are never written into the invoice itself, so the
          document your client is holding still says what it always said.
        </p>
      </CardContent>

      <AlertDialog
        open={!!waiving}
        onOpenChange={(open) => {
          if (!open) {
            setWaiving(null);
            setError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Waive this late fee?</AlertDialogTitle>
            <AlertDialogDescription>
              Your client will no longer owe it. The fee stays on this invoice&apos;s record, marked as waived with
              your reason, and the nightly check won&apos;t charge the same period again.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <Label htmlFor="waive-reason">Why are you waiving it?</Label>
            <Textarea
              id="waive-reason"
              value={reason}
              placeholder="Charged in error — the client had paid on time."
              disabled={isActing}
              onChange={(event) => setReason(event.target.value)}
            />
            {error && (
              <Alert variant="destructive">
                <AlertTitle>Couldn&apos;t waive it</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel>Keep the fee</AlertDialogCancel>
            <AlertDialogAction onClick={waive} disabled={isActing}>
              Waive it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
