"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToCreateCreditNote } from "@/lib/store/slices/creditNotesSlice";
import { creditNoteLineToApi, creditNoteToApi } from "@/lib/credit-notes/mappers";
import {
  CREDIT_NOTE_REASONS,
  creditCeilingRefusalOf,
  creditNoteErrorMessage,
  creditNoteReasonLabel,
  type CreditNoteDetail,
} from "@/lib/credit-notes/types";
import { formatMinor, majorToMinor, parseQuantity, type InvoiceDetail } from "@/lib/invoices/types";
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

// SRS 7.6 (BI-X2): raising a credit note against one invoice.
//
// **The lines come from the invoice.** Each row here is a line of the invoice being
// credited, and what is sent is that line's id plus the quantity being credited —
// never a copy of its description, rate or tax rate. The server fills those in from the
// invoice line, which is what makes the tax reversal match what was actually charged,
// slab for slab. Sending our own copies would let a credit note reverse 18% tax on a
// line the invoice charged 5% on.
//
// The totals shown are an estimate for the person's benefit. The server works out the
// real ones, including the tax split, and the created credit note is what it says.

interface DraftLine {
  // Null for a line the invoice holds without its own row, which the payload
  // mapper then leaves off rather than sending a link to nothing.
  invoiceLineItemId: string | null;
  description: string;
  unit: string | null;
  // What the invoice billed, for the ceiling and the sentence under the box.
  invoicedQuantity: number;
  rateMinor: number;
  taxRatePercent: number | null;
  // What this credit note takes off, as typed.
  selected: boolean;
  quantity: string;
}

