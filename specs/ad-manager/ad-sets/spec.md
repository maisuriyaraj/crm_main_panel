# Ad Sets tab
**SRS section:** 6.6 · **Requirement IDs:** AD-S1, AD-S2, AD-S3, AD-S4 · **Priority:** Must 2, Should 2 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/ad-sets/spec.md)
**Overall status in this project:** 🟡 (AD-S3 complete, AD-S1 and AD-S2 built with named gaps since 2026-12-03; AD-S4 built on 2026-12-04, with its run never tried against a real platform)

## Summary
The Ad Manager's Ad Sets tab: the ad sets inside one campaign, the form that says who they are aimed at and what they may spend, the audience estimate beside the targeting, and publishing with a confirmation. Used by Marketing Manager and Tenant Admin.

Built on 2026-12-03, and the auto-optimisation panel on 2026-12-04, on the backend's ad-set routes. **The whole screen works with no ad account connected**, because an ad set is OrbitOps' own record until somebody publishes it: a draft is made, changed and deleted with no ad platform involved. Three things do reach a platform — the audience estimate, the interest search and Publish — and each says plainly when it cannot be done rather than failing silently.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-S1 | Audience targeting: locations (multi-select countries, regions, cities), age range slider (18 to 65+), gender, interests (multi-select tags, searched from the platform's interest list), languages. | Must | 🟡 | `components/ads/ad-set-targeting-fields.tsx`, `lib/ads/ad-sets.ts` (`COUNTRIES`, `ageLabel`, `ageMaxFromSlider`, `GENDER_LABELS`, `describeTargeting`), `lib/store/slices/adSetsSlice.ts` (`reqToSearchAdInterests`) | Built: countries as a multi-select from a built-in ISO-2 list, a two-thumb age slider 18–65 where the top end reads **65+** and is sent as "no upper limit" rather than 65, gender, interests as removable tags searched live against the platform, and languages. **Two named gaps:** regions and cities are added by the platform's own key, not searched by name, because no backend route searches a platform's place list; and languages are entered as Meta's numeric locale ids for the same reason. Both are stated on screen, not hidden. The interest search itself needs a connected account with live credentials and has never been run against one. |
| AD-S2 | Estimated audience size range fetched from the platform (e.g. 2.4M–3.1M). | Should | 🟡 | `components/ads/audience-estimate.tsx`, `lib/ads/ad-sets.ts` (`AD_SET_UNAVAILABLE_TEXT`), `lib/store/slices/adSetsSlice.ts` (`reqToEstimateAdAudience`) | Built: a panel beside the targeting that asks the API 500 ms after the last change and shows the API's own range label ("2.4M – 3.1M"). When no figure can be had it says **"Estimate unavailable"** with the reason in plain words — never a zero, since an audience of nobody and an audience nobody can measure are different things — and it never blocks saving. **Needs live Meta credentials to produce a real figure** and has never been run against them; Google answers `not_supported_by_platform`, which the panel shows as the reason. |
| AD-S3 | Budget and schedule: daily budget (editable) and lifetime budget (calculated as daily × days, or set directly), start and end dates. | Must | ✅ | `components/ads/ad-set-form-dialog.tsx`, `lib/ads/ad-sets.ts` (`minorFromInput`, `inputFromMinor`, `daysBetween`, `impliedBudgetMinor`) | Built: a daily/lifetime toggle with one typed amount, start and end dates, and the figure that was **not** typed shown as a read-only line worked out with the same sum the API stores it by, so the screen and the record can never disagree. Only the typed figure is sent. A lifetime budget asks for an end date (there is no run to spread it over without one); a daily budget may run open-ended and says so. Needs no ad platform. |
| AD-S4 | Auto-optimisation toggle: "Let OrbitOps shift spend toward best performers" — reallocates budget between ad sets in a campaign by ROAS or CPA within limits the user sets; every shift is logged. | Should | 🟡 | `components/ads/optimisation-panel.tsx`, `lib/ads/optimisation.ts`, `lib/store/slices/adOptimisationSlice.ts`, `components/ads/ad-sets-view.tsx` (where it sits) | Built: the toggle worded as the requirement words it, the limits the user sets (smallest and largest daily budget an ad set may have, the most of its own budget that may move in one run, the days of figures to decide on, and the least spend or fewest conversions before a figure is believed), ROAS or cost per conversion, a "Run now" with a confirmation that says what it is about to change, and the log of **every** decision — including the ones that moved nothing, which is the answer to "why did my budgets not change?". The panel lists which ad sets can take part and why any cannot. **Never run against a real platform:** a run reads each ad set's figures from Meta and writes two budgets there, so it needs credentials OrbitOps does not have; without them the panel shows the reason and the button is disabled. Google is refused by the API by design and the panel says so instead of offering a switch that could do nothing. |

## Named gaps

### Regions and cities are added by key, not searched (part of AD-S1)
A country has a universal two-letter code, so the picker offers a built-in list and nothing has to be looked up. A region or a city does not: Meta identifies each by its own key, and there is **no backend route that searches a platform's place list**. Rather than invent names that would be refused at publish time, the form takes the platform's key with the type beside it, and says on screen that OrbitOps cannot search the list yet.

**Blocked on: a backend place-search route** (SRS 6.6 does not name one). When one exists, only `ad-set-targeting-fields.tsx` changes; the stored shape (`{ type, key, name }`) already holds what such a search would return.

### Languages are entered as locale ids (part of AD-S1)
Same reason: Meta takes a numeric locale id, not "English", and no route turns one into the other. The field explains which key it wants, with a tooltip.

## Decisions (2026-12-03, and 2026-12-04 for the auto-optimisation panel / the alert line)

### Drafts are the screen; publishing is a separate, deliberate act
- **Saving never touches an ad platform.** The form says so in an alert, the success message says so again, and the footer reads "Save as draft" rather than "Save", so nobody can think money started moving.
- **Publish is its own button and its own dialog**, which lists **every** location and **every** interest in full — no "and 4 more". A summary that hides part of the targeting is the one thing that dialog must not do.
- **The ad set is created paused by default.** Starting it has to be ticked on purpose, and ticking it shows a destructive alert saying it will spend money. A mis-aimed ad set that starts spending before anyone looks at it is the worst outcome on this screen.
- **"Published" is only shown once the platform has confirmed it.** The screen waits for the API, which waits for the platform, rather than showing success and correcting itself.
- **A refused publish reloads the list**, because a refusal can still leave an error on the record.

### An estimate is a help, never a gate
- It waits 500 ms after the last change: every call reaches the platform and counts against the organization's own rate limit there. The API also remembers an identical selection for a minute, so dragging the age slider back and forth is one call rather than dozens.
- It asks nothing until at least one location is chosen, since that is the API's own minimum.
- **"Estimate unavailable" is said in words with the reason**, and the ad set can still be filled in and saved.

### Google can be planned, not published
Google Ads has no ad set: budget, dates, locations and languages live on the campaign. The backend refuses to publish one, and this tab says so **before** the form is filled in, in a notice on the campaign rather than as a refusal at the end.

### Auto-optimisation is a panel about the limits, not about the switch
- **The switch cannot be turned on without a floor and a ceiling**, and neither is filled in with a guess. A smallest and a largest daily budget for an ad set are a decision about somebody's money.
- **It sits above the ad set list, not inside the ad set form.** Moving budget between ad sets is a decision about the campaign's ad sets as a group; it means nothing on one ad set's form.
- **Collapsed until it is opened**, and only fetched then: a campaign nobody is optimising should not cost a request on every visit to the tab.
- **"Run now" asks first**, and the confirmation says the window, the percentage, the two limits and the platform — because it changes what the ads spend from today.
- **A run that moved nothing is reported as a normal outcome**, with the reason in words, not as an error. The same is true of each ad set left out of a run.
- **Changing campaign closes the panel and drops what was on it**, so one campaign's settings or log can never be read under another's name.

### The spend bar lives in the Spent cell, not a new column
See the budget spec. A new column key would not be in the stored column chooser, so it could never be hidden like every other column can.

### Access
- **`ads.view` to see the tab, `ads.manage` to change anything**, which is what the API checks. A viewer sees the list, the statuses and the targeting, and none of the buttons.
- **The three questions in the same order as the other tabs**: role first (`NoAccess`), then the plan's `ads_enabled`, then whether any platform flag is on.
- A campaign has to be picked before there is anything to list, and when there is no campaign at all the empty state says which of the three reasons it is — no plan, nothing connected, or nothing synced yet — each with a link to the place to fix it.

## Pending from the backend
**Nothing.** Every route this tab needs exists: `GET/POST/PATCH/DELETE /app/integrations/ads/ad-sets`, `POST …/:id/publish`, `GET …/ad-sets/estimate`, `GET …/ad-sets/interests`, `GET/PUT …/ad-sets/optimisation`, `GET …/ad-sets/optimisation/shifts` and `POST …/ad-sets/optimisation/run`.

Waiting on credentials rather than on code, and named as such on screen:
- **A real audience estimate and a real interest search** need a connected Meta account with live credentials.
- **Publishing** needs that plus Meta's `ads_management` Advanced Access and a billable ad account. See the backend spec's Deployment section.
- **An auto-optimisation run** needs the same credentials, and two published ad sets in one campaign with real spend behind them. Everything else on that panel — the toggle, the limits, which ad sets would take part, the log — works today.

## Testing
**No test was written and no test was run for this work, by instruction** (2026-12-03). `npm run lint`, `npm run build` and `tsc` were not run either, by the same instruction, so nothing here has been type-checked or rendered.

The untested risk that matters most is the publish path: once credentials exist, the confirmation dialog is the last thing between a typed draft and a live, spending ad set, and neither it nor the request behind it has ever run. Next after it is the auto-optimisation panel: the switch on it hands a daily decision about real spend to the software, and the only things standing between a mistake and somebody's money are the limits typed into that form and the API's own checks on them.

## Out-of-SRS behaviour
- The campaign picker and the status filter on the tab, and paging through a campaign's ad sets.
- The status badges themselves (Draft / Publishing / Published / Paused / Error) with a plain-words hint on each; the SRS describes the form, not a list.
- Publishing at all, and the created-paused default with its "start it running" tick.
- Showing the figure that was not typed (daily ↔ lifetime) as a live read-only line.
- The Google "can be planned, not published" notice.
- Marking the Ad Sets tab `built` in `lib/ads/manager-tabs.ts`, which takes it out of the shared "coming soon" panel.
- AD-S4's limits beyond "within limits the user sets", the "Run now" button, the eligible/not-eligible list, and showing the decisions that moved nothing.

## Change Request History
- 2026-12-03: Implemented AD-S3 in full and AD-S1 and AD-S2 with two named gaps (no place search, locale ids for languages): the Ad Sets tab with a campaign picker and status badges, the targeting form with a live interest search and a debounced audience estimate, the daily/lifetime budget and schedule with the implied figure shown, Save-as-draft against Publish with a full confirmation, and plain-words "not configured" states for the three platform calls. AD-S4 left out of scope by instruction. No tests, lint, build or type-check run, by instruction. Asked by Raj.
- 2026-12-04: AD-S4 implemented — the auto-optimisation panel on the Ad Sets tab: the toggle, the limits, ROAS or cost per conversion, the eligible-ad-set list with reasons, "Run now" with a confirmation, the last run's outcome in full and the log of every decision including the ones that moved nothing. New: `lib/ads/optimisation.ts`, `lib/store/slices/adOptimisationSlice.ts`, `components/ads/optimisation-panel.tsx`, three `apiRoutes` entries. No tests, lint, build or type-check run, by instruction. Asked by Raj.
