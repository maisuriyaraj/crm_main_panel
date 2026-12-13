# A/B testing tab
**SRS section:** 6.9 · **Requirement IDs:** AD-AB1, AD-AB2, AD-AB3 · **Priority:** Should 2, Could 1 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/ab-testing/spec.md)
**Overall status in this project:** 🟡 (all three requirements built on 2026-12-13. The form, the cards and every control work; the figures and the Winner badge have never been seen with real numbers, because OrbitOps' Meta credentials are not entered.)

## Summary
The tab now has a real screen. Built on 2026-12-13: the campaign picker and status filter, the create/edit form, the test cards with their variant bars and metric values, the Winner badge, and the four actions — Start, Cancel, Apply winner and Delete. Used by Marketing Manager, Tenant Admin.

The screen is shaped by one fact it has to teach: **a variant is an ad set**. People come here expecting to type two headlines and have OrbitOps build the ads. It cannot — an ad set is the smallest thing the ad platforms report figures for — so the form picks an ad set per variant and then asks, in words, what is different about it. The dialog's own description says so, and the empty state links to the Ad Sets tab when a campaign has fewer than two.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-AB1 | Create a test on one variable (headline, creative, CTA, audience) with 2 or more variants, a success metric (CTR, CPC, conversions) and a duration. | Should | ✅ | `components/ads/ab-test-form-dialog.tsx`, `components/ads/ab-tests-view.tsx`, `lib/ads/ab-tests.ts`, `lib/store/slices/adAbTestsSlice.ts`, `app/[orgnization]/ads-manager/ab-testing/page.tsx` | Built: all four variables with a line each saying what testing it means, all three metrics with which direction is good, a dated run defaulting to a fortnight, and add/remove variant rows between the API's own limits. **Works today with no platform connected.** An ad set already used by another row is hidden rather than offered and refused. A running test shows its structural fields disabled with a sentence saying why, instead of offering edits the API would reject. |
| AD-AB2 | Test card shows variants with progress bars and metric values, and a Winner badge once the result is statistically significant (or at test end). | Should | 🟡 | `components/ads/ab-test-card.tsx`, `lib/ads/ab-tests.ts` (`formatTestMetric`, `formatConfidence`, `DECIDED_REASON_TEXT`) | Built: a `Progress` bar and metric value per variant, the raw counts beneath (so a 4% CTR on 50 impressions is never mistaken for one on 50,000), the test's own run-progress bar, and the Winner badge with a tooltip saying whether the gap was conclusive or the clock ran out. Before a winner exists the leader carries a **Leading** badge and a line giving the confidence so far against the threshold. **Not proven:** no card has ever shown a real figure — every value reads "Not available" with the reason in an alert. |
| AD-AB3 | Option to auto-apply the winner. | Could | 🟡 | `components/ads/ab-test-form-dialog.tsx` (the switch), `components/ads/ab-tests-view.tsx` (the Apply confirmation) | Built: the switch in the form, worded as what it will actually do; a line on the card while it is armed; the Apply winner button; and a confirmation that **names how many ad sets will be paused** and says restarting them has to be done at the platform. A partial apply is reported as the real outcome it is, not as a failure. **Not proven:** no ad set has ever been paused from here. |

## Decisions (2026-12-13)
Asked by Raj before the work. Change them only through `/sdd-change`.

### The screen teaches what a variant is
- **The form says it, the empty state says it, and the empty state links to Ad Sets.** A campaign with fewer than two ad sets gets an explanation and a link rather than a hidden button, because that is the commonest reason somebody cannot start a test.
- **An unpublished ad set is allowed, with a warning.** A test can be built from drafts — the platform has no figures for them yet, which the form says before saving rather than leaving the card permanently empty.

### A figure that is not known says so
- **"Not available", never zero.** A 0% CTR means nobody clicked; an unknown one means nothing has been read. The card greys the value and shows the API's reason in an alert.
- **A bar with nothing behind it is empty, and the figure beside it says why.** `share: null` is rendered as an empty bar, never as a share of zero.
- **The API scales the bars, not this screen.** `share` arrives already scaled so the best variant has the longest bar, CPC included. No component here divides anything, so no screen can get the direction wrong.

### "Winning" and "won" are different claims
- **Only a stored winner gets the Trophy.** Before that, the leader gets a **Leading** badge and a sentence with the confidence so far and the threshold it has to clear.
- **The reason is always shown.** `significant`, `test_ended` and `chosen_by_member` read differently on purpose: one is evidence, one is the clock, one is a person deciding.

### The two confirmations answer the question actually being asked
- **Cancel** says *nothing changes at the ad platform* — the worry it answers is "will this stop my ads?".
- **Apply winner** names how many ad sets will be paused, says the platform is asked to confirm each one, and says restarting them has to be done at the platform. It is the only action here that spends or stops spending.
- **Delete** says the ad sets themselves are untouched, and that any this test paused stay paused.

### Reuse
- **No new dependency and no new primitive.** The cards are `Card` + `Progress` + `Badge`, the form is the same `Dialog` + `Select` + `Switch` shape as the ad set form, and the layout, campaign picker, platform switcher and search all come from the Ad Manager shell and `useAdManagerQuery` that every other tab uses.
- **`ads.view` reads, `ads.manage` acts.** The page gates on `ads.view` with `NoAccess`; the view hides the write controls without `ads.manage`, so a viewer still sees the results.
- **The tab is now `built: true`** in `lib/ads/manager-tabs.ts`, which retires the last "coming soon" placeholder in the Ad Manager.

## Known gaps
- **No test covers any of this.** No file under `tests/` was added or changed. The repo's suites were green at 92/92 before this work and this feature adds nothing to them.
- **Never typechecked or linted.** `tsc` and `eslint` were not run for this change (the task forbade it, and the sandbox refused the one attempt). The new files were checked by hand against the types they import and for unused imports, but nothing has compiled them.
- **The cards have never rendered a real figure.** Every value, every bar and the Winner badge have only ever been seen in the "not available" state, because the API cannot read figures without OrbitOps' Meta credentials.
