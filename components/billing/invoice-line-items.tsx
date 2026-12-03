"use client";

import { Plus, Trash2 } from "lucide-react";

import { formatMinor, PRODUCT_UNITS, type BillingProduct } from "@/lib/products/types";
import type { TaxRate } from "@/lib/store/slices/billingSettingsSlice";
import type { InvoiceLineFormValues } from "@/lib/invoices/mappers";
import { emptyLine } from "@/lib/invoices/mappers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProductPicker } from "@/components/billing/product-picker";

// BI-C4: the line items. Item (from the price list or typed in), HSN/SAC code,
// quantity, unit, rate, discount, tax and the amount, with "+ Add item" and a
// delete on every row.
//
// Every row's amount is worked out here as it is typed, by the same rules the
// server uses; what gets saved is whatever the server works out, and the screen
// shows that afterwards.
//
// On a narrow screen each line becomes a labelled block rather than a table row,
// because eight columns of number inputs cannot be used on a phone.

export interface LineError {
  // Which field on which row, as the API names it: "line_items.2.rate_minor".
  index: number;
  field: string;
  message: string;
}

export function InvoiceLineItems({
  lines,
  lineTotals,
  currency,
  taxRates,
  onChange,
  errors = [],
  disabled = false,
}: {
  lines: InvoiceLineFormValues[];
  // One total per line, in the same order, worked out by the caller so the
  // totals panel and the rows can never disagree.
  lineTotals: number[];
  currency: string;
  taxRates: TaxRate[];
  onChange: (lines: InvoiceLineFormValues[]) => void;
  errors?: LineError[];
  disabled?: boolean;
}) {
  const update = (index: number, patch: Partial<InvoiceLineFormValues>) => {
    onChange(lines.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  };

  const addLine = () => onChange([...lines, emptyLine()]);

  // The last row is never removed, only emptied: a form with no rows at all has
  // nothing to type into and reads as broken.
  const removeLine = (index: number) => {
    if (lines.length === 1) {
      onChange([emptyLine()]);
      return;
    }
    onChange(lines.filter((_, position) => position !== index));
  };

  // Picking an item is the snapshot: its name, code, unit, rate and tax rate are
  // copied onto the line now, and the line never reads the item again.
  const pickProduct = (index: number, product: BillingProduct) => {
    update(index, {
      productId: product.id,
      description: product.name,
      hsnSacCode: product.hsnSacCode ?? "",
      unit: product.unit,
      rate: (product.unitPriceMinor / 100).toFixed(2),
      taxRateId: product.taxRate?.id ?? null,
      taxRateName: product.taxRate?.name ?? null,
      taxRatePercent: product.taxRate?.ratePercent ?? null,
    });
  };

  // "Type this line in myself": the item link is dropped, and whatever was
  // copied from it stays as a starting point rather than being wiped — somebody
  // choosing this usually wants to adjust a line, not start again.
  const unlinkProduct = (index: number) => update(index, { productId: null });

  const errorFor = (index: number, field: string) =>
    errors.find((error) => error.index === index && error.field === field)?.message;

  const taxOptionsFor = (line: InvoiceLineFormValues) => {
    // An active rate can always be chosen. A rate the line already carries is
    // offered even if it has since been turned off, because the line keeps the
    // value it was given and taking it away here would quietly change the tax.
    const active = taxRates.filter((rate) => rate.active);
    const carried = line.taxRateId && !active.some((rate) => rate.id === line.taxRateId)
      ? taxRates.find((rate) => rate.id === line.taxRateId)
      : null;
    return carried ? [...active, carried] : active;
  };

  return (
    <div className="space-y-3">
      {/* The header only exists on a wide screen; the narrow layout labels each
          field on the row itself. */}
      <div className="hidden gap-2 px-1 text-xs font-medium text-muted-foreground lg:grid lg:grid-cols-[minmax(0,2.2fr)_90px_80px_90px_110px_100px_minmax(0,1.3fr)_110px_36px]">
        <span>Item or description</span>
        <span>HSN/SAC</span>
        <span>Qty</span>
        <span>Unit</span>
        <span className="text-right">Rate</span>
        <span className="text-right">Discount</span>
        <span>Tax</span>
        <span className="text-right">Amount</span>
        <span />
      </div>

      {lines.map((line, index) => (
        <div
          key={line.key}
          className="grid gap-3 rounded-lg border border-border p-3 lg:grid-cols-[minmax(0,2.2fr)_90px_80px_90px_110px_100px_minmax(0,1.3fr)_110px_36px] lg:items-start lg:gap-2 lg:border-0 lg:p-1"
        >
          {/* Item and description. The picker fills the line in; the text box
              below it is always editable, because BI-C4 allows a typed line and
              allows a copied one to be reworded. */}
          <div className="space-y-1.5">
            <Label className="lg:hidden">Item or description</Label>
            <ProductPicker
              value={line.productId}
              disabled={disabled}
              onPick={(product) => pickProduct(index, product)}
              onFreeText={() => unlinkProduct(index)}
            />
            <Input
              value={line.description}
              disabled={disabled}
              placeholder="What this line is for"
              onChange={(event) => update(index, { description: event.target.value })}
              aria-label={`Line ${index + 1} description`}
            />
            {errorFor(index, "description") && (
              <p className="text-xs text-destructive">{errorFor(index, "description")}</p>
            )}
            {line.productId && (
              <p className="text-xs text-muted-foreground">
                Copied from your price list. Changing the item later won&apos;t change this line.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="lg:hidden">HSN/SAC code</Label>
            <Input
              value={line.hsnSacCode}
              disabled={disabled}
              onChange={(event) => update(index, { hsnSacCode: event.target.value })}
              aria-label={`Line ${index + 1} HSN or SAC code`}
            />
            {errorFor(index, "hsn_sac_code") && (
              <p className="text-xs text-destructive">{errorFor(index, "hsn_sac_code")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="lg:hidden">Quantity</Label>
            <Input
              // Fractional quantities are real — 1.5 hours — to three decimals.
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              className="text-right tabular-nums"
              value={line.quantity}
              disabled={disabled}
              onChange={(event) => update(index, { quantity: event.target.value })}
              aria-label={`Line ${index + 1} quantity`}
            />
            {errorFor(index, "quantity") && <p className="text-xs text-destructive">{errorFor(index, "quantity")}</p>}
          </div>

          <div className="space-y-1.5">
            <Label className="lg:hidden">Unit</Label>
            <Select
              value={line.unit}
              disabled={disabled}
              onValueChange={(unit) => update(index, { unit: unit as InvoiceLineFormValues["unit"] })}
            >
              <SelectTrigger aria-label={`Line ${index + 1} unit`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_UNITS.map((unit) => (
                  <SelectItem key={unit.value} value={unit.value}>
                    {unit.short}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="lg:hidden">Rate</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              className="text-right tabular-nums"
              value={line.rate}
              disabled={disabled}
              onChange={(event) => update(index, { rate: event.target.value })}
              aria-label={`Line ${index + 1} rate`}
            />
            {errorFor(index, "rate_minor") && <p className="text-xs text-destructive">{errorFor(index, "rate_minor")}</p>}
          </div>

          <div className="space-y-1.5">
            <Label className="lg:hidden">Discount on this line</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              className="text-right tabular-nums"
              value={line.discount}
              disabled={disabled}
              placeholder="0.00"
              onChange={(event) => update(index, { discount: event.target.value })}
              aria-label={`Line ${index + 1} discount`}
            />
            {errorFor(index, "discount_minor") && (
              <p className="text-xs text-destructive">{errorFor(index, "discount_minor")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="lg:hidden">Tax</Label>
            <Select
              // "No tax" is a real choice, not a missing value, so it is an
              // option rather than an empty select.
              value={line.taxRateId ?? "none"}
              disabled={disabled}
              onValueChange={(next) => {
                if (next === "none") {
                  update(index, { taxRateId: null, taxRateName: null, taxRatePercent: null });
                  return;
                }
                const rate = taxRates.find((option) => option.id === next);
                update(index, {
                  taxRateId: next,
                  taxRateName: rate?.name ?? null,
                  taxRatePercent: rate?.ratePercent ?? null,
                });
              }}
            >
              <SelectTrigger aria-label={`Line ${index + 1} tax rate`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No tax</SelectItem>
                {taxOptionsFor(line).map((rate) => (
                  <SelectItem key={rate.id} value={rate.id}>
                    {rate.name} ({rate.ratePercent}%){rate.active ? "" : " — turned off"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errorFor(index, "tax_rate_id") && <p className="text-xs text-destructive">{errorFor(index, "tax_rate_id")}</p>}
          </div>

          <div className="space-y-1.5">
            <Label className="lg:hidden">Amount</Label>
            <p className="py-2 text-right text-sm tabular-nums">
              {formatMinor(lineTotals[index] ?? 0, currency)}
            </p>
            {/* Tax is shown in the totals panel, not per line: a GST invoice
                charges tax per rate slab, so a per-line figure would not add up
                to the one that gets filed. */}
          </div>

          <div className="flex justify-end lg:pt-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled}
              onClick={() => removeLine(index)}
              aria-label={`Remove line ${index + 1}`}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      ))}

      <Button type="button" variant="outline" size="sm" onClick={addLine} disabled={disabled}>
        <Plus className="mr-2 size-4" aria-hidden />
        Add item
      </Button>
    </div>
  );
}
