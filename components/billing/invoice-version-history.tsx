"use client";

import { useDateFormat } from "@/hooks/useDateFormat";
import { formatMinor, type InvoiceVersion } from "@/lib/invoices/types";

// BI-C8's version history: what changed on an invoice **after** it had gone to
// the client, who changed it and when.
//
// A draft edit writes nothing here, and that is the point rather than a gap:
// nobody outside the organization has seen a draft, so there is nothing to
// account for. A row appears the first time a sent invoice is corrected.
//
// What the server records is the fields that actually moved, with their old and
// new values, so this reads them out rather than saying "edited" and leaving
// somebody to compare two PDFs.

// The field names the server uses, in words. Anything not listed is shown as
// the field's own name rather than hidden: a change nobody can name is still a
// change, and hiding it would be worse than an ugly label.
const FIELD_LABELS: Record<string, string> = {
  client_id: "Client",
  issue_date: "Issue date",
  due_date: "Due date",
  invoice_number: "Invoice number",
  subtotal_minor: "Subtotal",
  discount_minor: "Invoice discount",
  shipping_minor: "Shipping",
  tax_total_minor: "Tax",
  round_off_minor: "Round off",
  round_off_applied: "Round off applied",
  total_minor: "Total",
  tax_mode: "Which GST applies",
  notes: "Notes",
  terms: "Terms",
  line_items: "Lines",
  status: "Status",
};

// Amount fields are in minor units, so they are shown as money; everything else
// is shown as it is. A line change is not spelled out value by value — the
// lines are on the invoice above, and "the lines changed" is the honest summary.
const MONEY_FIELDS = new Set([
  "subtotal_minor",
  "discount_minor",
  "shipping_minor",
  "tax_total_minor",
  "round_off_minor",
  "total_minor",
]);

const valueText = (field: string, value: unknown, currency: string): string => {
  if (value === null || value === undefined || value === "") return "nothing";
  if (MONEY_FIELDS.has(field)) return formatMinor(Number(value), currency);
  if (typeof value === "boolean") return value ? "on" : "off";
  if (Array.isArray(value)) return `${value.length} ${value.length === 1 ? "line" : "lines"}`;
  if (typeof value === "object") return "changed";
  return String(value);
};

export function InvoiceVersionHistory({
  versions,
  currency,
  // Said when there is nothing to show, because an empty history means
  // something specific: this invoice has not been changed since it went out.
  wasSent,
}: {
  versions: InvoiceVersion[];
  currency: string;
  wasSent: boolean;
}) {
  const { formatDateTime } = useDateFormat();

  if (versions.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {wasSent
          ? "Nothing has been changed since this invoice was sent. The copy your client is holding is the current one."
          : "Nothing here yet. Changes are only recorded once an invoice has gone to the client — until then it is yours to edit freely."}
      </p>
    );
  }

  return (
    <ol className="space-y-4">
      {versions.map((entry) => {
        const fields = Object.entries(entry.changedFields ?? {});
        return (
          <li key={entry.id} className="border-l-2 border-border pl-3">
            <p className="text-sm font-medium">Revision {entry.version}</p>
            <p className="text-xs text-muted-foreground">
              {entry.changedBy?.fullName ?? "Someone"} · {formatDateTime(entry.changedAt)}
            </p>

            {fields.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">No field changes were recorded for this revision.</p>
            ) : (
              <ul className="mt-1.5 space-y-0.5 text-sm">
                {fields.map(([field, change]) => (
                  <li key={field}>
                    <span className="text-muted-foreground">{FIELD_LABELS[field] ?? field}: </span>
                    <span className="tabular-nums">{valueText(field, change?.from, currency)}</span>
                    <span className="text-muted-foreground"> → </span>
                    <span className="tabular-nums">{valueText(field, change?.to, currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}
