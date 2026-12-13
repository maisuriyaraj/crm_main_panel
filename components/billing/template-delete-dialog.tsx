"use client";

import { useEffect, useState } from "react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToDeleteInvoiceTemplate } from "@/lib/store/slices/invoiceTemplatesSlice";
import {
  TEMPLATE_ERROR,
  templateErrorCode,
  templateErrorMessage,
  type InvoiceTemplate,
} from "@/lib/invoice-templates/types";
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Deleting a template. Two things make this more than a confirm box:
//
//   - Deleting the DEFAULT needs another template to take over, unless it is the last
//     one left. The server refuses without one, and this asks for it up front rather
//     than letting that refusal reach the screen as an error.
//   - Nothing already sent is affected. That is the question people actually have here,
//     so it is answered before they press the button.
export function TemplateDeleteDialog({
  template,
  templates,
  onClose,
  onDeleted,
}: {
  // Null closes the dialog.
  template: InvoiceTemplate | null;
  templates: InvoiceTemplate[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const dispatch = useAppDispatch();
  const { isActing } = useAppSelector((state) => state.invoiceTemplates);
  const [replacement, setReplacement] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const others = templates.filter((row) => row.id !== template?.id);
  // The server asks for a replacement only when the default goes and others remain.
  // The last template needs none: an organization with no templates has no default,
  // which is a real state and the one every pre-template invoice is in.
  const needsReplacement = !!template?.isDefault && others.length > 0;

  useEffect(() => {
    setError(null);
    setReplacement(needsReplacement && others.length === 1 ? others[0].id : "");
  }, [template?.id, needsReplacement, others.length]);

  const remove = async () => {
    if (!template) return;
    setError(null);
    if (needsReplacement && !replacement) {
      setError("Choose which template becomes your default first.");
      return;
    }

    const action = await dispatch(
      reqToDeleteInvoiceTemplate({
        data: { id: template.id, replacementDefaultId: needsReplacement ? replacement : null },
        onFailure: (failure) => {
          const code = templateErrorCode(failure);
          // The server refuses to leave an organization with templates but no default.
          // Said as what to do next, not as a fault: the dialog can ask right here.
          if (code === TEMPLATE_ERROR.replacementRequired) {
            setError("Pick a new default first — one of your templates has to be the default one.");
            return;
          }
          setError(templateErrorMessage(failure, "Couldn't delete that template."));
        },
      }),
    );
    if (reqToDeleteInvoiceTemplate.fulfilled.match(action)) {
      notify("Template deleted.", { type: "success" });
      onDeleted();
    }
  };

  return (
    <Dialog open={!!template} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {template?.name}?</DialogTitle>
          <DialogDescription>
            Invoices you have already sent keep the look they were sent with, so none of them changes. Drafts using
            this template fall back to your default.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Couldn&apos;t delete this</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {needsReplacement && (
          <div className="space-y-1.5">
            <Label htmlFor="template-replacement">Which template becomes your default?</Label>
            <Select value={replacement} onValueChange={setReplacement}>
              <SelectTrigger id="template-replacement">
                <SelectValue placeholder="Choose a template" />
              </SelectTrigger>
              <SelectContent>
                {others.map((row) => (
                  <SelectItem key={row.id} value={row.id}>
                    {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              This one is your default, so another has to take over before it can go.
            </p>
          </div>
        )}

        {!needsReplacement && template?.isDefault && (
          <Alert>
            <AlertTitle>This is your last template</AlertTitle>
            <AlertDescription>
              Deleting it leaves you with none, so new invoices go back to the built-in look until you make another.
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button type="button" variant="destructive" onClick={remove} disabled={isActing}>
            {isActing ? "Deleting…" : "Delete template"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
