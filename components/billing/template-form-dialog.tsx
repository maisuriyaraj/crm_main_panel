"use client";

import { useEffect, useState } from "react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToCreateInvoiceTemplate,
  reqToUpdateInvoiceTemplate,
} from "@/lib/store/slices/invoiceTemplatesSlice";
import { templateDesignToApi } from "@/lib/invoice-templates/mappers";
import {
  TEMPLATE_FONT_LABEL,
  templateErrorMessage,
  type InvoiceTemplate,
  type TemplateDesign,
} from "@/lib/invoice-templates/types";
import { TemplateColourField } from "./template-colour-field";
import { TemplateLogoField } from "./template-logo-field";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

// Every block that can be turned off, with the reason somebody would. The HSN column is
// the one with a real consequence for the table, so it says so.
// Only the boolean settings, named as such so the switch below cannot be pointed at a
// colour or the footer text by mistake.
type TemplateToggleKey = {
  [K in keyof TemplateDesign]: TemplateDesign[K] extends boolean ? K : never;
}[keyof TemplateDesign];

const TOGGLES: Array<{ key: TemplateToggleKey; label: string; help: string }> = [
  {
    key: "showLogo",
    label: "Show the logo",
    help: "Turn off to keep the logo on file but leave it off the invoice.",
  },
  {
    key: "showHsnColumn",
    label: "Show the HSN/SAC column",
    help: "Turn off if you sell services and have no codes to print. The space goes to the description.",
  },
  {
    key: "showBankDetails",
    label: "Show your bank details",
    help: "The account details from your billing settings, printed near the bottom.",
  },
  { key: "showNotes", label: "Show notes", help: "The note written on the invoice itself." },
  { key: "showTerms", label: "Show terms", help: "The payment terms written on the invoice itself." },
  {
    key: "showSignatureLine",
    label: "Show a signature line",
    help: "A ruled line marked “Authorised signatory” for a printed copy.",
  },
];

const blankDesign = (defaults: TemplateDesign | null): TemplateDesign =>
  defaults ?? {
    accentColor: "#000000",
    mutedColor: "#555555",
    lineColor: "#cccccc",
    headingFont: "helvetica",
    bodyFont: "helvetica",
    showLogo: true,
    showBankDetails: true,
    showNotes: true,
    showTerms: true,
    showHsnColumn: true,
    showSignatureLine: false,
    footerText: null,
  };

