"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

// Withdrawing an invoice. It asks the same way a lead's stage change asks for a
// reason — the same shape, the same character count, the same "the reason is
// saved" promise — because this is the same kind of moment: something that
// cannot be undone, where what somebody writes is read by somebody else later.
//
// An invoice is **never deleted**. Its number has been issued and the client may
// be holding it, so the record stays and is marked withdrawn.
const MIN_REASON = 3;
const MAX_REASON = 500;

export function InvoiceVoidDialog({
  open,
  invoiceNumber,
  clientName,
  working = false,
  // "reject" is the approval queue turning an invoice down. It is the same
  // action — there is no route that sends an invoice back to its author to fix —
  // so the dialog says plainly that rejecting withdraws it for good, rather than
  // letting an approver think it goes back for another try.
  purpose = "void",
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  invoiceNumber: string | null;
  clientName: string | null;
  working?: boolean;
  purpose?: "void" | "reject";
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  const trimmed = reason.trim();
  const tooLong = trimmed.length > MAX_REASON;
  const canSubmit = trimmed.length >= MIN_REASON && !tooLong && !working;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onOpenChange(false)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {purpose === "reject" ? "Reject" : "Void"} {invoiceNumber ?? "this invoice"}?
          </DialogTitle>
          <DialogDescription>
            {purpose === "reject" ? (
              <>
                Rejecting withdraws this invoice for good — OrbitOps can&apos;t send one back to its author to fix.
                If it only needs a correction, leave it here and edit it instead: the client hasn&apos;t seen it yet.
              </>
            ) : (
              <>
                {clientName ? `${clientName} will no longer owe this.` : "The client will no longer owe this."} The
                invoice is kept with its number and marked as voided, so your numbering stays whole — nothing is
                deleted. Your client isn&apos;t emailed about it, so tell them yourself in your own words.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="void-reason">
            {purpose === "reject" ? "Why is it being turned down?" : "Why is it being voided?"}
          </Label>
          <Textarea
            id="void-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={purpose === "reject" ? "The rate agreed with this client is lower" : "Raised against the wrong client"}
            rows={3}
            autoFocus
          />
          <p className={tooLong ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {trimmed.length}/{MAX_REASON} characters · saved against the invoice for whoever reads it later
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={working}>
            {purpose === "reject" ? "Leave it waiting" : "Keep it"}
          </Button>
          <Button variant="destructive" disabled={!canSubmit} onClick={() => onConfirm(trimmed)}>
            {working
              ? purpose === "reject"
                ? "Rejecting..."
                : "Voiding..."
              : purpose === "reject"
                ? "Reject and withdraw it"
                : "Void this invoice"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
