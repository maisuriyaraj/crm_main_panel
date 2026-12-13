"use client";

import { useEffect } from "react";

import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetInvoiceTemplates } from "@/lib/store/slices/invoiceTemplatesSlice";
import { TEMPLATE_CHOICE_DEFAULT, TEMPLATE_CHOICE_NONE } from "@/lib/invoice-templates/types";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Which look one invoice gets (BI-X3).
//
// The two options above the templates are NOT the same thing, and keeping them apart is
// the whole reason this is a picker rather than a plain list:
//
//   "Use my default"      — nothing is decided here. Whatever is the default WHEN THE
//                           INVOICE IS SENT draws it, even if that changes in between.
//   "Use the built-in look" — decided: no template, even though a default exists. The
//                           plain black-and-grey look invoices had before templates.
//
// Both leave the invoice with no template id, so only a deliberate choice of the second
// is remembered — which is what the server keeps its own flag for.
export function InvoiceTemplatePicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const dispatch = useAppDispatch();
  const { templates, isLoaded } = useAppSelector((state) => state.invoiceTemplates);

  // Only once per visit: the same list is on the settings screen, and this is read-only
  // here, so a template added in another tab need not interrupt an invoice being typed.
  useEffect(() => {
    if (!isLoaded) dispatch(reqToGetInvoiceTemplates({ data: null }));
  }, [dispatch, isLoaded]);

  const defaultTemplate = templates.find((template) => template.isDefault) ?? null;
  // A template that was deleted while this invoice sat in a tab: the id is kept as the
  // value so nothing silently changes the invoice's look, and it is named as missing.
  const chosenIsMissing =
    value !== TEMPLATE_CHOICE_DEFAULT &&
    value !== TEMPLATE_CHOICE_NONE &&
    isLoaded &&
    !templates.some((template) => template.id === value);

  return (
    <div className="space-y-1.5">
      <Label htmlFor="invoice-template">Look</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id="invoice-template">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TEMPLATE_CHOICE_DEFAULT}>
            Use my default{defaultTemplate ? ` (${defaultTemplate.name})` : ""}
          </SelectItem>
          <SelectItem value={TEMPLATE_CHOICE_NONE}>Use built-in look (no template)</SelectItem>
          {templates.map((template) => (
            <SelectItem key={template.id} value={template.id}>
              {template.name}
            </SelectItem>
          ))}
          {chosenIsMissing && (
            <SelectItem value={value}>A template that no longer exists</SelectItem>
          )}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        {value === TEMPLATE_CHOICE_NONE
          ? "The plain look, even if you have a default. Chosen on purpose, so adding a default later won't change this invoice."
          : value === TEMPLATE_CHOICE_DEFAULT
            ? defaultTemplate
              ? "Whichever template is your default when this invoice is sent."
              : "You have no templates yet, so this invoice uses the built-in look."
            : chosenIsMissing
              ? "This template has been deleted. Choose another before sending."
              : "This template draws the invoice. It is frozen onto it once sent."}
      </p>
    </div>
  );
}
