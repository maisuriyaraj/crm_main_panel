# Invoices list
**SRS section:** 7.2 · **Requirement IDs:** BI-L1, BI-L2, BI-L3 · **Priority:** Must 3 · **Feature flag:** billing_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/billing/invoices-list/spec.md)
**Overall status in this project:** ✅ (3 of 3 — "Viewed" was closed by [invoice actions](../invoice-actions/spec.md), SRS 7.4)

## Summary
The invoices screen at `/{org}/settings/billing-invoices`: the summary cards, the filters and the table. Built alongside the Create/Edit Invoice feature (SRS 7.3) and extended here with the amount filter, the Partly paid badge and per-currency cards. Used by Accountant, Tenant Admin.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| BI-L1 | Columns: Invoice #, Client, Issue date, Due date, Amount, Status badge, Actions menu. | Must | ✅ | `app/[orgnization]/settings/billing-invoices/page.tsx` builds all of them through `ServerList`: invoice number (with "Not numbered yet" for an unnumbered draft and a revision count), client, issued, due (with "N days late"), total, status badge. A row click opens the invoice. | The row opens the detail page rather than carrying a per-row menu; every action lives there, where the invoice's own state decides what is offered. |
| BI-L2 | Filters: date range, status, client, amount range; global search across all fields. | Must | ✅ | Same page: issue-date range, status dropdown from `INVOICE_STATUS_FILTERS`, client dropdown, and the amount range wired to the API's `amount_min`/`amount_max` (typed in rupees, sent in minor units by `toMinorFilter`). A backwards range is said on screen and no request is sent. The search placeholder is built by `searchPlaceholder` from the server's own `meta.search_fields`. | — |
| BI-L3 | Status badges: Draft (grey), Sent (blue), Viewed (purple), Partial (light green), Paid (green), Pending (amber), Overdue (red), Cancelled/Void (dark grey). | Must | ✅ | All eight. Seven are stored/derived statuses in `lib/invoices/types.ts` (`INVOICE_STATUS_LABEL`, `INVOICE_STATUS_VARIANT`) drawn by `components/billing/invoice-status-badge.tsx`; "Partly paid" uses the `success` badge variant — the light form of the Paid token, since that is where it is heading. **Viewed** arrived with BI-A2: `ViewedBadge` in the same file, drawn in the Status cell from the row's `viewed` field, with its own `viewed` badge variant and `--viewed` purple token. | Viewed is a badge beside the status, not a value of it, and so is still not a filter option. See Decisions. |

## Decisions

### The status dropdown is built from what the server can answer
`INVOICE_STATUS_FILTERS` lists the values the API accepts, and the API publishes that same list as `meta.status_filters` on every list response. It is deliberately not the SRS's eight badges: an option the server cannot filter on would simply return an empty table, which reads as a bug rather than as "this is not tracked".

### Viewed is a badge, not a filter or a status
This spec previously recorded Viewed as absent everywhere, on the grounds that nothing tracked whether a client had opened an invoice. BI-A2 changed that: there is now a client-facing link, and opening it records `viewed_at`. The row carries `viewed`, and `ViewedBadge` draws it beside the status badge.

It is still **not** a value of `status` and still **not** in the status dropdown. A client can open an invoice and still not pay it, so an overdue invoice that has been read is still overdue — collapsing the two would hide the fact that matters. The dropdown continues to list only what the server can filter on (`meta.status_filters`), and the server deliberately does not offer Viewed there.

No "Not viewed" badge is drawn either: a null date means nothing was recorded, which is true of every invoice sent before the feature existed, so it must not be shown as proof the client ignored it.

### Partly paid is a badge, not a state the panel can set
The server works it out on every read from the balance, so it can never drift from the payments. The row carries `statusStored` alongside the badge's `status`, and anything reasoning about the lifecycle — such as how many days late an invoice is — reads the stored one. `PartlyPaidNote` still shows the exact paid/owed split beside the amount, which the badge alone cannot convey.

### Amounts are typed in rupees and sent in minor units
Nobody filters invoices in paise. `toMinorFilter` converts and treats an empty or unparseable box as no bound at all rather than as zero, which would otherwise filter everything out.

### Cards are shortened, the table is not
See [summary dashboard](../summary-dashboard/spec.md). A table is read to find an exact figure, so a rounded amount there would be wrong rather than merely brief.

### No column chooser or saved views
Invoices are not on the shared list contract — an invoice has no owner, so no record scope — so SH-L3 and SH-L4 do not reach this screen. The API answers the same pager and empty state, so everything else of the shared list surface is present.

## Out-of-SRS behaviour
- The empty table explains which of three empty cases it is in and offers the matching button, from the server's `meta.empty_state`.
- Somebody without `invoices.create` sees an explanation instead of a dead "New invoice" button; without `invoices.view` the screen is `<NoAccess>` and fires no request.
- A "Waiting for approval" button, with a count, is shown only to somebody holding `invoices.approve`.
- The search placeholder names the fields it actually covers rather than claiming to search everything.
