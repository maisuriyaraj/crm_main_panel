"use client";

import { Info, TriangleAlert } from "lucide-react";

import { formatDay } from "@/lib/ads/format";
import type { AdCurrencyNotice } from "@/lib/ads/insights";
import { Alert, AlertDescription } from "@/components/ui/alert";

// What a converted figure has to admit to. Shown wherever money from more than
// one ad account currency has been added together.
//
// Two separate things are said, because they have different consequences:
// a converted total is still complete but is only as fresh as the rate behind
// it, while an excluded account means the total on screen is missing money and
// nobody can fix that from inside this panel.
export function AdCurrencyNotes({ notice }: { notice: AdCurrencyNotice | null | undefined }) {
  if (!notice) return null;

  const excluded = notice.excluded_accounts ?? [];
  const missingRate = excluded.filter((entry) => entry.currency);

  if (!notice.converted && excluded.length === 0) return null;

  return (
    <div className="space-y-2">
      {notice.converted && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Your ad accounts bill in more than one currency, so these figures were converted to{" "}
            {notice.currency}
            {/* Rates are entered by OrbitOps staff, not fetched, so the date is
                always shown: it is the only way to tell a current rate from one
                set months ago. */}
            {notice.rates_as_of ? ` using rates as of ${formatDay(notice.rates_as_of)}` : " using rates entered by OrbitOps"}.
            {(notice.rates_used?.length ?? 0) > 0 && (
              <span className="block">
                {notice.rates_used
                  .map((rate) => `1 ${rate.from_currency} = ${Number(rate.rate).toLocaleString("en-IN")} ${rate.to_currency}`)
                  .join(" · ")}
              </span>
            )}
          </span>
        </p>
      )}

      {excluded.length > 0 && (
        <Alert variant="destructive" role="status">
          <TriangleAlert aria-hidden />
          <AlertDescription>
            <p>
              {missingRate.length > 0
                ? `No exchange rate is set for ${missingRate
                    .map((entry) => entry.currency)
                    .join(" or ")}, so these ad accounts are left out of the totals above:`
                : "These ad accounts are left out of the totals above:"}
            </p>
            <ul className="mt-1 list-inside list-disc">
              {excluded.flatMap((entry) =>
                entry.accounts.length
                  ? entry.accounts.map((account) => (
                      <li key={`${entry.currency ?? "unknown"}-${account.id}`}>
                        {account.name || account.id}
                        {account.currency ? ` (${account.currency})` : ""} — {entry.reason}
                      </li>
                    ))
                  : [
                      <li key={entry.currency ?? "unknown"}>
                        {entry.currency ?? "An account with no recorded currency"} — {entry.reason}
                      </li>,
                    ],
              )}
            </ul>
            {/* Exchange rates are set by OrbitOps for the whole platform, not
                per organization, so there is nothing here for the member to
                change — only someone to ask. */}
            <p className="mt-1">
              Exchange rates are set by OrbitOps, not in your own settings. Ask OrbitOps support to add
              the missing rate and these accounts will be counted in.
            </p>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

// The plain-words notes the API sends with each answer (why ROAS is missing, why
// WhatsApp is not its own channel, and so on). Kept apart from the currency
// warning above so the two are not repeated together.
export function AdApiNotes({ notes }: { notes: string[] | null | undefined }) {
  if (!notes || notes.length === 0) return null;
  return (
    <ul className="space-y-1 text-xs text-muted-foreground">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}
