"use client";

import { useRef, useState } from "react";
import { Download, Loader2, Paperclip, Trash2, Upload } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useDateFormat } from "@/hooks/useDateFormat";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  openInvoiceAttachment,
  reqToDeleteInvoiceAttachment,
  reqToUploadInvoiceAttachment,
} from "@/lib/store/slices/invoicesSlice";
import {
  ACCEPT_ATTRIBUTE,
  checkFileBeforeUpload,
  describeUploadError,
  fetchStorageUsage,
  formatBytes,
  type StorageUsage,
} from "@/lib/leads/attachments";
import type { InvoiceAttachment } from "@/lib/invoices/types";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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

// BI-C7's attachments: the purchase order, the contract, the delivery note.
//
// This is the lead-attachment panel scoped to an invoice, and deliberately so:
// the same accepted file types, the same size check before anything is sent, the
// same plan storage limit and its wording, the same signed link asked for on
// every click. A tenant's storage is therefore counted one way, not two.
//
// A voided invoice takes no new files — the API refuses them, so the button goes
// rather than failing when pressed.
export function InvoiceAttachments({
  invoiceId,
  attachments,
  canAttach,
  canManage,
}: {
  invoiceId: string;
  attachments: InvoiceAttachment[];
  // Whether the invoice is in a state that accepts files at all.
  canAttach: boolean;
  // Whether this member may change the invoice. Reading files only needs
  // `invoices.view`; adding or removing one needs `invoices.update`.
  canManage: boolean;
}) {
  const dispatch = useAppDispatch();
  const { formatDate } = useDateFormat();
  const inputRef = useRef<HTMLInputElement>(null);
  // File storage is a plan feature, and the upload route is gated on it, so the
  // button is only offered where it is on — the same gate the lead attachments
  // use, read from the same place.
  const storageOn = useAppSelector((state) => isFeatureOn(state.features, "storage_enabled"));

  const [progress, setProgress] = useState<number | null>(null);
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const pick = () => inputRef.current?.click();

  const upload = async (file: File) => {
    // Fresh usage first, so the "storage is full" message shows real numbers
    // instead of a guess — and so an upload that cannot fit is refused here
    // rather than after the bytes have gone over the wire.
    let current = usage;
    try {
      current = await fetchStorageUsage();
      setUsage(current);
    } catch {
      // Not knowing the usage is not a reason to block an upload: the API
      // enforces the limit itself and will say so.
    }

    const refusal = checkFileBeforeUpload(file, current);
    if (refusal) {
      notify(refusal, { type: "error" });
      return;
    }

    setProgress(0);
    dispatch(
      reqToUploadInvoiceAttachment({
        data: { id: invoiceId, file, onProgress: setProgress },
        onSuccess: () => {
          setProgress(null);
          notify(`${file.name} attached`, { type: "success" });
        },
        onFailure: async (failure) => {
          setProgress(null);
          let latest = current;
          try {
            latest = await fetchStorageUsage();
            setUsage(latest);
          } catch {
            // Keep whatever we had; the message falls back to the API's own.
          }
          notify(describeUploadError(failure, latest, file.size), { type: "error" });
        },
      }),
    );
  };

  const open = async (attachment: InvoiceAttachment) => {
    setOpening(attachment.id);
    try {
      await openInvoiceAttachment(invoiceId, attachment.id);
    } catch (error) {
      notify("That file couldn't be opened. It may have been removed.", { type: "error" });
    } finally {
      setOpening(null);
    }
  };

  const remove = (attachment: InvoiceAttachment) => {
    dispatch(
      reqToDeleteInvoiceAttachment({
        data: { id: invoiceId, attachmentId: attachment.id },
        onSuccess: () => notify(`${attachment.fileName} removed`, { type: "success" }),
        onFailure: () => notify("That file couldn't be removed. Try again in a moment.", { type: "error" }),
      }),
    );
  };

  return (
    <div className="space-y-3">
      {attachments.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nothing attached. A purchase order, a signed contract or a delivery note can go here — it is kept with the
          invoice and is never emailed to the client.
        </p>
      )}

      <ul className="divide-y divide-border">
        {attachments.map((attachment) => (
          <li key={attachment.id} className="flex items-center gap-3 py-2">
            <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{attachment.fileName}</p>
              <p className="truncate text-xs text-muted-foreground">
                {attachment.bytes ? formatBytes(attachment.bytes) : ""}
                {attachment.uploadedBy ? ` · ${attachment.uploadedBy.fullName}` : ""}
                {attachment.createdAt ? ` · ${formatDate(attachment.createdAt)}` : ""}
              </p>
            </div>

            <Button
              variant="ghost"
              size="icon"
              aria-label={`Download ${attachment.fileName}`}
              disabled={opening === attachment.id}
              onClick={() => open(attachment)}
            >
              {opening === attachment.id ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Download className="size-4" aria-hidden />
              )}
            </Button>

            {canManage && canAttach && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${attachment.fileName}`}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove {attachment.fileName}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      It is taken off this invoice and deleted from your storage. This can&apos;t be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep it</AlertDialogCancel>
                    <AlertDialogAction onClick={() => remove(attachment)}>Remove it</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </li>
        ))}
      </ul>

      {progress !== null && (
        <div className="space-y-1">
          <Progress value={progress} />
          <p className="text-xs text-muted-foreground">Uploading… {progress}%</p>
        </div>
      )}

      {canManage && canAttach && storageOn && (
        <>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept={ACCEPT_ATTRIBUTE}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // The input is cleared so attaching the same file twice in a row
              // still fires a change.
              event.target.value = "";
              if (file) upload(file);
            }}
          />
          <Button variant="outline" size="sm" onClick={pick} disabled={progress !== null}>
            <Upload className="mr-2 size-4" aria-hidden />
            Attach a file
          </Button>
          {usage && (
            <p className="text-xs text-muted-foreground">
              {formatBytes(usage.usedBytes)} of {formatBytes(usage.limitBytes)} storage used.
            </p>
          )}
        </>
      )}

      {canManage && !canAttach && (
        <p className="text-xs text-muted-foreground">
          This invoice has been voided, so no more files can be added to it. What is already here stays.
        </p>
      )}
    </div>
  );
}