export function CreditNoteDialog({
  invoice,
  open,
  onOpenChange,
  onCreated,
}: {
  invoice: InvoiceDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Called with the created draft, so the page behind can refresh and say what it did.
  onCreated?: (creditNote: CreditNoteDetail) => void;
}) {
  const dispatch = useAppDispatch();
  const { isSaving, reasons } = useAppSelector((state) => state.creditNotes);

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [reason, setReason] = useState<string>("");
  const [reasonText, setReasonText] = useState("");
  const [notes, setNotes] = useState("");
  const [discount, setDiscount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Reset every time the dialog opens, so a cancelled attempt never leaves its
  // quantities behind for the next one.
  useEffect(() => {
    if (!open) return;
    setLines(
      invoice.lineItems.map((line) => ({
        invoiceLineItemId: line.id,
        description: line.description,
        unit: line.unit,
        invoicedQuantity: line.quantity,
        rateMinor: line.rateMinor,
        taxRatePercent: line.taxRatePercent,
        // Nothing is ticked to begin with: crediting is a deliberate act, and a dialog
        // that opens with every line selected invites crediting a whole invoice by
        // accident.
        selected: false,
        quantity: String(line.quantity),
      })),
    );
    setReason("");
    setReasonText("");
    setNotes("");
    setDiscount("");
    setFormError(null);
  }, [invoice.lineItems, open]);

  const reasonOptions = reasons.length ? reasons : CREDIT_NOTE_REASONS;

  const chosen = lines.filter((line) => line.selected);

  // An estimate only — the server does the real sum, including the tax slabs. Shown so
  // somebody can see roughly what they are about to credit before they commit.
  const estimate = useMemo(() => {
    let net = 0;
    let tax = 0;
    for (const line of chosen) {
      const quantity = parseQuantity(line.quantity);
      if (!quantity) continue;
      const lineNet = Math.round(line.rateMinor * quantity);
      net += lineNet;
      if (line.taxRatePercent) tax += Math.round((lineNet * line.taxRatePercent) / 100);
    }
    const discountMinor = majorToMinor(discount);
    return { net, tax, discountMinor, total: Math.max(0, net - discountMinor + tax) };
  }, [chosen, discount]);

  const creditable = invoice.lineItems.length
    ? // What is left to credit on this invoice. The server refuses anything more, and
      // the dialog says so before the attempt rather than after.
      Math.max(0, invoice.totalMinor - invoice.creditedMinor)
    : 0;

  const overCeiling = estimate.total > creditable;

  const quantityProblem = (line: DraftLine): string | null => {
    if (!line.selected) return null;
    const quantity = parseQuantity(line.quantity);
    if (!quantity || quantity <= 0) return "Enter how much to credit.";
    if (quantity > line.invoicedQuantity) {
      return `The invoice billed ${line.invoicedQuantity}, so you can't credit more than that.`;
    }
    return null;
  };

  const anyQuantityProblem = lines.some((line) => quantityProblem(line) !== null);

  const blockedReason = !chosen.length
    ? "Tick at least one line to credit."
    : anyQuantityProblem
      ? "Check the quantities."
      : !reason
        ? "Choose why this credit note is being raised."
        : estimate.total <= 0
          ? "This credit note comes to nothing, so there is nothing to credit."
          : overCeiling
            ? `That is more than the ${formatMinor(creditable, invoice.currency)} left to credit on this invoice.`
            : null;

  const submit = async () => {
    setFormError(null);
    if (blockedReason) {
      setFormError(blockedReason);
      return;
    }

    const body = creditNoteToApi({
      invoiceId: invoice.id,
      reason,
      reasonText: reasonText.trim() || null,
      notes: notes.trim() || null,
      discountMinor: majorToMinor(discount) || undefined,
      lines: chosen.map((line, index) =>
        creditNoteLineToApi({
          invoiceLineItemId: line.invoiceLineItemId,
          quantity: parseQuantity(line.quantity),
          sortOrder: index,
        }),
      ),
    });

    await new Promise<void>((resolve) => {
      dispatch(
        reqToCreateCreditNote({
          data: body,
          onSuccess: (created) => {
            onCreated?.(created);
            onOpenChange(false);
            resolve();
          },
          onFailure: (failure: any) => {
            // The server's own ceiling refusal carries the figures, which are more
            // exact than the estimate above — it knows the real tax.
            const ceiling = creditCeilingRefusalOf(failure);
            setFormError(
              ceiling && ceiling.creditableMinor !== null
                ? `That is more than this invoice has left to credit. ${formatMinor(
                    ceiling.creditableMinor,
                    invoice.currency,
                  )} can still be credited${
                    ceiling.requestedMinor !== null
                      ? `, and this came to ${formatMinor(ceiling.requestedMinor, invoice.currency)}`
                      : ""
                  }.`
                : creditNoteErrorMessage(failure, "Couldn't raise that credit note"),
            );
            resolve();
          },
        }),
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            Credit note against {invoice.invoiceNumber ?? "this invoice"}
          </DialogTitle>
          <DialogDescription>
            Pick what you are crediting back. This saves as a draft — it changes nothing
            the client owes until you issue it.
          </DialogDescription>
        </DialogHeader>

        {formError && (
          <Alert variant="destructive">
            <AlertTitle>Couldn&apos;t raise this credit note</AlertTitle>
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-4">
          <div className="rounded-lg border">
            <div className="grid grid-cols-[auto_minmax(0,1fr)_110px_120px] items-center gap-2 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
              <span className="sr-only">Credit this line</span>
              <span>Line on the invoice</span>
              <span>Credit how much</span>
              <span className="text-right">Comes to</span>
            </div>
            {lines.map((line, index) => {
              const problem = quantityProblem(line);
              const quantity = parseQuantity(line.quantity);
              const lineNet = line.selected && quantity ? Math.round(line.rateMinor * quantity) : 0;
              return (
                <div key={line.invoiceLineItemId ?? `row-${index}`} className="border-b px-3 py-2 last:border-b-0">
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_110px_120px] items-center gap-2">
                    <Checkbox
                      id={`credit-line-${line.invoiceLineItemId ?? index}`}
                      checked={line.selected}
                      disabled={isSaving}
                      onCheckedChange={(checked) =>
                        setLines((current) =>
                          current.map((row, i) =>
                            i === index ? { ...row, selected: checked === true } : row,
                          ),
                        )
                      }
                    />
                    <Label
                      htmlFor={`credit-line-${line.invoiceLineItemId ?? index}`}
                      className="min-w-0 cursor-pointer font-normal"
                    >
                      <span className="block truncate">{line.description}</span>
                      <span className="block text-xs text-muted-foreground">
                        {line.invoicedQuantity}
                        {line.unit ? ` ${line.unit}` : ""} at{" "}
                        {formatMinor(line.rateMinor, invoice.currency)}
                        {line.taxRatePercent ? ` · ${line.taxRatePercent}% tax` : " · no tax"}
                      </span>
                    </Label>
                    <Input
                      inputMode="decimal"
                      aria-label={`Quantity to credit for ${line.description}`}
                      value={line.quantity}
                      disabled={isSaving || !line.selected}
                      aria-invalid={!!problem}
                      onChange={(event) =>
                        setLines((current) =>
                          current.map((row, i) =>
                            i === index ? { ...row, quantity: event.target.value } : row,
                          ),
                        )
                      }
                    />
                    <span className="text-right text-sm tabular-nums">
                      {line.selected ? formatMinor(lineNet, invoice.currency) : "—"}
                    </span>
                  </div>
                  {problem && <p className="mt-1 text-xs text-destructive">{problem}</p>}
                </div>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="credit-reason">Why</Label>
              <Select value={reason} disabled={isSaving} onValueChange={setReason}>
                <SelectTrigger id="credit-reason">
                  <SelectValue placeholder="Choose a reason" />
                </SelectTrigger>
                <SelectContent>
                  {reasonOptions.map((value) => (
                    <SelectItem key={value} value={value}>
                      {creditNoteReasonLabel(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="credit-discount">
                Discount on the credit note ({invoice.currency})
              </Label>
              <Input
                id="credit-discount"
                inputMode="decimal"
                placeholder="0.00"
                value={discount}
                disabled={isSaving}
                onChange={(event) => setDiscount(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Optional. Reduces what is credited back, and sits outside the tax.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="credit-reason-text">A note on the reason</Label>
            <Input
              id="credit-reason-text"
              placeholder="Optional — what happened, in your own words"
              value={reasonText}
              disabled={isSaving}
              onChange={(event) => setReasonText(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="credit-notes">Notes on the document</Label>
            <Textarea
              id="credit-notes"
              rows={2}
              placeholder="Optional — printed on the credit note"
              value={notes}
              disabled={isSaving}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          {/* An estimate, and said to be one. The server works out the real tax per
              rate slab from the invoice's own lines, so the figure on the saved credit
              note is the one that counts. */}
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Lines credited</span>
              <span className="tabular-nums">{formatMinor(estimate.net, invoice.currency)}</span>
            </div>
            {estimate.discountMinor > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Less discount</span>
                <span className="tabular-nums">
                  − {formatMinor(estimate.discountMinor, invoice.currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax reversed (estimate)</span>
              <span className="tabular-nums">{formatMinor(estimate.tax, invoice.currency)}</span>
            </div>
            <div className="mt-1 flex justify-between border-t pt-1 font-semibold">
              <span>Roughly</span>
              <span className="tabular-nums">{formatMinor(estimate.total, invoice.currency)}</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {formatMinor(creditable, invoice.currency)} of this invoice can still be
              credited. The exact tax is worked out when you save, from what the invoice
              actually charged.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isSaving || !!blockedReason} title={blockedReason ?? undefined}>
            {isSaving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
            Save as draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
