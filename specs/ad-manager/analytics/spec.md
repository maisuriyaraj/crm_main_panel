# Ad analytics tab
**SRS section:** 6.10 · **Requirement IDs:** AD-AN1, AD-AN2 · **Priority:** Must 1, Should 1 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/analytics/spec.md)
**Overall status in this project:** 🟡 (2 of 2 requirements built in this project; aligned to the real API, not yet run in a browser)

## Summary
Cross-platform comparison and lead attribution. The Analytics tab holds three views — campaign
comparison, audience breakdown and lead attribution. All three backend routes now exist, and
this panel has been aligned to the shapes they actually return. Comparison and attribution read
stored figures, so they work with no ad-platform credentials; the breakdown is the one view that
reaches a platform live. Used by Marketing Manager, Tenant Admin.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-AN1 | Cross-platform comparison by campaign, platform and date; breakdowns by age, gender, location, device and placement. | Should | 🟡 | Comparison view `components/ads/analytics-comparison.tsx`: a "Group by" picker (campaign / platform / day) sent to the API, a metric picker, per-currency total cards and a table with ROAS. Breakdown view `components/ads/analytics-breakdown.tsx`: a campaign picker, all five dimensions, and the platform's own buckets. Wired through `lib/store/slices/adAnalyticsSlice.ts`. | Never rendered in a browser. The breakdown has never returned real figures, because no Meta or Google credentials exist — both clients refuse before the network. |
| AD-AN2 | Leads attributed to campaigns: count, cost per lead, and how many reached each CRM stage (closes the loop with Leads). | Must | 🟡 | `components/ads/analytics-attribution.tsx`: per-currency totals, lead count, cost per lead as a `{value, available, unavailable_reason}` figure with the reason shown, a per-campaign stage bar coloured by lifecycle, and the campaigns left out of totals named. The campaign name links to the Leads screen filtered on `ad_campaign_id`. | Never rendered in a browser. No real spend figure has reached the API, so no cost per lead has been shown from a real number. |

## How it is put together
- The tab lives at `app/[orgnization]/ads-manager/analytics/page.tsx` and answers the same
  three questions in the same order as the other tabs: `ads.view`, then `ads_enabled`, then
  the figures.
- Platform and date range come from the Ad Manager header through the URL, so this tab and
  the campaign table can never show different periods. `manager-shell.tsx` shows the platform
  switcher and date range on this tab as well as Campaigns; the campaign search box stays on
  Campaigns alone.
- The three views are fetched only when opened. Comparison and attribution read stored sync
  figures; the breakdown is the one call that reaches an ad platform live, so asking for it
  before anybody opens it would spend the organization's rate limit on an unseen view.
- Charts reuse `components/ui/chart` (Recharts), as the existing ad charts do.
- All three views need only `ads.view`. Attribution reports lead counts, but the API narrows
  them to whatever leads the caller may see rather than asking for a second permission, so the
  view is never hidden from somebody entitled to it.

## What the API actually returns
This panel was first built against an inferred contract, in a session that could not see the
backend. The real shapes differ, and these are the rules the panel now follows. They are the
API's rules, not this screen's.

- **The answer is the envelope, not `data`.** The rows arrive in `data`; the range, the totals,
  the platform states, the empty state and (for a breakdown) whether an answer was available
  all sit beside it at the top of the envelope. `bodyOf` in the slice reads the envelope whole,
  the way the campaigns table's own thunk already does.
- **No preset range names.** These three routes take `from` and `to` and refuse any parameter
  they do not know, so a `range=7d` would be a 400. `analyticsRangeParams` resolves the
  header's preset to its two days. This is why they do not share `insightsRangeParams`.
- **Money is never converted or combined across currencies.** Each ad account bills in its own,
  so every group is split by currency, the totals arrive as one entry per currency, and each
  figure is formatted with its own row's currency. There is no single page currency and no
  converted-currency notice here — unlike the KPI cards, which do convert.
- **Figures are nested under `metrics`**, with derived ones (CTR, CPC, CPM, ROAS) alongside the
  raw ones. `leads` and `conversion_value_minor` stay null until a platform reports one: Google
  reports no lead count of its own, and a null must not read as "no leads came in".
- **A figure that is not known says so**, as `{value, available, unavailable_reason}` — ROAS in
  the comparison, cost per lead in the attribution. The reason is shown in words; `0` is never
  substituted.
