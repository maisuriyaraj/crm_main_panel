# Leads analytics
**SRS section:** 5.8 · **Requirement IDs:** LD-R1 · **Priority:** Should 1 · **Feature flag:** crm_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/leads/analytics/spec.md)
**Overall status in this project:** ✅ (1 of 1 requirements implemented)

## Summary
The Leads screen's Analytics tab. Since 2026-12-02 it **reads the API** instead of counting
in the browser: one call to `GET /leads/analytics` answers all six of LD-R1's widgets —
leads by stage, by source and by owner, new leads over time, stage conversion with the
overall win rate, and follow-ups due today and overdue — with a date-range control, loading
skeletons and one Retry.

Before this the tab worked its charts out from the page of leads the list had loaded, so
every number was really "of the first 1000", and the screen had to say so in a banner above
it. That banner is gone, because the figures are now real counts over every matching lead.
Used by Sales Manager, Tenant Admin, and anyone else with `leads.view`.

**No tests were written or run, by Raj's instruction.**

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| LD-R1 | Dashboard widgets: leads by stage, by source, by owner; new leads over time; stage conversion rates; follow-ups due today and overdue. | Should | ✅ | `components/leads/lead-analytics.tsx` (`LeadAnalytics` and its six widget components), `lib/leads/analytics.ts` (the contract and its formatters), `lib/store/slices/leadAnalyticsSlice.ts`, `lib/store/index.ts` (`leadAnalytics`), `lib/constants.ts` (`apiRoutes.leadAnalytics`), `app/[orgnization]/leads/page.tsx` (the tab, now given a pipeline and a way to open a lead) | All six widgets draw real figures. The funnel is shown as what the API says it is — where leads are **now**, not where they have been — and the API's own sentence saying so is printed under it. **Not covered by any test.** |

## Decisions (2026-12-02)

### 1. Nothing is counted in the browser any more
- The component receives **no leads**. Its props are a `pipelineId` and an `onOpenLead`
  callback; every figure comes from the API.
- The old props (`leads`, `statuses`) are gone, and with them the `useMemo` blocks that
  filtered and summed arrays. A chart that counts the rows a page happens to hold is a
  chart that quietly changes when someone pages.
- **The "Based on the first 100 of N leads" banner is deleted**, because the thing it
  warned about no longer happens.
- The page **no longer fetches a page of leads for this tab at all**: `refreshLeads` returns
  early on the analytics view, and the special `per_page: 100` query it used to build for it
  is gone. Opening Analytics is now one request, not two.

### 2. One request, one loading state, one Retry
- Six widgets from one answer, so one skeleton and one error. Half the widgets drawn from an
  older answer would let two charts on the same screen disagree about the same leads.
- The failure state follows the Ad Manager's: a destructive `Alert` with the API's message
  and an outline **Retry** button that re-runs the same query (`components/ads/insights-panel.tsx`
  is the pattern). The skeleton mirrors the real layout — four KPI tiles and six cards —
  rather than one grey block.
- While a **range** change is in flight the previous charts stay on screen, so the tab does
  not flash empty on every switch. A **pipeline** change clears them, because figures from
  another board under a new board's name would be wrong, not merely stale.

### 3. The date-range control reuses the Ad Manager's pattern
- There is no shared range-picker component in this repo; the Ad Manager has the pattern
  (`components/ads/manager-shell.tsx`), and it is followed here: a `Select` of presets plus
  two `type="date"` inputs that appear only for Custom, each bounded by the other.
- The presets are the API's own keys — **Today, Last 7 days, Last 30 days, Custom** — sent
  **by name**, not as two dates, so the server works the period and its previous period out
  with the one piece of shared code behind the Master Admin dashboard and the Ad Manager's
  KPI cards. The panel never computes a range the API could compute.
- Switching to Custom opens the two boxes on whatever the chosen preset covered, so they
  start from a sensible period rather than empty. `daysForRange` exists for that one job.
- The control sits in the tab, not in the page header: the period belongs to these figures,
  and the table and board beside them have their own filters.

### 4. Whose figures these are is said on screen
- The API answers `scope` (`own` / `team` / `all`). On Own or Team the tab shows one line —
  "These figures cover your own leads only." / "…your team's leads only." — because someone
  on a narrowed scope must not read their own numbers as the company's. On `all` there is no
  line to show.
- The API's `notes` are printed under the widgets in its own words, so what is "as of now"
  and what covers the period is not left to the reader to guess.

### 5. A missing number is said, not shown as zero
- `win_rate.percent` is **null until something has actually been won or lost**, and it is
  drawn as "—" with "no lead has been won or lost yet" beside it. A win rate of 0% would read
  as "we lose everything".
- A share of an empty total is null and shows as "—" too. `formatLeadPercent` and
  `formatLeadCount` are the one place that rule lives.
- `comparable: false` on the new-leads change reads "No earlier period to compare";
  `change_pct: null` from a previous zero reads "New in this period", never ∞ or 0%.

### 6. The funnel is labelled honestly
- `stage_conversion` is **not** history: the API's `basis` is `currently_at_or_past_stage`
  and its `note` explains why (the stage-change log keeps stage names in a sentence, not
  ids). **That note is printed under the chart.** Nothing on this screen calls it a journey
  or a conversion over time.
- A **won or lost stage is drawn in a different colour** from the progression, because such a
  stage is the end of the road and not a deeper point of the funnel. The API marks each step
  `is_won` / `is_lost` so the screen can do that without knowing stage names.
- Drawn as a horizontal bar chart — a funnel is read top to bottom — with the figures
  repeated in writing underneath, including the step-to-step rate.

