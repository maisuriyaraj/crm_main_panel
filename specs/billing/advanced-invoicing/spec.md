# Advanced invoicing
**SRS section:** 7.6 · **Requirement IDs:** BI-X1, BI-X2, BI-X3, BI-X4, BI-X5, BI-X6 · **Priority:** Should 4, Could 2 · **Feature flag:** billing_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/billing/advanced-invoicing/spec.md)
**Overall status in this project:** 🟡 (BI-X1 and BI-X5 implemented; the BI-X2/X3/X4 rows below are stale and understate what is built)

## Summary
Recurring invoices, credit notes, templates, multi-currency, quotes and e-invoicing. Quotes
(BI-X5) are built: list, form, detail, send, accept/reject and convert-to-invoice, with the
non-blocking total-change warning shown rather than hidden. Used by Accountant, Tenant Admin.

**The table below is partly out of date.** The BI-X2, BI-X3 and BI-X4 rows still read as
nothing-built from the original audit, but credit notes, templates and multi-currency have
all since shipped in this project — see `lib/credit-notes/`, `lib/invoice-templates/` and the
currency fields on the invoice form. Only the BI-X5 row has been brought up to date here,
because that is the only requirement this pass touched; the others need their own audit
rather than a guess.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| BI-X1 | Recurring invoices (weekly, monthly, quarterly, yearly) with start/end and auto-send. | Should | ✅ | `lib/invoice-schedules/` (types, calc, mappers, history), `lib/store/slices/invoiceSchedulesSlice.ts`, `app/[orgnization]/settings/billing-schedules/` (list, new, detail, edit), `components/billing/schedule-*.tsx`, Recurring invoices in `lib/navigation.ts`. | Nothing missing against the requirement. The per-cycle run history is shown from the schedule's `/runs` endpoint: every cycle the worker touched, raised and failed alike, each raised cycle linking to its invoice and each failure carrying the worker's own message with its refusal code and the consecutive-failure streak. Not seen in a browser: dialog interaction and the date pickers are an accepted residual for a manual check. |
| BI-X2 | Credit notes linked to an invoice for refunds and adjustments. | Should | ❌ | — | No billing page, component, slice or sidebar item. "Invoice" appears only in marketing copy on the landing page. |
| BI-X3 | Multiple invoice templates with tenant branding (logo, colours, company and bank details). | Should | ❌ | — | No billing page, component, slice or sidebar item. "Invoice" appears only in marketing copy on the landing page. |
| BI-X4 | Multi-currency invoices with exchange rate captured on the invoice. | Should | ❌ | — | No billing page, component, slice or sidebar item. "Invoice" appears only in marketing copy on the landing page. |
| BI-X5 | Quotes/estimates convertible to invoices. | Could | ✅ | `lib/quotes/`, `lib/store/slices/quotesSlice.ts`, `app/[orgnization]/settings/billing-quotes/` (list, new, detail, edit), `components/billing/quote-*.tsx`, Quotes in `lib/navigation.ts`. | Nothing missing against the requirement. Not seen in a browser: dialog interaction and badge colours are an accepted residual for a manual check. |
| BI-X6 | E-invoicing (IRN and QR code via the Indian GST portal) for tenants above the threshold. | Could | ❌ | — | No billing page, component, slice or sidebar item. "Invoice" appears only in marketing copy on the landing page. |

## Out-of-SRS behaviour
None found.
