"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Ban, Loader2, QrCode, Send, TriangleAlert } from "lucide-react";

import { API_ERROR_MESSAGES, apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  clearInvoiceEinvoice,
  reqToCancelEinvoice,
  reqToGetInvoiceEinvoice,
  reqToSubmitEinvoice,
} from "@/lib/store/slices/einvoicesSlice";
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
import { Label } from "@/components/ui/label";

// SRS 7.6 (BI-X6): this invoice on the Indian GST portal.
//
// **Draws nothing at all** when the organization has e-invoicing switched off, so an
// invoice belonging to a tenant below the turnover threshold looks exactly as it did.
//
// Two things are deliberately shown rather than hidden:
//   - The portal's own rejection reasons, every one of them. The portal refuses a
//     document with a list, and the accountant needs each code to look it up.
//   - Why an invoice cannot be registered as it stands (a missing HSN code, a GSTIN in
//     the wrong form), because each of those is something the tenant can put right.

const STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for the portal",
  submitting: "Sending to the portal",
  registered: "Registered",
  failed: "Refused by the portal",
  cancelled: "Cancelled",
};

const STATUS_TONE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "default",
  submitting: "default",
  registered: "secondary",
  failed: "destructive",
  cancelled: "outline",
};

// The portal's own cancellation reasons. It takes a code, not free text.
const CANCEL_REASONS = [
  { code: "1", label: "Duplicate" },
  { code: "2", label: "Data entry mistake" },
  { code: "3", label: "Order cancelled" },
  { code: "4", label: "Other" },
];

// A code stored on the row is not an axios error, so it is looked up directly. The
// portal's own message is the fallback: for a rejection it says more than our wording.
const wordsFor = (code: string | null, fallback: string | null) =>
  (code && API_ERROR_MESSAGES[code]) || fallback || null;

