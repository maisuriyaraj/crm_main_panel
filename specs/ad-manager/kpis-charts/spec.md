# KPI cards and charts
**SRS section:** 6.3 + 6.4 · **Requirement IDs:** AD-K1, AD-K2, AD-K3, AD-K4, AD-G1, AD-G2 · **Priority:** Must 6 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/kpis-charts/spec.md)
**Overall status in this project:** 🟡 (6 of 6 requirements built since 2026-12-01; every screen is in place, but two of the nine cards can only say "Not available" until the backend's two named gaps close)

## Summary
The numbers at the top of the Ad Manager: nine KPI cards and two charts, above the campaign table on the Campaigns tab. They read the platform and date range the Ad Manager header already writes into the URL, so the cards, the charts and the table below them always describe the same period. Used by Marketing Manager, Tenant Admin.

Built on 2026-12-01 against the backend's three read routes. No figure is worked out in the browser: every number, its comparison with the previous period, its format, its currency and whether a change is good news arrive from the API. That is deliberate — the alternative is the same rule living in two repos and drifting apart.

## Where it lives
| File | What it is |
|---|---|
| `lib/ads/insights.ts` | The API's shape as types, the card labels, help text and order, the plain-words text for each "not available" reason, and the reading helpers (`changeTone`, `formatMetricValue`, `formatChangePct`, `insightsRangeParams`) |
| `lib/store/slices/adInsightsSlice.ts` | Three thunks, one per route, each with its own loading and error state; registered as `adInsights` |
| `components/ads/insights-panel.tsx` | Owns the three requests, the skeletons and the three Retry states |
| `components/ads/kpi-cards.tsx` | The nine cards, their coloured icons and the change arrow |
| `components/ads/performance-chart.tsx` | AD-G1, a dual-axis line chart |
| `components/ads/channel-mix-chart.tsx` | AD-G2, a donut with the figures written out beside it |
| `components/ads/currency-notice.tsx` | The converted-rates note and the excluded-accounts warning, shared by all three |
| `app/[orgnization]/ads-manager/campaigns/page.tsx` | Renders the panel above the campaign table |

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-K1 | Cards: Reach, Impressions, Clicks, CTR, CPC, CPM, ROAS, Total spend, Average ROAS — each with a coloured icon, the value, and % change vs the previous equal period with an up/down arrow. | Must | 🟡 | `components/ads/kpi-cards.tsx`, `lib/ads/insights.ts` (`METRIC_ORDER`, `METRIC_LABELS`, `METRIC_HELP`) | Built: all nine cards in the order the SRS lists them, each with its own coloured icon, the value formatted by its kind (currency, percent, count or a `4.2×` ratio), and the change with an up, down or level arrow. A card with nothing to compare says "No earlier period to compare"; one whose earlier figure was zero says "New this period" rather than an infinite jump. Hovering a card's title explains the metric in plain words. **Reach and both ROAS cards read "Not available"** with the reason, in ordinary grey text — not styled as an error and never as 0 — because the backend has no reach figure and no conversion value yet (see Pending). |
| AD-K2 | Change colour reflects whether the change is good, not its sign: lower CPC or CPM is green, lower ROAS is red. | Must | ✅ | `lib/ads/insights.ts` (`changeTone`), `components/ads/kpi-cards.tsx` (`TONE_CLASS`) | Built: the colour comes from the API's `favorable_direction` and the change's own direction, through one function that does not know which metric it is looking at. Nothing in this repo lists which metrics improve by falling, so a falling CPC is green and a falling ROAS red without a word of per-metric front-end logic. `neutral` (spend) is never coloured either way. Green and red are the existing `success` and `destructive` tokens. |
| AD-K3 | Formulas: CTR = clicks ÷ impressions; CPC = spend ÷ clicks; CPM = spend ÷ impressions × 1000; ROAS = conversion value ÷ spend. | Must | 🟡 | `components/ads/kpi-cards.tsx`, `lib/ads/insights.ts` (`formatMetricValue`) | **No formula is computed here, on purpose:** all four are worked out server-side, so this panel cannot disagree with the campaign table or with a later screen. The panel's part is showing them in the right unit and showing "Not available" rather than a number where the API says the figure does not exist. ROAS therefore shows nothing real until a conversion value arrives (see Pending). |
| AD-K4 | Currency shown in the ad account's currency; when accounts use different currencies, totals convert to the tenant's default currency at the daily rate and say so. | Must | 🟡 | `components/ads/currency-notice.tsx`, `components/ads/insights-panel.tsx` | Built: every money figure carries the currency the API states. When the API says `converted: true`, a note under the cards reads "converted to `<currency>` using rates as of `<date>`" and lists the rates it used. When an ad account was left out for want of a rate, a red warning names each account and says exchange rates are set by OrbitOps, not in the organization's own settings, so the member knows to ask rather than hunt for a setting. **"The daily rate" is still not met:** the rates are typed by OrbitOps staff, so the date shown is when a person last set them (see Pending). |
| AD-G1 | Performance chart: spend vs conversions over the selected range (daily points, dual axis, hover tooltips). | Must | 🟡 | `components/ads/performance-chart.tsx` | Built: a line chart with one point per day of the range, money on the left axis and the count on the right (two axes because money and a count share no scale), and hover tooltips that put the spend back through the shared money formatter so the currency is never dropped. **The second series is labelled "Leads", not "Conversions"**, because that is what the figure is; the label comes from the API. A day the platform reports no lead count for leaves a gap rather than being drawn through as zero, and a range with no lead counts at all says so under the chart. |
| AD-G2 | Channel mix chart: share of spend by platform (Meta, Google, WhatsApp, plus TikTok, LinkedIn and others when connected). | Must | 🟡 | `components/ads/channel-mix-chart.tsx` | Built: a donut of spend per connected platform, in the organization's business currency, with the same converted and excluded notes as the cards, plus every slice's amount and share written out beside it (a share is hard to read off a slice, and a screen reader cannot read one at all). Only connected platforms appear. **WhatsApp is not a slice of its own** and the API's own note says why: Click-to-WhatsApp ads are Meta ads. **TikTok and LinkedIn are absent** because this product has no connection for them — the SRS's "when connected" is never true for them yet. |

## Pending from the backend
Nothing here is unfinished front-end work. These are the backend's two named gaps, which this panel already shows honestly rather than hiding:

1. **No conversion value, so no ROAS.** `roas` and `average_roas` arrive with `available: false` and `unavailable_reason: "no_conversion_value"`. The cards read "Not available" and explain that the platforms have not reported what the conversions were worth. They turn into real numbers with no change to this panel, as soon as a figure arrives. Blocked on the Meta and Google credentials and App Review, and on each tenant's own conversion tracking.
2. **No exchange-rate feed, so "as of" is a date a person typed.** When totals are converted, the note says the rates were entered by OrbitOps. Blocked on a decision about an FX provider. In the meantime an account whose currency has no rate is named in the red warning instead of being silently dropped.

A third, smaller one: **reach is not collected at all.** It is not a gap in this feature so much as a missing piece of the metrics sync — the card says so plainly, and impressions are deliberately not stood in for it, since reach counts people and impressions count showings.

## Decisions (2026-12-01)

- **Where the panel lives: above the campaign table on the Campaigns tab.** That is where the header's date range and platform switcher are already shown, which is what AD-H4 ("applies to all metrics on the page") asks for. The Analytics tab is a separate feature with its own IDs (SRS 6.10), so nothing was put there.
- **No figure is computed in the browser.** Every formula, the previous-period comparison, the currency conversion and the "is this good news" rule come from the API. The panel formats and explains; it does not calculate. A second copy of `clicks ÷ impressions` here would be a second thing to keep right.
- **The colour rule is read off the data.** `changeTone(card)` takes `favorable_direction` and `direction` and returns good, bad or neither. There is no map of metric → colour anywhere in this repo, which is the whole point of AD-K2.
- **"Not available" is a sentence, not a dash and not a zero.** An unavailable card shows the words, in muted text, with the reason underneath. It is not an error state: the rest of the page is fine, so a red alert would be a lie.
- **Three requests, three loading states, three Retry buttons.** A chart that fails does not take the cards with it, and retrying it does not re-fetch the two that worked.
- **Skeletons only on the first load.** A reload with figures already on screen keeps showing them rather than flashing back to grey boxes, which makes changing the date range feel like a jump.
- **"This month" is sent as two days.** The header offers a preset the API's range keys do not have, so `insightsRangeParams` sends `7d` and `30d` by name and anything else as `range=custom` with `from` and `to`. The API still compares with the equal period before, so every preset gets a real comparison.
- **WhatsApp reads Meta's figures**, the same rule the campaign table already follows, because Click-to-WhatsApp ads are Meta ads.
- **The excluded-accounts warning does not link anywhere.** Exchange rates live in Master Admin (`/master/fx-rates`), which no tenant member can open, so the warning says who to ask instead of offering a link that would refuse them.
- **The campaign table's per-currency total cards now show only when there is more than one currency.** With one currency the KPI cards above say the same thing; with several, those cards are the untouched native figures, which the converted cards cannot show. Nothing else in the campaign table changed.
- **Currency conversion is explained twice on purpose:** once as a quiet grey line when it merely converted (the total is complete, just as fresh as its rate), and once as a red warning when an account was left out (the total on screen is missing money). The two have different consequences, so they do not share one notice.

## Testing
**No test was written and no test was run for this work, by instruction** (2026-12-01). `npm test`, `npm run lint` and `tsc` were not run either, also by instruction. Nothing here is covered by an automated test.

What is not exercised by anything: every card's formatting and arrow, the tone rule in both directions, the "New this period" and "no earlier period" cases, both charts against real points, the gap in the lead line, the converted and excluded notices, the three Retry paths, and the preset-to-query mapping.

## Out-of-SRS behaviour
- Hover help text on every card title: "CPM" and "ROAS" are not plain English to everyone who opens this page.
- The channel mix's written-out figures beside the donut, for readability and for screen readers.
- Saying in words why a card has no number, rather than only dashing it out.
- The note under the performance chart when no lead count arrived at all, naming Google Ads as the reason it can happen.
- Showing the exchange rates that were applied, not only that conversion happened.

## Change Request History
- 2026-12-01: Built AD-K1 to AD-K4, AD-G1 and AD-G2 in the Tenant Panel: the nine KPI cards with the API-driven colour rule, the dual-axis spend-and-leads chart, the channel mix donut, the shared currency notices, skeletons and per-part Retry, all on the Campaigns tab above the table. The campaign table's per-currency total cards now appear only with more than one currency. No tests, lint or type-check run, by instruction. Asked by Raj.
