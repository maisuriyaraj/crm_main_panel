"use client";

import * as React from "react";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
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

// The table's inline edit (LD-V1): click the cell, pick a value, done. Used for
// a lead's stage and its owner, which are the two things a member changes most
// often and the two the API's quick-edit route takes.
//
// The change shows at once and is put right from the server's answer, so a row
// never sits waiting on a request; a refusal puts the old value back and says
// why. The caller owns both of those, because only it can save.

export interface InlineOption {
  value: string;
  label: string;
  // A colour dot beside the label, for a stage.
  color?: string;
  // Offered but not choosable, with the reason as its title — a stage that asks
  // for a reason cannot be entered from a table row, so it says so here rather
  // than failing on save.
  disabledReason?: string;
}

interface InlinePickerProps {
  value: string | null | undefined;
  options: InlineOption[];
  onSelect: (value: string) => void;
  // Read-only: the cell then renders as plain text with no affordance.
  disabled?: boolean;
  saving?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  label: string;
  // What to draw when nothing is picked or editing is not allowed.
  children?: React.ReactNode;
  className?: string;
}

export function InlinePicker({
  value,
  options,
  onSelect,
  disabled = false,
  saving = false,
  placeholder = "—",
  searchPlaceholder = "Search…",
  emptyText = "Nothing to choose",
  label,
  children,
  className,
}: InlinePickerProps) {
  const [open, setOpen] = React.useState(false);
  const current = options.find((option) => option.value === value);

  if (disabled) {
    return <span className={className}>{children ?? current?.label ?? placeholder}</span>;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Change ${label}`}
          // The row itself opens the lead, so a click here must not also do that.
          onClick={(event) => event.stopPropagation()}
          className={cn("h-auto max-w-full justify-start gap-1 px-1.5 py-1 font-normal", className)}
        >
          <span className="min-w-0 truncate">{children ?? current?.label ?? placeholder}</span>
          {saving ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-muted-foreground" />
          ) : (
            <ChevronsUpDown className="h-3 w-3 shrink-0 text-muted-foreground" />
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-56 p-0" align="start" onClick={(event) => event.stopPropagation()}>
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.label}
                  disabled={!!option.disabledReason}
                  title={option.disabledReason}
                  onSelect={() => {
                    if (option.disabledReason) return;
                    setOpen(false);
                    if (option.value !== value) onSelect(option.value);
                  }}
                >
                  {option.color && (
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
                  )}
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.value === value && <Check className="h-4 w-4" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
