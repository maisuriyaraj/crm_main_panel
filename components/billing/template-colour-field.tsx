"use client";

import { useEffect, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// A colour on an invoice template. Two ways in, because both are how people actually
// pick one: the swatch for choosing by eye, the text box for pasting a brand's hex.
//
// These colours are the tenant's own data printed on their invoices, not part of this
// app's theme, so the swatch has to show the exact value and is set with an inline
// style. Every other colour in the panel comes from a theme token.
export function TemplateColourField({
  id,
  label,
  help,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  help: string;
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
}) {
  // The text box is kept separately while it is being typed in: "#1a2" is a reasonable
  // thing to have halfway through and must not be rejected or auto-corrected yet.
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);

  const valid = /^#[0-9a-f]{6}$/i.test(typed);

  const commit = (next: string) => {
    const trimmed = next.trim();
    if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
      onChange(trimmed.toLowerCase());
      return;
    }
    // Not a colour: the field goes back to the value that is actually saved rather
    // than leaving something behind that will not be sent.
    setTyped(value);
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          id={id}
          value={valid ? typed : value}
          onChange={(event) => {
            setTyped(event.target.value);
            onChange(event.target.value.toLowerCase());
          }}
          disabled={disabled}
          className="size-9 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={label}
        />
        <Input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit(typed);
            }
          }}
          disabled={disabled}
          // Six digits and the hash. Longer input is a paste of something else.
          maxLength={7}
          spellCheck={false}
          className="h-9 w-28 font-mono text-sm"
          aria-describedby={`${id}-help`}
        />
      </div>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {help}
      </p>
    </div>
  );
}
