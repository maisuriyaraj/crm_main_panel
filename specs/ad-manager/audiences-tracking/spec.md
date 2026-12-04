# Audiences and tracking
**SRS section:** 6.8 · **Requirement IDs:** AD-AU1, AD-AU2, AD-AU3 · **Priority:** Must 1, Should 2 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/audiences-tracking/spec.md)
**Overall status in this project:** 🟡 (all three built on 2026-12-04; nothing has ever been rendered, type-checked or run against a real ad platform)

## Summary
The Ad Manager's Audiences tab: the saved audiences an ad set can be aimed at, the five ways to make one, and — in a second section on the same tab — the pixels and conversion tags that feed the retargeting ones. Used by Marketing Manager and Tenant Admin.

Built on 2026-12-04 on the backend's audience and tracking-source routes. **Most of the screen works with no ad account connected**: an audience is OrbitOps' own record, so it is named, listed, described and removed with no platform involved. Four things do reach a platform — building an audience, creating a lookalike, resyncing a size, and checking a pixel's health — and each says plainly why it cannot be done rather than failing quietly.

The privacy rule is the thing this screen is most careful about. Before either custom kind is confirmed, a note states in plain words that only a one-way hash of an email address or mobile number is ever sent, never a name and never a raw contact detail. That note is shown before the act, not after it.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-AU1 | Saved audiences (reusable segments) with name, size and quality badge (High / Med / Low). | Should | 🟡 | `components/ads/audiences-view.tsx`, `lib/ads/audiences.ts` (`AUDIENCE_BADGE`, `QUALITY_BADGE`, `describeAudienceSource`), `lib/store/slices/adAudiencesSlice.ts`, `app/[orgnization]/ads-manager/audiences/page.tsx` | Built: every audience in one list whatever its kind — name, type badge, size, quality badge (High / Med / Low, each with a plain-words hint), status badge, what it was built from, how many identifiers were sent, and when it last synced. A size nobody has reported reads **"Not synced yet"** or **"Building…"** in the API's own words, never 0, so "nobody matched" and "nobody has looked" stay different things. Type and status filters, paging, Resync and Remove per row, and an empty state that explains what an audience is. **Never rendered or type-checked**, and a real size and quality only exist once a platform has reported them, which needs credentials. |
| AD-AU2 | Audience types: saved targeting, custom (from CRM leads or customer list upload, hashed), lookalike (from a source audience), retargeting (e.g. cart abandoners 30 days). | Should | 🟡 | `components/ads/audience-create-dialog.tsx`, `lib/ads/audiences.ts` (`AUDIENCE_ERROR_TEXT`, `describeAudienceError`, `RETARGETING_WINDOW_PRESETS`), `lib/store/slices/adAudiencesSlice.ts` (`reqToPreviewCrmAudience`, `reqToPreviewAudienceUpload`, `reqToCreateAdAudience`) | Built: a type picker over all five kinds, then one form per kind. Saved targeting reuses the Ad Sets targeting fields rather than a second copy of them. Custom from CRM picks one of the member's **saved lead views** — the same picker the Leads list uses — and shows how many of those leads could actually be matched before anything is confirmed. Custom from upload is a three-step wizard (choose file → row count and columns → confirm). Lookalike offers only the audiences a lookalike can be modelled on. Retargeting picks an event from a pixel on the Tracking sources list, with a window in days. Both custom kinds carry the hashing note before the act. **Never rendered or type-checked**; the build itself happens at a platform, so no audience has ever actually been created. |
| AD-AU3 | Pixel & conversion tracking: list of connected sources (Meta Pixel, Google Ads tag, TikTok Pixel) with ID, events tracked and status (Active / Warning / Inactive); "+ Add tracking source". | Must | 🟡 | `components/ads/tracking-sources-panel.tsx`, `lib/ads/audiences.ts` (`TRACKING_BADGE`), `lib/store/slices/adAudiencesSlice.ts` (tracking thunks), `components/ads/manager-shell.tsx` (the Pixel & tracking button) | Built: the second section of the Audiences tab — each source as a card with the platform, the pixel or tag id, the events it reports, a status badge and a "Check status" action; "+ Add tracking source" taking a platform and an id, with the common events optional; Remove with a confirmation. **A fourth status, Unknown**, is shown as well as the SRS's three, because a pixel nobody has checked yet must not be dressed up as Active. **A live check needs credentials** and has never been run; TikTok can be listed but never checked, and the row says so instead of offering a button that would do nothing. |

## Decisions (2026-12-04)

### Tracking sources are a section of the Audiences tab, not a tab of their own
A retargeting audience cannot exist without a pixel, and the first thing somebody hits when they try to make one is "you have no tracking source". Putting the two on one tab makes the fix a click away rather than a hunt. The section lives in the URL (`?section=tracking`) so the error's own link, and the shell's **Pixel & tracking** button, can land straight on it. That button used to open the "coming soon" panel; it now goes to the real list.

### The API words the statuses, the screen only colours them
Every label on this screen — the type, the status, the quality, the size when there is none, the reason a platform cannot be asked, the message after a delete — is the sentence the API sent. The screen adds a colour and a hint, never its own wording. Two reasons: the backend is the one that knows whether a size came from a platform or from nowhere, and a label written twice drifts. Colour is never the only carrier; each badge pairs it with words.