export function InvoiceEinvoice({
  invoiceId,
  canSubmit,
}: {
  invoiceId: string;
  // `invoices.send`: registering and cancelling are acts towards the outside world
  // against the organization's own GSTIN, which is the same kind of decision as
  // emailing the invoice to the client.
  canSubmit: boolean;
}) {
  const dispatch = useAppDispatch();
  const { current, isLoading, isActing } = useAppSelector((state) => state.einvoices);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState("2");
  const [remarks, setRemarks] = useState("");

  useEffect(() => {
    if (invoiceId) dispatch(reqToGetInvoiceEinvoice({ data: { invoiceId } }));
    return () => {
      dispatch(clearInvoiceEinvoice());
    };
  }, [dispatch, invoiceId]);

  // Nothing at all until the read says this organization uses e-invoicing.
  if (isLoading && !current) return null;
  if (!current || !current.enabled) return null;

  const record = current.einvoice;
  const reload = () => dispatch(reqToGetInvoiceEinvoice({ data: { invoiceId } }));

  const onSubmit = () => {
    dispatch(
      reqToSubmitEinvoice({
        data: { invoiceId },
        onSuccess: (result) => {
          notify(result.message, { type: "success" });
          reload();
        },
        onFailure: (error: unknown) =>
          notify(apiErrorMessage(error, "Couldn't send this invoice to the GST portal."), { type: "error" }),
      })
    );
  };

  const onCancel = () => {
    dispatch(
      reqToCancelEinvoice({
        data: { invoiceId, reasonCode, remarks: remarks.trim() || undefined },
        onSuccess: () => {
          notify("The IRN was cancelled on the GST portal.", { type: "success" });
          setCancelOpen(false);
          setRemarks("");
          reload();
        },
        onFailure: (error: unknown) =>
          notify(apiErrorMessage(error, "The GST portal would not cancel that IRN."), { type: "error" }),
      })
    );
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle className="text-base">GST e-invoice</CardTitle>
        {record ? (
          <Badge variant={STATUS_TONE[record.status] ?? "outline"}>
            {STATUS_LABEL[record.status] ?? record.status}
          </Badge>
        ) : current.required ? (
          <Badge variant="outline">Not registered</Badge>
        ) : (
          <Badge variant="outline">Not needed</Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {record?.status === "registered" ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2 text-sm">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="space-y-1">
                <p className="font-medium">Registered on the GST portal</p>
                <p className="break-all font-mono text-xs text-muted-foreground">{record.irn}</p>
                {record.ackNo ? (
                  <p className="text-xs text-muted-foreground">
                    Acknowledgement {record.ackNo}
                    {record.ackDate ? ` · ${record.ackDate.slice(0, 10)}` : ""}
                  </p>
                ) : null}
              </div>
            </div>

            {/* The signed QR payload is what has to be printed on the invoice. It is
                shown as the portal's own string rather than drawn as an image: drawing
                it would mean choosing a QR library, and an invoice PDF is generated on
                the server where that choice belongs. */}
            {record.signedQrCode ? (
              <details className="rounded-lg border p-3">
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                  <QrCode className="size-4" /> Signed QR code
                </summary>
                <p className="mt-2 text-xs text-muted-foreground">
                  The portal&apos;s own signed payload. This is what a QR code on the printed
                  invoice has to encode.
                </p>
                <pre className="mt-2 max-h-32 overflow-auto rounded bg-muted p-2 text-[10px] break-all whitespace-pre-wrap">
                  {record.signedQrCode}
                </pre>
              </details>
            ) : null}

            {canSubmit && record.canCancel ? (
              <div className="space-y-2">
                <Button variant="outline" size="sm" onClick={() => setCancelOpen(true)} disabled={isActing}>
                  <Ban className="mr-2 size-4" /> Cancel this IRN
                </Button>
                <p className="text-xs text-muted-foreground">
                  The portal only allows this within 24 hours of registering. After that, issue a
                  credit note instead.
                </p>
              </div>
            ) : canSubmit ? (
              <p className="text-xs text-muted-foreground">
                The portal&apos;s 24-hour cancellation window has passed. Issue a credit note to
                correct this invoice.
              </p>
            ) : null}
          </div>
        ) : null}

        {record?.status === "cancelled" ? (
          <div className="space-y-1 text-sm">
            <p className="font-medium">This IRN was cancelled on the portal</p>
            <p className="break-all font-mono text-xs text-muted-foreground">{record.irn}</p>
            <p className="text-xs text-muted-foreground">
              {record.cancelledAt ? `Cancelled ${record.cancelledAt.slice(0, 10)}` : "Cancelled"}
              {record.cancelRemarks ? ` · ${record.cancelRemarks}` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              A cancelled document cannot be registered again. Raise a new invoice, or a credit
              note against this one.
            </p>
          </div>
        ) : null}

        {record && (record.status === "pending" || record.status === "submitting") ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Sent to the GST portal. The IRN appears here once the portal answers.
          </p>
        ) : null}

        {/* The portal refused it. Every reason it gave, with its own code. */}
        {record?.status === "failed" ? (
          <Alert variant="destructive">
            <TriangleAlert className="size-4" />
            <AlertTitle>The GST portal refused this invoice</AlertTitle>
            <AlertDescription className="space-y-2">
              {record.portalErrors?.length ? (
                <ul className="space-y-1 text-xs">
                  {record.portalErrors.map((reason, index) => (
                    <li key={index}>
                      {reason.code ? <span className="font-mono">{reason.code}: </span> : null}
                      {reason.message}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs">{wordsFor(record.lastErrorCode, record.lastError)}</p>
              )}
              {record.attempts > 1 ? (
                <p className="text-xs">Tried {record.attempts} times.</p>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        {/* Why it cannot be registered as it stands: each one is something the tenant
            can put right, so it is said rather than left to a portal rejection. */}
        {current.refusals.length ? (
          <Alert>
            <TriangleAlert className="size-4" />
            <AlertTitle>This invoice is not ready for the GST portal</AlertTitle>
            <AlertDescription>
              <ul className="space-y-1 text-xs">
                {current.refusals.map((reason, index) => (
                  <li key={index}>{wordsFor(reason.code, reason.message)}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        {canSubmit && current.canSubmit && !current.refusals.length ? (
          <Button size="sm" onClick={onSubmit} disabled={isActing}>
            <Send className="mr-2 size-4" />
            {record?.status === "failed" ? "Send to the portal again" : "Register on the GST portal"}
          </Button>
        ) : null}

        {!canSubmit && !record ? (
          <p className="text-xs text-muted-foreground">
            You need the &quot;Send invoices&quot; permission to register an invoice on the GST
            portal.
          </p>
        ) : null}
      </CardContent>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this IRN on the GST portal?</AlertDialogTitle>
            <AlertDialogDescription>
              This withdraws the registration from the GST portal. The IRN is kept here as a
              record of what was registered and then withdrawn. The portal only allows this
              within 24 hours.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="einvoice-cancel-reason">Reason</Label>
              <select
                id="einvoice-cancel-reason"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                value={reasonCode}
                onChange={(event) => setReasonCode(event.target.value)}
              >
                {CANCEL_REASONS.map((reason) => (
                  <option key={reason.code} value={reason.code}>
                    {reason.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="einvoice-cancel-remarks">Remarks (optional)</Label>
              <Input
                id="einvoice-cancel-remarks"
                value={remarks}
                onChange={(event) => setRemarks(event.target.value)}
                maxLength={255}
              />
            </div>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isActing}>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={onCancel} disabled={isActing}>
              Cancel the IRN
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