### 7. Follow-ups: two counts, a short list, and the day they were counted for
- The two counts, then the **5 soonest** tasks the API sends, each linking to its lead: the
  name is a button calling `onOpenLead`, which opens the page's existing lead detail sheet.
  No new screen and no second way of opening a lead.
- Overdue is coloured and badged; due-today is badged plainly. Status colour is never the
  only signal — each badge carries a word and an icon (NFR-U2).
- **The organization's day is named** ("Counted for 2026-12-02 (Asia/Kolkata)"), because due
  "today" is the tenant's today and the reader may be somewhere else.
- **`available: false` is handled** as asked: the widget says "Follow-up tracking isn't
  available yet." and draws nothing else. It does not happen today — follow-up tasks shipped
  on 2026-12-02 — but the branch is there and the KPI tile falls back to "—" with it, so the
  tab cannot break if the API ever answers false.

### 8. What happened to the out-of-SRS widgets
Checked one by one against what the API now answers, as asked:

| Old widget | Kept? | Why |
|---|---|---|
| Total leads | **Kept**, now a real count | It was the only tile that was honest before, and the API answers `total_leads` over everything matching rather than the page. |
| Win rate | **Kept**, now the API's | It was computed in the browser and showed **0% when nothing had closed**. The API's `win_rate` is null in that case, and the tile now says so. Same widget, correct arithmetic. |
| Pipeline value | **Removed** | It summed `lead.value` over the loaded page. LD-R1 names six widgets and not one of them is about money, so **the API computes no money figure** (see the backend spec, Decision 9) and there is nothing to read. Showing a value summed over one page beside five server-counted widgets would be the one number on screen that still quietly meant something else. |
| Average deal size | **Removed** | The same reason, and it divided by the loaded leads rather than by the leads that have a value at all, so it was wrong twice. |
| Leads by temperature | **Removed** | Browser-counted over the loaded page, and `temperature` is not in LD-R1. It is still a lead **filter** on the table, where it is accurate, so nothing a member could do has been taken away. |

**If value reporting is wanted back it needs a backend figure first** — a money widget in
LD-R1's place would have to be specified and counted on the server like the rest. That is a
new requirement, not this one.

### 9. New slice, not the leads slice
- `leadAnalytics` is its own slice. The leads slice holds the list the member is working —
  a page of rows, its filters, its selection — and analytics is a separate read that must
  not be cleared when the list refreshes, nor clear it.
- It follows the repo's thunk contract exactly (`{ data, onSuccess, onFailure }`,
  pending/fulfilled/rejected, `rejectWithValue({ message })`), with one extra reducer,
  `clearLeadAnalytics`, for the pipeline switch in Decision 2.
- The API's **snake_case is kept** in `lib/leads/analytics.ts`, as the Ad Manager's contract
  does, rather than mapped to camelCase like `lib/leads/mappers.ts`. These objects are read
  straight onto charts and never written back, so a renaming layer would only be one more
  thing to keep in step. Noted because the repo has both conventions.

### 10. Tokens and primitives only
- Charts are the existing `components/ui/chart.tsx` (Recharts + `ChartContainer`), the same
  as the Ad Manager's; the donut follows `components/ads/channel-mix-chart.tsx`, including
  its rule that the figures are repeated in writing beside the slices for anyone reading
  with a screen reader or unable to judge a slice by eye.
- Colours are `--chart-1..5` and the semantic tokens; a stage keeps the colour the tenant
  gave it so the chart and the board read as the same pipeline. The "no source" /
  "unassigned" slice is deliberately `--muted-foreground`: it is the absence of a value, not
  one more value. No raw colour anywhere.

## Files
| File | What it does |
|---|---|
| `lib/leads/analytics.ts` | The response contract, the range presets, `analyticsParams`, `fetchLeadAnalytics`, and the count / percent / day formatters that hold the "null is —, never 0" rule. |
| `lib/store/slices/leadAnalyticsSlice.ts` | `reqToGetLeadAnalytics` and `clearLeadAnalytics`. |
| `lib/store/index.ts` | Registers it as `leadAnalytics`. |
| `lib/constants.ts` | `apiRoutes.leadAnalytics` = `/leads/analytics`. |
| `components/leads/lead-analytics.tsx` | The tab: range control, skeleton, Retry, four KPI tiles and the six widgets. |
| `app/[orgnization]/leads/page.tsx` | Passes `pipelineId` and `onOpenLead`; the banner, the 100-row analytics query and `BOARD_PAGE_SIZE` are gone. |

## Testing
**None.** No test file was written, changed or run, by Raj's instruction, and `npm run lint`
and `tsc` were not run either, as instructed. What is therefore unproven: that the tab
renders against a real answer, the range control's round trip, the skeleton/Retry switch,
the `available: false` branch, the empty states of each widget, and that clearing on a
pipeline change lands in the order intended.

## Out-of-SRS behaviour
- The four KPI tiles above the widgets (total leads, new leads with its change, win rate,
  follow-ups) — a summary row the SRS does not ask for, built only from figures it does.
- The previous-period change on new leads.
- The step-to-step rate under the funnel, beside the share of the first step.
- Naming a deactivated owner with an "inactive" badge rather than hiding them.
- Saying which day and time zone the follow-up counts were taken for.
- Printing the API's `scope` sentence and its `notes`.
- **Removed, and no longer out-of-SRS:** pipeline value, average deal size and leads by
  temperature (Decision 8).

## Change Request History
- 2026-12-02: LD-R1 built. The Analytics tab switched from counting the loaded leads in the
  browser to `GET /leads/analytics`, with a date-range control on the Ad Manager's pattern,
  all six widgets, skeletons and one Retry, the follow-up `available: false` fallback, and
  the three money/temperature widgets removed because the API computes no money figure. No
  tests, lint or type-check run, by Raj's instruction. Asked by Raj.
