# Invoice actions
**SRS section:** 7.4 · **Requirement IDs:** BI-A1, BI-A2, BI-A3 · **Priority:** Must 2, Should 1 · **Feature flag:** billing_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/billing/invoice-actions/spec.md)
**Overall status in this project:** ✅ (3 of 3 requirements implemented)

## Summary
The actions on an invoice — download, print, email, status changes, duplicate, void, receipt — plus the Viewed badge and the bulk bar on the invoices list. Built on the invoice screens the Create/Edit Invoice feature (SRS 7.3) already put in place. Used by Accountant, Tenant Admin.

**This spec previously claimed "0 of 3 implemented — no billing page, component, slice or sidebar item; 'Invoice' appears only in marketing copy."** That was wrong. A complete invoice UI already existed: list, detail, new, edit, an approvals queue and 19 billing components, including a void dialog that already collected a reason. The table below separates what reconciliation found from what was added.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| BI-A1 | Download PDF, print, send by email (with PDF attached and a pay-online link), mark as sent, mark as paid, duplicate, void/cancel (with reason), convert to receipt. | Must | ✅ | All eight, on the detail page (`app/[orgnization]/settings/billing-invoices/[invoiceId]/page.tsx`). Pre-existing: Download PDF (`openInvoicePdf`), "Send to client" / "Submit for approval" (the label follows the org's approval switch), "Approve and send", "Record a payment" (`invoice-payment-dialog.tsx`), Void (`invoice-void-dialog.tsx`, reason required). Added: Print (`printInvoicePdf`), Duplicate (`reqToDuplicateInvoice`, then navigates to the new draft), Convert to receipt (`openInvoiceReceipt`). The email is the backend's queued send, which now carries the pay-online link. | Mark-as-sent and mark-as-paid are the existing Send and Record-a-payment buttons, which call `submit` and `payments` — see Decisions. There is no per-row actions menu on the list; see the gap noted below. |
| BI-A2 | Track "Viewed" when the client opens the online invoice link. | Should | ✅ | New. `ViewedBadge` in `components/billing/invoice-status-badge.tsx`, drawn on the detail heading and in the list's Status cell from the `viewed` / `viewedAt` fields now mapped in `lib/invoices/mappers.ts`. New `viewed` badge variant and `--viewed` colour token (purple, as the SRS names) in `components/ui/badge.tsx` and `app/globals.css`. | A badge beside the status, never a status value — see Decisions. This also closes the Viewed gap left open by [invoices list](../invoices-list/spec.md). |
| BI-A3 | Bulk actions: email, print, export (ZIP of PDFs or CSV), status update, delete drafts. | Must | ✅ | New. `components/billing/invoice-bulk-bar.tsx`, wired to the invoice-specific `POST /billing-invoices/bulk` through `reqToBulkInvoiceAction` and `downloadInvoiceBulkExport`. Row tick boxes and select-all-matching come from the existing `ServerList` selection support (`selection` / `onSelectionChange` + a `select` column), the same mechanism the Leads list uses. | Print and Export are one ZIP request rather than N tabs, and status update offers only the two transitions the API accepts — see Decisions. |

## What already existed before this feature

Reconciliation of the panel, before anything was written:

- **The whole invoice UI.** `app/[orgnization]/settings/billing-invoices/` already held the list, detail, new, edit and approvals pages, and `components/billing/` held 19 components.
- **The detail page's action bar** already had Download PDF, Submit/Send (label driven by `invoice.requiresApproval`), Approve and send, Record a payment, Void, Edit, Take a number and Delete, each gated by both `can(...)` and the server's `invoice.actions` capability object.
- **`invoice-void-dialog.tsx`** already required a 3–500 character reason and disabled its confirm button without one. It was extended with a `count` prop for the bulk case rather than duplicated.
- **The detail page already treated submit as "mark as sent"**, reporting *"Sent to {email}"* or *"Marked as sent. This client has no email address, so nothing was emailed."* — which independently confirmed the backend decision not to add wrapper routes.
- **`ServerList` already supported selection**, including the "all matching" affordance and its count. No new table or selection machinery was needed; the invoices list simply had not opted in.
- **Genuinely missing:** Print, Duplicate, Convert to receipt, the Viewed badge, row tick boxes on the invoices list, and every bulk action.

## Decisions

### Mark as sent and mark as paid are the existing buttons
Neither got a new button or a new route. "Send to client" calls `POST /:id/submit`, which sends or queues for approval according to the organization's own setting; "Record a payment" calls `POST /:id/payments`, which sets `paid` only when the balance actually reaches zero. The backend deliberately has no `mark-sent` or `mark-paid` route, because the first would bypass the approval switch and the second would let an invoice read `paid` with no receipt behind it. The panel's labels already matched; nothing was changed.

### Print reuses the download, and nothing else
`printInvoicePdf` calls `openInvoicePdf` with a different `open` callback — a new tab instead of a navigation — so the browser's own PDF viewer and its print dialog do the work. No second pipeline, no duplicated signing logic, no print stylesheet.

### Viewed is a badge, not a status
`ViewedBadge` sits beside `InvoiceStatusBadge` rather than becoming one of its values, following the same reasoning as the existing `PartlyPaidNote`: a client can open an invoice and still not pay it, so an overdue invoice that has been read is still overdue. Folding Viewed into the status would hide the fact that matters.

No "Not viewed" badge is drawn. A null `viewedAt` means nothing was recorded, which is also true of every invoice sent before the feature existed, so claiming the client ignored it would be asserting something unknown.

The `--viewed` token was added to both `:root` and `.dark` and registered under `@theme inline`, per the theming rule; the badge uses a new CVA variant rather than inline colours.

### Bulk Print and Export are one request
The bulk bar offers "Print / Export PDFs" (a ZIP) and an "Export as…" choice of ZIP or CSV. Both are one POST that answers a file, turned into a blob URL and clicked as a download.

The alternative — opening each selected invoice's PDF in its own tab — was rejected: popup blockers stop the second window onward, and twenty tabs each raising a print dialog is not a usable screen. One archive is something the browser already knows how to handle, and the user prints from it.

### The selection is dropped whenever the list moves
A selection belongs to the list it was made against, so it is cleared on any filter change, search change, sort change, page change and page-size change. Carrying it over would mean acting on invoices the member never looked at.

For "all matching", the count the member was shown travels as `expected_count`; the server re-counts and answers 409 `COUNT_CHANGED` if the list has moved, which the bar reports as "The list changed while this was open. Reload and choose again." rather than as a failure.

The search box is deliberately excluded from `bulkFilters`: the API refuses a bulk action carrying a text search, because its search spans the client table and a plain `WHERE` would match a wider set than the rows on screen.

### Refusals are shown per invoice, not hidden behind a count
Every bulk action answers one row per invoice. The bar reports successes and then names up to three refusals with their reasons ("INV/2026/0042: A payment has been recorded against this invoice…"), because "4 could not be updated" is not something anybody can act on.

For Delete drafts, the refusal is also predicted *before* the request: a ticked selection shows "3 of these are not an unnumbered draft and will be left alone", and the button is disabled when none of the ticked rows is deletable. With "all matching" no such claim is made, because the rows on screen are one page of many and the server has the last word.

### Bulk status update offers two transitions
Only "Mark overdue" and "Void…", matching exactly what the API accepts. Paid is absent because it needs a receipt's amount, date and method, which one shared value cannot supply; sending is absent because it runs the approval and credit-limit checks per invoice and may need a confirmation a bulk action cannot answer. Voiding reuses the single-invoice dialog, so the reason is required identically for one invoice or forty.

### Each bulk button checks its own permission
The tick boxes appear if the member can do any bulk action; each button then checks the key its single-invoice equivalent needs (`invoices.send`, `invoices.void`, `invoices.delete`, `invoices.view`), matching the API's own per-action check. A button that would be refused is not shown.

## Known gap

**There is no per-row actions menu on the invoices list.** The SRS's BI-L1 names an "Actions" column, and this feature's brief asked for the BI-A1 menu in it as well as on the detail page. The list currently opens the invoice on row click and has no `actions` column at all, so adding one means introducing a `DropdownMenu` per row and re-deriving each action's enablement from the row (a list row carries `status` and `invoiceNumber`, but not the detail page's `invoice.actions` capability object).