- **A breakdown is about one campaign**, not a period: `campaign_id` is required. So the view
  has a campaign picker, filled from the attribution read — which already lists every campaign
  with figures in the period, so no second list is fetched.
- **Breakdowns differ per platform**, and the API says which the chosen campaign's platform can
  answer (`supported_dimensions`). Google Ads reports no placement for a campaign at all, so
  asking is answered rather than drawn as an empty chart. Unsupported splits stay in the picker,
  marked, so somebody looking for Placement learns the platform has none instead of wondering
  where the option went.
- **Bucket labels are the platform's own words** (`labels_are_provider_words`) — Meta's `25-34`
  beside Google's `AGE_RANGE_25_34` — passed through, not renamed. The view says so.
- **A share is worked out here, not sent.** A share only means anything against the same
  answer's totals, so `breakdownShare` divides by them and gives null when there were no
  impressions.
- **An empty view is a state, not an error**, and the API words it: nothing connected, nothing
  synced yet, or nothing matching. Those messages are shown as sent.
- **Lead counts are scoped, spend is not.** The counts cover only the leads the caller may see,
  while spend belongs to the whole ad account — so cost per lead can read high for a member
  restricted to their own leads. The response carries `lead_scope`, and the view says this in
  plain words rather than letting the figure mislead.

## Deep link into Leads
`ad_campaign_id` is a filterable lead field (`REFERENCE`, operators `is` / `is_not` / `empty`)
in the backend's lead advanced filter. The Leads screen previously read only `?search=` from the
URL, so the attribution view would have had nowhere to link to. It now also honours
`?filter=<json>` once on arrival, through the same `useUrlParamOnce` hook, and feeds it to
`treeFromQuery` — an unreadable or stale link falls back to the plain list. The link matches on
the campaign's id rather than its name, because two campaigns can share a name.

The tree the link sends was checked against the backend's own parser: a group is
`{operator, conditions}` and a leaf is `{field, op, value}`, with the value a plain id string.

**The Campaign picker needed its own lookup.** The API describes a reference field by what it
points at (`reference: "ad_campaign"`) and leaves the rows to the screen, but the Leads screen
holds no campaign list — so that picker would have offered nothing to choose. It is now filled
by `reqToGetLeadCampaignOptions`, which reads campaign names once, when the filter dialog is
first opened, and only for a member with `ads.view`. It deliberately does not reuse the Ad
Manager's own campaign thunk, which would overwrite the campaign table a member may have open
on another tab.

## Out-of-SRS behaviour
- The comparison view's "Compare by" picker (spend, impressions, clicks, leads, CTR, CPC) is
  not named by the SRS. It is there because a single fixed metric would answer "which campaign
  did best" for only one reader.
- The "Group by" picker is the SRS's own three groupings (campaign, platform, date) offered as
  a choice rather than three separate views, because they answer the same question of different
  slices and the API already groups on request.
- The chart draws the twelve highest rows; the table below always lists every one. A date
  grouping is drawn in time order rather than by size, because a day chart reads wrong any
  other way.
- Naming the campaigns left out of the totals for mixing currencies is not in the SRS. Without
  it, a total would silently omit a campaign and nothing would say why.

## Testing
No tests were written or run for this work, and none of it has been rendered in a browser. The
alignment was verified by reading the backend's service and controller code field by field, and
by a script that checks every import resolves, that no file still reads the old inferred shape,
that no preset range name is sent, and that the Leads filter link matches the backend's parser.

Unverified: the actual runtime rendering of all three views; every live breakdown answer, which
needs real platform credentials; and the campaign-options lookup against a real campaign list.

## Change Request History
| Date | What changed | Why |
|---|---|---|
| 2026-12-07 | Aligned the whole tab to the real API: envelope reading, explicit `from`/`to`, per-currency totals, nested `metrics`, `{value, available, reason}` figures, a campaign picker for the breakdown, `supported_dimensions`, API-worded empty states, and `lead_scope` disclosure. Dropped the `leads.view` gate on attribution. Fixed the attribution route path. Added the `ad_campaign` reference lookup for the Leads filter dialog. | The panel and the backend were built in separate sessions without cross-reference, so the panel's inferred contract differed from the real one in nearly every field. Every request would have failed — a wrong path, a refused parameter, or an answer read from the wrong place. |