### The privacy note comes before the act, not after
Both custom kinds show, above the form and before the confirm button, that only a one-way hash of an already-normalised email or mobile is ever sent and that names and raw contact details never leave OrbitOps. The API sends its own `privacy_note` with every preview and that is what is shown, so the promise on screen is the promise the code keeps.

### An estimate is a help, never a gate
The CRM preview shows the total leads in the chosen view, how many of them have an email or mobile at all, and how many would be skipped. A view where nothing is matchable is refused by the API, not by the screen, so the two can never disagree about what would have been sent.

### Google is refused up front, not after a failed save
Google removed similar audiences in 2023 and its remarketing lists are defined inside Google Ads from the Google tag, so the API refuses a Google lookalike and a Google retargeting audience by design. The dialog shows that reason **before** the form instead of letting somebody fill one in and then be told no.

### Error codes in plain words
`SOURCE_AUDIENCE_TOO_SMALL`, `NO_TRACKING_SOURCE`, `EVENT_NOT_TRACKED`, `NO_MATCHABLE_LEADS`, `UPLOAD_EXPIRED`, `RESYNC_TOO_SOON` and the rest are never shown as codes. The API's own message is shown when there is one; `AUDIENCE_ERROR_TEXT` is the fallback for the case where there is not — a request that never reached the API, where the code is all there is. `NO_TRACKING_SOURCE` additionally keeps the dialog open with a direct link to the Tracking sources section.

### Removing an audience says what happens at the platform
A built audience is left where it is at Meta or Google, because an ad set there may be using it. The confirmation says that in the platform's name and points at that platform's own manager; for an audience that never reached one it says plainly that nothing changes there.

### Access
- **`ads.view` to see the tab, `ads.manage` to change anything**, which is what the API checks. A viewer sees the list, the sizes and the statuses, and none of the buttons.
- **The three questions in the same order as the other tabs**: role first (`NoAccess`), then the plan's `ads_enabled`, then whether any platform flag is on.
- "Not configured by OrbitOps yet" is worded as the rest of Ad Manager words it (`AUDIENCE_UNAVAILABLE_TEXT` mirrors the shared reasons), so a platform that cannot be asked reads the same here as on the other tabs.

## Pending from the backend
**Nothing.** Every route this tab needs exists: `GET/POST /app/integrations/ads/audiences`, `GET/DELETE …/audiences/:id`, `POST …/audiences/:id/resync`, `GET …/audiences/crm-preview`, `POST …/audiences/upload-preview`, `GET/POST …/tracking-sources`, `DELETE …/tracking-sources/:id` and `POST …/tracking-sources/:id/check`.

Waiting on credentials rather than on code, and named as such on screen:
- **Building a custom audience at a platform** needs Meta Custom Audiences access (Advanced Access plus the Custom Audience terms accepted) or Google Customer Match access, which Google gates on account history and spend.
- **A lookalike** needs the same, plus a source audience the platform agrees is large enough.
- **A real size and quality badge** come from the platform's own count, so both stay empty until then.
- **A pixel's live status** needs the platform's own health figures; without them every source stays Unknown.

See the backend spec's Deployment section for the exact per-platform requirements.

## Testing
**No test was written and no test was run for this work, by instruction** (2026-12-04). `tsc`, `npm run lint` and `npm run build` were not run either, by the same instruction, so nothing on this screen has been type-checked or rendered.

The untested risk that matters most is not on this screen: the hashing of emails and mobiles happens entirely in the backend, and a mistake there either leaks raw data to an ad platform or silently matches nobody. What this screen is responsible for is the promise about it — the note that says only hashed identifiers are sent — and that promise is only as true as the backend code behind it. Next after it is the CRM audience's record scope: the count shown before confirming comes from the API under the member's own scope, so the screen never decides which leads are included, but it also cannot prove the number it shows is scoped correctly.

## Out-of-SRS behaviour
- Tracking sources as a section of the Audiences tab, with the section in the URL, and the shell's **Pixel & tracking** button pointed at it.
- The **Unknown** status, which the SRS does not list, for a source nobody has checked.
- The status badges for an audience (Draft / Building / Active / Error) and the "Not synced yet" / "Building…" wording for an unknown size; the SRS names only name, size and quality.
- Type and status filters, paging, Resync per row, Remove per row with its platform-aware confirmation.
- The CRM preview's matchable and skipped counts, and the upload wizard's column detection.
- The window-in-days presets on a retargeting audience, and the free-text event box beside the common events.
- Marking the Audiences tab `built` in `lib/ads/manager-tabs.ts`, which takes it out of the shared "coming soon" panel.

## Change Request History
- 2026-12-04: Implemented AD-AU1, AD-AU2 and AD-AU3 — the Audiences tab with its list, filters and paging; the five-type create dialog including the saved-lead-view picker, the upload wizard and the hashing note; the Tracking sources section with add, remove and check; every error code in plain words. New: `lib/ads/audiences.ts`, `lib/store/slices/adAudiencesSlice.ts`, `components/ads/audiences-view.tsx`, `components/ads/audience-create-dialog.tsx`, `components/ads/tracking-sources-panel.tsx`, four `apiRoutes` entries, the `adAudiences` reducer, the real audiences page in place of the placeholder, and the shell's Pixel & tracking button repointed. No tests, lint, build or type-check run, by instruction. Asked by Raj.
