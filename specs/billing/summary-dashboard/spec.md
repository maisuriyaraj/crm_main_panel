# Billing summary dashboard
**SRS section:** 7.1 · **Requirement IDs:** BI-D1, BI-D2, BI-D3 · **Priority:** Must 3 · **Feature flag:** billing_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/billing/summary-dashboard/spec.md)
**Overall status in this project:** ✅ (3 of 3 implemented)

## Summary
The four summary cards above the invoices table, and the header actions around it. Used by Accountant, Tenant Admin.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| BI-D1 | Four cards for the selected period: Total billed, Paid (green), Pending (amber), Overdue (red). | Must | ✅ | `app/[orgnization]/settings/billing-invoices/page.tsx` draws Billed, Paid, Waiting to be paid and Overdue from `state.invoices.summaries`, over everything the filters match rather than over the page. Overdue turns `text-destructive` when it is non-zero. Mapped by `mapInvoiceSummariesFromApi` in `lib/invoices/mappers.ts`. | The period is the screen's own issue-date filter, so the cards always agree with the rows beneath them. |
| BI-D2 | Large amounts in Indian format with lakh/crore suffix in cards (₹52.30 L) and full comma-grouped amounts in tables (₹25,000.00); other currencies use international grouping. | Must | ✅ | `formatMinorShort` in `lib/clients/types.ts` — ₹ Cr / L / K steps for INR via `en-IN`, `Intl` compact notation for every other currency. Cards use it; the table keeps the existing `formatMinor` for full comma-grouped amounts. Each card carries the exact figure as its hover title. | — |
| BI-D3 | Header: title "Billing — Invoices", global search (⌘K), notification bell, "+ New" dropdown (Invoice, Client, Product, Payment, Credit note), "+ Create Invoice" button. | Must | ✅ | Title and "New invoice" button on the invoices page; global search, bell and the "+ New" menu are in the app shell (`components/layout/create-menu.tsx`), so they are on every screen rather than only this one. The menu's Invoice, Client and Product entries link to their real create screens. | Payment and Credit note cannot be created from a menu — both are shown greyed with a one-line reason. See Decisions. |

## Decisions

### One set of cards per currency
`state.invoices.summaries` is a list, not an object: the API groups totals by each invoice's own currency and never adds across them, and the screen draws one set of cards per row with the currency named above it when there is more than one. An organization that only ever bills in rupees sees exactly one set and no extra heading.

Adding a $1,000 invoice to a ₹1,000 one would give 2,000 of nothing, which is what the previous single-currency card did whenever an organization raised an invoice in anything but its own currency.

The one figure that *is* summed across currencies is the "Waiting for approval" count, because a count of invoices is not an amount — two invoices are two invoices whatever they are billed in.

### Cards are shortened, tables are not
A card is read at a glance and the exact paise do not matter, so ₹52.30 L is right there. A table is read to find a specific amount, so it keeps the full ₹25,000.00. The exact figure is still a hover away on every card, so nothing is actually lost.

Indian money is grouped in lakh and crore: a figure shortened as "₹5.2M" is not how it is read here. Only INR gets that treatment — lakh and crore are not units other currencies are counted in, so those fall through to `Intl`'s own compact notation (K, M, B).

### Payment and Credit note are greyed, not linked
- **Payment** is never raised on its own: it is always money against a particular invoice, and it is recorded from that invoice's page. A menu item that could only drop you on a list and ask you to pick an invoice first is a longer road to the same place, so the menu says "Record a payment from the invoice it is against" instead of linking.
- **Credit note** does not exist anywhere in the product — no screen, no API, no table. It is shown greyed with "Not available yet", so the menu matches what was promised without sending anybody to a screen that was never built.

Both are only shown to somebody holding `invoices.create`; for anyone else they would be two greyed lines about a part of the product they never see.

### The header lives in the shell, not on this page
Global search, the notification bell and "+ New" are app-wide furniture. Putting a second copy on this page would mean two of each on screen at once.

## Out-of-SRS behaviour
- A fifth and sixth figure are shown under the cards when they apply: how many invoices are part paid and how much is still owed on them, and how many drafts exist and what they are worth. A draft belongs in neither Billed nor Pending, because nobody has been billed yet.
- The Paid card counts money actually received, part payments included — not the total of invoices whose status is `paid`.
