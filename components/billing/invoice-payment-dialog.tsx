"use client";

import { useEffect, useState } from "react";

import { todayIso } from "@/lib/invoices/calc";
import {
  PAYMENT_METHODS,
  formatMinor,
  majorToMinor,
  minorToMajorInput,
  type InvoicePaymentMethod,
} from "@/lib/invoices/types";
import type { RecordPaymentInput } from "@/lib/store/slices/invoicesSlice";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

// Recording what a client has paid. **This takes no money** — there is no
// payment gateway in OrbitOps (SRS BI-P4), and nothing here asks a client for
// anything. It writes down a payment that happened somewhere else: a bank
// transfer, a cheque, cash over the counter.
//
// Part payments are allowed on purpose. A client who paid half should be
// recorded as having paid half, not forced into "paid" or "nothing". Paying the
// balance in full is what moves the invoice to paid.
//
// A payment cannot be reversed: that route does not exist. The dialog says so
// before anything is saved, because getting it wrong currently has no undo.
export function InvoicePaymentDialog({
  open,
  balanceMinor,
  currency,
  invoiceNumber,
  working = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  balanceMinor: number;
  currency: string;
  invoiceNumber: string | null;
  working?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (values: RecordPaymentInput) => void;
}) {
  // Pre-filled with the whole balance, which is what most payments are.
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<InvoicePaymentMethod>("bank_transfer");
  const [paidOn, setPaidOn] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setAmount(minorToMajorInput(balanceMinor));
    setMethod("bank_transfer");
    setPaidOn(todayIso());
    setReference("");
    setNote("");
  }, [balanceMinor, open]);

  const amountMinor = majorToMinor(amount);
  const tooMuch = amountMinor > balanceMinor;
  const inFuture = !!paidOn && paidOn > todayIso();
  const canSubmit = amountMinor > 0 && !tooMuch && !inFuture && !working;
  const leaves = Math.max(0, balanceMinor - amountMinor);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onOpenChange(false)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record a payment on {invoiceNumber ?? "this invoice"}</DialogTitle>
          <DialogDescription>
            {formatMinor(balanceMinor, currency)} is still owed. This only writes down a payment you have already
            received — OrbitOps doesn&apos;t collect anything.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="payment-amount">Amount received</Label>
            <Input
              id="payment-amount"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              className="tabular-nums"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              autoFocus
            />
            {tooMuch ? (
              <p className="text-xs text-destructive">
                That&apos;s more than is still owed. The most you can record here is{" "}
                {formatMinor(balanceMinor, currency)} — OrbitOps doesn&apos;t hold a credit for a client.
              </p>
            ) : amountMinor > 0 && leaves > 0 ? (
              <p className="text-xs text-muted-foreground">
                Leaves {formatMinor(leaves, currency)} still owed. The invoice stays open and part paid.
              </p>
            ) : amountMinor > 0 ? (
              <p className="text-xs text-muted-foreground">Pays it in full, so the invoice becomes paid.</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="payment-method">How they paid</Label>
              <Select value={method} onValueChange={(value) => setMethod(value as InvoicePaymentMethod)}>
                <SelectTrigger id="payment-method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payment-date">When</Label>
              <Input
                id="payment-date"
                type="date"
                value={paidOn}
                max={todayIso()}
                onChange={(event) => setPaidOn(event.target.value)}
              />
              {inFuture && <p className="text-xs text-destructive">A payment can&apos;t be dated in the future.</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payment-reference">Reference</Label>
            <Input
              id="payment-reference"
              value={reference}
              placeholder="UTR number, cheque number, anything you can look up later"
              onChange={(event) => setReference(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payment-note">Note</Label>
            <Textarea
              id="payment-note"
              rows={2}
              value={note}
              placeholder="Anything worth remembering about this payment"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          <p className="text-xs text-muted-foreground">
            A recorded payment can&apos;t be undone in OrbitOps yet, so check the amount before you save it.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={working}>
            Cancel
          </Button>
          <Button
            disabled={!canSubmit}
            onClick={() =>
              onConfirm({
                amount_minor: amountMinor,
                method,
                paid_on: paidOn || undefined,
                reference: reference.trim() || null,
                note: note.trim() || null,
              })
            }
          >
            {working ? "Saving..." : "Record this payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