That was left out rather than half-built: every BI-A1 action is reachable on the detail page one click away, and a per-row menu whose enablement logic disagreed with the server's capability object would be worse than none. Closing it properly means either having the list rows carry `actions` from the API, or accepting a second place where "can this invoice be voided?" is decided — a choice worth making deliberately, not in passing.

## Out-of-SRS behaviour
- `invoiceDetailRoute` was added to `lib/constants.ts`; Duplicate needed to navigate to the new draft and only the edit route helper existed.
- The void dialog takes an optional `count`, re-wording its title, body and confirm button for a bulk void instead of naming one invoice.
- The bulk bar's export offers CSV as well as ZIP, which the SRS lists under BI-A3 but which no screen previously exposed.

## Testing
**No tests were written or run for this feature**, at the developer's explicit instruction — no `npm test`, `tsc` or `lint` on either project, and **nothing was opened in a browser**. No screen in this feature has been rendered, clicked or looked at. A `tsc` run was attempted once and correctly refused by the sandbox; it was not retried.

Untested risks, in the order they would hurt:

1. **The void dialog's reason requirement.** Its confirm button is disabled below three characters (`canSubmit`), and the bulk path depends on that same guard plus the API's own refusal. The nested conditional in the dialog's description was restructured by hand to add the bulk wording; a JSX/ternary mistake there would break the dialog for the single-invoice case too, which is pre-existing, working behaviour. **This is the riskiest edit in the panel half.**
2. **The bulk bar's draft-only delete filtering.** The pre-flight count (`draftCount` / `notDraftCount`) is derived on the client from `status === "draft" && !invoiceNumber`, and must agree with the server's per-row refusal. If the two disagree the member is told one thing and shown another.
3. **The print/export UX choice.** Whether a blob download of a streamed ZIP actually completes in the browser, whether the filename lands correctly (it is set client-side, since `Content-Disposition` is not readable cross-origin without the API exposing it), and whether `URL.revokeObjectURL` after 60 seconds is long enough for a large archive.
4. **The new `viewed` badge variant and colour token.** `border-viewed/50 bg-viewed/15` depends on `--color-viewed` being picked up by Tailwind v4's `@theme inline`; if the token was registered wrongly the badge renders unstyled rather than failing loudly.
5. **Selection lifecycle.** That the selection really is dropped on every filter, sort and page change, and that `ServerList`'s select-all-matching count matches what the server re-counts.
6. **The blob error path.** Both blob routes (receipt, bulk export) answer bytes on success and a JSON envelope on failure, which axios would hand back as an unreadable `Blob`. `rethrowBlobError` reads it back as text and re-parses it so the server's actual reason reaches the toast. That recovery has never been triggered.
