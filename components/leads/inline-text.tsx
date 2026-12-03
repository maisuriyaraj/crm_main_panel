"use client";

import * as React from "react";
import { Loader2, Pencil } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Click a value to edit it, Enter or blur saves, Escape puts it back. For the
// single fields on the lead detail that are typed rather than chosen — the
// expected value, for instance — beside the picker that handles the ones that
// are chosen from a list.
//
// It does not save when nothing changed, so tabbing through the detail never
// fires a request. The caller owns the save and the revert, because only it can
// talk to the API.

interface InlineTextProps {
  value: string | number | null | undefined;
  onSave: (value: string) => void;
  label: string;
  // "text" or "number"; a number is sent as typed and the API validates it.
  type?: "text" | "number";
  placeholder?: string;
  saving?: boolean;
  disabled?: boolean;
  // What to draw when not editing — a formatted amount, say, rather than the raw
  // value that goes in the box.
  children?: React.ReactNode;
  className?: string;
}

export function InlineText({
  value,
  onSave,
  label,
  type = "text",
  placeholder = "—",
  saving = false,
  disabled = false,
  children,
  className,
}: InlineTextProps) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState("");

  const asText = value === null || value === undefined ? "" : String(value);

  const start = () => {
    setDraft(asText);
    setEditing(true);
  };

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next === asText.trim()) return;
    onSave(next);
  };

  if (disabled) {
    return <span className={className}>{children ?? (asText || placeholder)}</span>;
  }

  if (editing) {
    return (
      <Input
        autoFocus
        type={type}
        value={draft}
        aria-label={label}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setEditing(false);
          }
        }}
        className={cn("h-7 w-32 px-2 py-0 text-sm", className)}
      />
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={`Change ${label}`}
      onClick={start}
      className={cn("h-auto max-w-full justify-start gap-1 px-1.5 py-0.5 font-normal", className)}
    >
      <span className="min-w-0 truncate">{children ?? (asText || placeholder)}</span>
      {saving ? (
        <Loader2 className="h-3 w-3 shrink-0 animate-spin text-muted-foreground" />
      ) : (
        <Pencil className="h-3 w-3 shrink-0 text-muted-foreground" />
      )}
    </Button>
  );
}
