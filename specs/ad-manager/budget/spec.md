# Budget management
**SRS section:** 6.11 · **Requirement IDs:** AD-B1, AD-B2 · **Priority:** Must 1, Should 1 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/budget/spec.md)
**Overall status in this project:** 🟡 (AD-B1 complete since 2026-12-03, AD-B2 since 2026-12-04; no alert has ever been decided on a real budget, because the figures behind them have never come from a real ad account)

## Summary
Budgets and spend alerts. The spend-vs-budget bar sits in the campaigns table, and the alerts the backend sends arrive in the bell with the rest, with what was already announced shown beside the bar. Used by Marketing Manager, Tenant Admin.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-B1 | Daily and lifetime budget per campaign; spend vs budget bar. | Must | ✅ | `components/ads/budget-bar.tsx`, `components/ads/campaigns-table.tsx` (the `spent` cell), `lib/store/slices/adIntegrationsSlice.ts` (`AdCampaignBudgetProgress`, `budget_spent_percent`) | Built: the "Budget / day" and "Lifetime budget" columns were already there, and the bar now sits under the amount in the Spent cell, drawn from the API's `budget_progress`. It is colour-coded by how close the spend is to the budget — green within budget, amber from 80%, red at 100% — and **the colour never carries the meaning alone**: the percentage and the words "Within budget" / "Nearly used up" / "Budget used up" are printed under the bar, in the narrow table cell too. Same tones and thresholds as the other usage meters in the app. A campaign with no budget at the platform reads **"No budget set"** with the reason on hover, never 0%. A figure over 100% is shown as it is, with the bar held at full. |
| AD-B2 | Alerts when a campaign spends 80% and 100% of its budget, or when daily spend runs ahead of pace. | Should | ✅ | `components/ads/budget-bar.tsx` (the alert line and its tooltip), `lib/store/slices/adIntegrationsSlice.ts` (`AdCampaignBudgetAlert`), `lib/notifications/presentation.ts` (two new types) | Built, and small on purpose: the alerts themselves are sent by the backend to everyone whose role grants `ads.view`, and this panel already has the bell, the notification list and the per-member preference screen, all driven by the API's own catalog — so the two new notices appear there with no screen change beyond their icons. What this project added is the part a screen has to own: beside the spend bar, **what has already been announced** — "told at 80%", "everyone has been told this budget is used up", and "spending ahead of schedule" on the row itself, since that is the one state still worth acting on. **Not proven:** no alert has ever been sent, because no real spend figure has ever reached the API. |

## Decisions (2026-12-03, and 2026-12-04 for the auto-optimisation panel / the alert line)

### The bar lives in the Spent cell, not a column of its own
`components/shared/server-list.tsx` keeps any column that is not in `columnChoices` permanently visible, so a new `budget` column could never be hidden like every other column can. The bar is the same two numbers the row already shows, so it goes under the Spent amount instead.

### What the bar measures is the API's decision, not the screen's
- A **daily** budget is compared with **today's** spend; a **lifetime** budget with the campaign's **whole** spend. Neither is the table's selected date range, so the bar does not change when the range does — the API sends `period` saying which, and the bar's tooltip repeats it.
- **"No budget set" is not 0%.** The API sends `spent_percent: null` with a reason, and the bar says so in words rather than drawing an empty bar that reads as "nothing spent".
- **Over 100% is shown, not capped.** The bar fills to the end, the figure beside it is the real one.

### The alert beside the bar (AD-B2)
- **The row says what was already announced.** A bar showing 94% without saying "you were told at 80%" only invites the question.
- **"Spending ahead of schedule" is on the row, not only in the tooltip.** It is the one budget state that can still be acted on while there is budget left.
- **The notices themselves needed no new screen.** The bell, the list and the preference screen are built from the API's notification catalog, so a new type arrives with its own label and description. Only the two icons were added here.
- **Nothing is counted or decided in this panel.** Which threshold was crossed, when, and whether a campaign is ahead of its run all come from the API, which is the only place that knows what was sent.

### Colours
The shared `Progress` primitive's own `tone` variants — `success` within budget, `warning` from 80%, `destructive` from 100% — so no new visual variant was written and the bar reads the same as the app's other usage meters. No raw colour anywhere; the tokens come from `app/globals.css`.

## Pending from the backend
**Nothing.** `GET /app/integrations/campaigns/table` sends `budget_spent_percent` and `budget_progress` on every row, and `budget_progress.alert` carries what the alerts have already announced, so neither requirement needed a new route or call.

**AD-B2's backend half was built on 2026-12-04**: the thresholds are checked where the figures arrive (the hourly metrics sync), each is announced once per campaign and budget kind and re-arms only below 75%, and a lifetime budget being spent ahead of its run gets one notice a day. There is deliberately **no intraday pace figure**: the stored figures are one row per day, so "ahead of pace within today" is not something the API can see and it is not invented.

## Testing
**No test was written and no test was run for this work, by instruction** (2026-12-03). `npm run lint`, `npm run build` and `tsc` were not run either, by the same instruction.

## Out-of-SRS behaviour
- The words beside the bar ("Within budget" / "Nearly used up" / "Budget used up") and the tooltip naming which spend the percentage is measured against. The SRS asks only for a bar.
- Showing on the row that an alert was already sent. The SRS asks for alerts to be sent, not for a screen to say that one was.

## Change Request History
- 2026-12-03: Implemented AD-B1: the spend-vs-budget bar in the campaigns table's Spent cell, colour-coded and worded, from the backend's new `budget_spent_percent` / `budget_progress` fields. AD-B2 left out of scope by instruction. No tests, lint, build or type-check run, by instruction. Asked by Raj.
- 2026-12-04: AD-B2's tenant-panel half implemented: `budget_progress.alert` typed and shown beside the spend bar — the threshold already announced in the tooltip, and "ahead of schedule" on the row itself — plus icons for the two new notification types so they read properly in the bell. The notices, the list and the preference screen needed no change, being driven by the API's catalog. No tests, lint, build or type-check run, by instruction. Asked by Raj.
