# Creatives tab
**SRS section:** 6.7 · **Requirement IDs:** AD-CR1, AD-CR2, AD-CR3, AD-CR4 · **Priority:** Must 3, Should 1 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/creatives/spec.md)
**Overall status in this project:** 🟡 (3 of 4 requirements complete since 2026-12-01; AD-CR2's CTR shows "Not linked yet" because no creative can be linked to an ad yet — see the named gap)

## Summary
The Ad Manager's Creatives tab: the library grid, the upload dialog with its pre-check, one creative up close with its ad copy editable, and delete with confirmation. Used by Marketing Manager and Tenant Admin.

Built on 2026-12-01, on the backend's creative library. **Nothing on this tab needs a connected Meta or Google account**, because a creative is the organization's own file: a tenant whose plan includes Ads can fill the library today, before any ad platform is connected. Which platforms the plan includes still matters, because that is what a file is checked against.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-CR1 | Creative library with Upload media; types: Image, Video, Carousel. | Must | ✅ | `app/[orgnization]/ads-manager/creatives/page.tsx`, `components/ads/creatives-library.tsx`, `creative-card.tsx`, `creative-upload-dialog.tsx`, `creative-preview.tsx`, `lib/ads/creatives.ts`, `lib/store/slices/adCreativesSlice.ts` | Built: the grid with a format filter and paging, an "Upload media" button that opens the dialog, all three types, and the tab now marked `built` in `lib/ads/manager-tabs.ts` so it no longer shows the "coming soon" panel. A carousel's cards are added, removed and reordered in the dialog, and the order they are in is the order they are uploaded and kept. |
| AD-CR2 | Each card shows preview, name, format badge and CTR. | Must | 🟡 | `components/ads/creative-card.tsx`, `creative-preview.tsx`, `lib/ads/creatives.ts` (`ctrPlaceholder`) | Built: the preview (an image thumbnail, a video's own poster frame through `preload="metadata"`, and a carousel's first card with a "N cards" overlay), the name, the format badge whose wording comes from the API's `format_label`, and the platforms the file was checked against. **The CTR shows "Not linked yet"**, with the reason in a tooltip and again in plain words on the detail view — see the named gap. No zero is shown, because a 0% would read as a creative nobody clicks. |
| AD-CR3 | Validate files against each platform's size, ratio and duration specs before upload; uploads count toward storage. | Must | ✅ | `lib/ads/creatives.ts` (`measureFile`, `preCheckFile`, `carouselShapeProblem`, `carouselLimits`), `components/ads/creative-upload-dialog.tsx` | Built: the browser measures the picture or video itself and checks it against the **same limits the API uses**, fetched from `GET /creatives/specs` rather than copied, so the two can never drift. Every problem is listed at once, one per platform, each naming the platform, the limit and the file's own figure. Ticking another platform re-checks the files already chosen. The upload is blocked while a problem stands, and **the server's refusal is shown word for word** when one gets through. Storage is the API's business and is counted there. |
| AD-CR4 | Creative fields: primary text, headline, description, call-to-action, destination URL or WhatsApp number. | Should | ✅ | `components/ads/creative-destination-fields.tsx`, `creative-upload-dialog.tsx`, `creative-detail-dialog.tsx` | Built: all five, fillable on upload and editable afterwards. "Destination URL **or** WhatsApp number" is a two-button toggle: only the chosen side is shown, and only the chosen side is sent, so the two can never both be active — the rule the API enforces, shown rather than explained after the fact. The call to action is the API's own fixed list, with a readable label for each value. |

## One named gap

### CTR (blocks AD-CR2)
A creative gets a click-through rate only once it is used on an ad, and ads do not exist in this product. The API answers `ctr: null`, `ctr_unavailable_reason: "not_linked_to_any_ad"` and `linked_to: []` on every creative, so this tab shows **"Not linked yet"** on the card, the reason on hover, and a sentence on the detail view saying ads and ad sets are not built yet.

**Blocked on: the Ad Sets and Ads feature** (SRS 6.6 and the ads the create-campaign wizard AD-T4 publishes), which must record which ad each creative is on and store per-ad impressions and clicks. When the API starts sending a real `ctr`, `ctrPlaceholder` in `lib/ads/creatives.ts` already shows it and nothing else changes. Nothing in this project can unblock it, and no number is invented meanwhile.

## Decisions (2026-12-01)

### The pre-check is a courtesy, never the gate
- The browser measures the file (`measureFile`: an `Image` for a picture, a `<video preload="metadata">` for a video) and checks it against the limits `GET /creatives/specs` returned.
- **The limits are fetched, not copied.** A hardcoded table here would quietly disagree with the API the first time a figure is corrected there.
- **A file the browser cannot decode is not assumed fine**: it is left unmeasured and sent, and the server's `MEDIA_UNREADABLE` is shown. Only the server actually knows.
- **Every spec failure the server reports is shown word for word.** Its message already names the platform, the limit and the file's figure; rewording it here would only let the two drift apart. `describeCreativeError` reworders only the codes that need the member's own context (permissions, storage full, plan).
- **Every problem is listed at once**, per file and per platform, rather than one per attempt.

### The grid
- **A video is shown as its poster frame, not played.** The grid is for recognising a creative; `preload="metadata"` fetches only enough to draw the first frame, which matters because the link is to a private file with no CDN behind it.
- **A carousel shows its first card with a "N cards" overlay**, so the grid never looks like it lost the rest.
- **A plain `<img>`, not `next/image`.** The link is signed and expires in minutes; Next's optimizer would cache a URL that stops working.
- **A preview link is never put in Redux or storage.** It is fetched when the card is on screen and kept in that component's own state, the same rule `openAttachment` follows for lead files.

### Editing
- **The file cannot be changed, and the dialog says why**: a different picture is a different creative, so the library keeps a record of what was used. The API refuses a file on that route for the same reason.
- **An emptied box clears the field.** On upload a blank field is left out (nothing to clear yet); on edit it is sent as empty, which the API reads as "clear this".

### Carousels
- **Cards are arranged in the dialog, not afterwards.** The order they are in is the order they upload in and the order they keep, so there is no reorder call and no half-built carousel in the library.
- **Changing the type clears the chosen files**, rather than silently dropping the extras a carousel had.
- **The card limits come from the strictest chosen platform**, the same rule the API applies, and a carousel aimed at Google is blocked with the reason (Google has no carousel ad of this shape).

### Access
- **`ads.view` to see it, `ads.manage` to change it**, which is what the API checks. A member with only `ads.view` sees the whole library and none of the buttons that change it, and the detail dialog opens read-only with "Close" instead of "Save".
- **The three questions in the same order as the other tabs**: role first (`NoAccess`), then whether the plan includes `ads_enabled`, then whether any platform flag is on — so nobody is told the wrong reason. A plan with `ads_enabled` but no platform flag says so plainly, because a creative could not be checked against anything.
- **Only the plan's own platforms are offered as targets**, since the API refuses the others.

## Pending from the backend
**Nothing.** Every route this tab needs is built and needs no ad-platform credential:
`GET /app/integrations/ads/creatives`, `GET …/specs`, `GET …/:id`, `GET …/:id/preview`, `GET …/:id/cards/:cardId/preview`, `POST …`, `PATCH …/:id`, `DELETE …/:id`.

Two things are waiting on work outside this feature, neither of which blocks the tab:
- **A real CTR**, which needs the Ad Sets and Ads feature (see the gap above).
- **409 `CREATIVE_IN_USE` on delete**, which is handled here and shown in plain words, but cannot occur until a creative can be linked to an ad.

## Testing
**No test was written and no test was run for this work, by instruction** (2026-12-01). `npm run lint`, `npm run build` and `tsc` were not run either, by the same instruction, so nothing here has been type-checked or rendered.

## Out-of-SRS behaviour
- The format filter and paging on the library grid.
- The "N cards" overlay on a carousel tile, and the card strip on the detail view.
- Showing which platforms each creative was checked against, as badges.
- The destination toggle itself: the SRS writes "destination URL or WhatsApp number" as a field list, not as a choice a screen has to present.
- Listing every pre-check problem at once, and re-checking chosen files when a platform is ticked.
- Marking the Creatives tab `built` in `lib/ads/manager-tabs.ts`, which takes it out of the shared "coming soon" panel.

## Change Request History
- 2026-12-01: Implemented AD-CR1, AD-CR3 and AD-CR4 and the non-CTR half of AD-CR2: the library grid with previews and format badges, the upload dialog with a browser-side pre-check against the API's own platform limits and carousel card ordering, the detail dialog with the AD-CR4 fields and the one-destination toggle, delete with confirmation, and `ads.view` / `ads.manage` read-only and hidden states. CTR left as "Not linked yet" and blocked on the Ad Sets and Ads feature. No tests, lint, build or type-check run, by instruction. Asked by Raj.