export function TemplateFormDialog({
  open,
  template,
  canManage,
  onClose,
  onSaved,
}: {
  open: boolean;
  // Null means a new template.
  template: InvoiceTemplate | null;
  canManage: boolean;
  onClose: () => void;
  onSaved: (saved: InvoiceTemplate) => void;
}) {
  const dispatch = useAppDispatch();
  const { templates, meta, isSaving } = useAppSelector((state) => state.invoiceTemplates);
  // The row as the store has it, not as it was when the dialog opened: uploading a logo
  // saves straight away, and the logo field has to see `hasLogo` turn true without the
  // dialog being closed and reopened.
  const live = template ? (templates.find((row) => row.id === template.id) ?? template) : null;
  const [name, setName] = useState("");
  const [design, setDesign] = useState<TemplateDesign>(blankDesign(meta?.designDefaults ?? null));
  const [error, setError] = useState<string | null>(null);

  // The form is filled from whatever is being opened each time, so a dialog closed
  // halfway through never leaves last time's values behind.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setName(template?.name ?? "");
    setDesign(template ? { ...template.design } : blankDesign(meta?.designDefaults ?? null));
  }, [open, template, meta]);

  const fonts = meta?.fonts ?? ["helvetica", "times", "courier"];
  const set = <K extends keyof TemplateDesign>(key: K, value: TemplateDesign[K]) =>
    setDesign((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give this template a name, so you can tell it apart from the others.");
      return;
    }

    if (!template) {
      const action = await dispatch(
        reqToCreateInvoiceTemplate({
          data: { name: trimmed, design },
          onFailure: (failure) => setError(templateErrorMessage(failure, "Couldn't create that template.")),
        }),
      );
      if (reqToCreateInvoiceTemplate.fulfilled.match(action)) {
        notify("Template created.", { type: "success" });
        onSaved(action.payload);
      }
      return;
    }

    const action = await dispatch(
      reqToUpdateInvoiceTemplate({
        data: {
          id: template.id,
          // The name only when it changed, so saving a colour cannot trip the
          // "name already taken" check against the template's own name.
          values: {
            ...(trimmed === template.name ? {} : { name: trimmed }),
            design: templateDesignToApi(design),
          },
        },
        onFailure: (failure) => setError(templateErrorMessage(failure, "Couldn't save that template.")),
      }),
    );
    if (reqToUpdateInvoiceTemplate.fulfilled.match(action)) {
      notify("Template saved.", { type: "success" });
      onSaved(action.payload);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{template ? "Edit template" : "New template"}</DialogTitle>
          <DialogDescription>
            How your invoices look. This changes nothing an invoice says — only its logo, colours and which blocks
            are printed. An invoice you have already sent keeps the look it was sent with.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Couldn&apos;t save this</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="template-name">Name</Label>
            <Input
              id="template-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="House style"
              maxLength={100}
              disabled={!canManage}
            />
            <p className="text-xs text-muted-foreground">Only you see this. It is not printed on the invoice.</p>
          </div>

          <TemplateLogoField
            templateId={live?.id ?? null}
            hasLogo={live?.hasLogo ?? false}
            version={live?.updatedAt ?? null}
            canManage={canManage}
          />

          <Separator />

          <div>
            <h4 className="text-sm font-semibold">Colours</h4>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Printed exactly as chosen. Dark colours read best on paper.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <TemplateColourField
                id="template-accent"
                label="Accent"
                help="Headings, the invoice title and the total."
                value={design.accentColor}
                onChange={(hex) => set("accentColor", hex)}
                disabled={!canManage}
              />
              <TemplateColourField
                id="template-muted"
                label="Secondary text"
                help="Your address block, field labels and the footer."
                value={design.mutedColor}
                onChange={(hex) => set("mutedColor", hex)}
                disabled={!canManage}
              />
              <TemplateColourField
                id="template-line"
                label="Rules"
                help="The lines under the table rows and separators."
                value={design.lineColor}
                onChange={(hex) => set("lineColor", hex)}
                disabled={!canManage}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="template-heading-font">Heading font</Label>
              <Select
                value={design.headingFont}
                onValueChange={(value) => set("headingFont", value)}
                disabled={!canManage}
              >
                <SelectTrigger id="template-heading-font">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {fonts.map((font) => (
                    <SelectItem key={font} value={font}>
                      {TEMPLATE_FONT_LABEL[font] ?? font}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-body-font">Body font</Label>
              <Select value={design.bodyFont} onValueChange={(value) => set("bodyFont", value)} disabled={!canManage}>
                <SelectTrigger id="template-body-font">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {fonts.map((font) => (
                    <SelectItem key={font} value={font}>
                      {TEMPLATE_FONT_LABEL[font] ?? font}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Separator />

          <div>
            <h4 className="text-sm font-semibold">What is printed</h4>
            <div className="mt-3 space-y-3">
              {TOGGLES.map((toggle) => (
                <div key={String(toggle.key)} className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <Label htmlFor={`template-${String(toggle.key)}`} className="font-normal">
                      {toggle.label}
                    </Label>
                    <p className="text-xs text-muted-foreground">{toggle.help}</p>
                  </div>
                  <Switch
                    id={`template-${String(toggle.key)}`}
                    checked={design[toggle.key]}
                    onCheckedChange={(checked) => set(toggle.key, checked)}
                    disabled={!canManage}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="template-footer">Footer note</Label>
            <Textarea
              id="template-footer"
              value={design.footerText ?? ""}
              onChange={(event) => set("footerText", event.target.value)}
              placeholder="Thank you for your business."
              maxLength={300}
              rows={2}
              disabled={!canManage}
            />
            <p className="text-xs text-muted-foreground">
              Printed under the totals on every invoice using this template. Leave empty for none.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={!canManage || isSaving}>
            {isSaving ? "Saving…" : template ? "Save template" : "Create template"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
