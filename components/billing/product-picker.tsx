"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronsUpDown, Loader2, PencilLine } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetProducts } from "@/lib/store/slices/billingProductsSlice";
import { priceWithUnit, taxRateLabel, type BillingProduct } from "@/lib/products/types";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

// BI-C4: the item on an invoice line, "product/service dropdown **or** free
// text". Both are offered here: picking an item fills the line in from the price
// list, and "Type this line in myself" leaves it to be typed.
//
// The list is the products feature's own `GET /app/billing/products`, which
// already answers **active items only** when nothing is asked of it — which is
// exactly BI-PR2's "inactive items are hidden from new invoices". No
// invoice-specific item route was built, and no second catalogue search.
//
// What picking an item does is a **snapshot**: the line copies the name, HSN/SAC
// code, unit, rate and tax rate as they are now and never reads the item again.
// That is why editing or retiring an item later cannot change an invoice that
// has already gone out.
const SEARCH_DEBOUNCE_MS = 300;
const OPTIONS_PER_PAGE = 50;

export function ProductPicker({
  value,
  onPick,
  onFreeText,
  disabled = false,
  // What the trigger shows when no item is chosen: the line's own description,
  // because a typed-in line is a real line and should not read as empty.
  placeholder = "Pick an item or type the line",
}: {
  value: string | null;
  onPick: (product: BillingProduct) => void;
  onFreeText: () => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const dispatch = useAppDispatch();
  const { products, isLoading } = useAppSelector((state) => state.billingProducts);

  const [open, setOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // `status: "active"` is said out loud rather than left to the API's default,
  // so nobody reading this has to know what the default is to be sure an
  // inactive item cannot reach a new invoice.
  useEffect(() => {
    if (!open) return;
    dispatch(reqToGetProducts({ data: { status: "active", search: search.trim() || undefined, per_page: OPTIONS_PER_PAGE } }));
  }, [dispatch, open, search]);

  const current = useMemo(() => products.find((product) => product.id === value) ?? null, [products, value]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          size="sm"
          className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}
        >
          <span className="min-w-0 truncate">{current?.name ?? placeholder}</span>
          {isLoading && open ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          ) : (
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-[320px] p-0" align="start">
        {/* The server searched name, code and description; filtering again here
            would hide rows that matched on something the label does not show. */}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search your products and services..."
            value={searchInput}
            onValueChange={setSearchInput}
          />
          <CommandList>
            <CommandEmpty>{isLoading ? "Looking..." : "No active items match that."}</CommandEmpty>
            <CommandGroup>
              {products.map((product) => (
                <CommandItem
                  key={product.id}
                  value={product.id}
                  onSelect={() => {
                    onPick(product);
                    setOpen(false);
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{product.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {priceWithUnit(product.unitPriceMinor, product.currency, product.unit)} · {taxRateLabel(product.taxRate)}
                      {product.sku ? ` · ${product.sku}` : ""}
                    </p>
                  </div>
                  {product.id === value && <Check className="size-4 shrink-0" aria-hidden />}
                </CommandItem>
              ))}
            </CommandGroup>

            <CommandGroup>
              <CommandItem
                value="__free_text__"
                onSelect={() => {
                  onFreeText();
                  setOpen(false);
                }}
              >
                <PencilLine className="size-4" aria-hidden />
                Type this line in myself
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
