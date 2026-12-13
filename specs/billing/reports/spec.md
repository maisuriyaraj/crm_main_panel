# Billing reports
**SRS section:** 7.9 · **Requirement IDs:** BI-R1, BI-R2, BI-R3 · **Priority:** Should 2, Could 1 · **Feature flag:** billing_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/billing/reports/spec.md)
**Overall status in this project:** ✅ (2 of 2 applicable requirements implemented; BI-R3 closed as out of scope)

## Summary
A reports screen under billing settings with a shared date filter, a tab per report, summary cards, charts and tables, and a CSV / Excel / PDF download on each. Used by Accountant, Tenant Admin.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| BI-R1 | Revenue over time, aging report (0–30, 31–60, 61–90, 90+ days), collection rate (paid ÷ billed), revenue by client, revenue by product, tax summary (GSTR-1-ready), payments received. | Should | ✅ | `app/[orgnization]/settings/billing-reports/page.tsx`, `components/billing-reports/` (one component per report plus `reports-view.tsx`), `lib/store/slices/billingReportsSlice.ts`, `lib/billing-reports/` | — |
| BI-R2 | Export every report to CSV, Excel and PDF. | Should | ✅ | `components/billing-reports/report-export-button.tsx` + `lib/billing-reports/export.ts`, over the shared `lib/exports.ts` download path | — |
| BI-R3 | Profit & loss requires expense data, which the briefs do not cover — see open questions. | Could | ➖ | — | **Closed as out of scope.** See "BI-R3 closed" below. |

## BI-R3 closed
Closed on 2026-12-13 at the product owner's direction. There will be no profit & loss tab on this screen under SRS 7.9.

The backend has no expense data to report on — no expense table, model or endpoint — so there is nothing for a UI to show. The SRS flags this against the requirement and leaves it open. See the [backend spec](../../../../crm_backend/specs/billing/reports/spec.md) for the full reasoning.

If it is reopened later it needs its own spec: expense capture screens first, then a P&L report.

## Design notes
- One thunk fetches every report in one request, so the tabs share a period and the same underlying rows and cannot show figures that disagree.
- Money arrives as integer minor units and is formatted with the existing `formatMinor` / `formatMinorShort` helpers; it is never converted to a float for display arithmetic.
- Each report block is per-currency, so every report has its own currency picker and warns when more than one currency is present.
- Date presets include This month, Last month, This quarter and This financial year (1 Apr – 31 Mar, Indian FY). "Group by" offers Automatic, which shows the granularity the server resolved.
- Aging states "As of <today>" and the filter panel notes that aging ignores the chosen dates.
- Charts use the existing recharts wrapper in `components/ui/chart.tsx` — no new charting dependency.
- A null collection rate renders an explanatory sentence, not 0%, because "nothing collectable" is a real answer rather than zero.
- The tax summary carries an alert stating that nothing is filed with the GST portal, plus a block for invoices excluded from the figures (no-GST and zero-rated exports).
- Gated on `can("invoices.view")`, falling back to `<NoAccess>`, which also explains a disabled billing module.
- Report tables use a local `ReportTable` rather than `components/ui/data-table.tsx`; the reason is recorded in `report-shell.tsx`.

## Out-of-SRS behaviour
None found.

## Change Request History
- 2026-12-13 — Built the reports screen for BI-R1 and BI-R2: page, Redux slice, seven report components, shared filters, export dropdown and sidebar entry. Closed BI-R3 as out of scope for lack of expense data, at the product owner's direction. Spec's previous "nothing is built" status was stale.
