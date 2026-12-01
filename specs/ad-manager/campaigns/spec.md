# Campaigns tab
**SRS section:** 6.5 · **Requirement IDs:** AD-T1, AD-T2, AD-T3, AD-T4, AD-T5 · **Priority:** Must 4, Should 1 · **Feature flag:** ads_enabled + ads_meta / ads_google / ads_whatsapp
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/ad-manager/campaigns/spec.md)
**Overall status in this project:** 🟡 (AD-T1 and AD-T3 built on 2026-12-01; AD-T2's screen is built but has never moved a real campaign, because OrbitOps' Meta and Google credentials are not entered. AD-T4 and AD-T5 are ❌ and out of scope of this work.)

## Summary
The campaigns table, its on/off switch, its column chooser and its export, inside the Ad Manager's existing header, tabs and date range. Built on the shared list surface, so it sorts, pages, remembers columns and exports the same way Leads and Contacts do. Used by Marketing Manager, Tenant Admin.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| AD-T1 | Table titled "Campaigns – All accounts – <range>" with columns: On/Off toggle, Campaign (name + objective, e.g. Conversions, Awareness, Lead Gen), Platform, Status badge (Active / Paused / Ended / Draft / Error), Budget per day, Spent, Reach, Impressions, Clicks, CTR, CPC, ROAS. | Must | 🟡 | `components/ads/campaigns-table.tsx`, `components/ads/campaigns-view.tsx`, `lib/store/slices/adIntegrationsSlice.ts` (`reqToGetAdCampaignTable`), `app/[orgnization]/ads-manager/campaigns/page.tsx` | Built: every column the requirement names, in its order, on `ServerList`. The heading is the API's own finished line ("Campaigns – All accounts – 01-11-2026 to 30-11-2026", or the platform's name when one is chosen). Each status badge has its own colour, always with the word beside it, and its tooltip gives the platform's own status or the error behind an Error badge. **Reach and ROAS read "Not available"** with the API's reason in a tooltip — never a dash and never zero. **Not proven:** no real figure has ever arrived from Meta or Google, so the table has only ever been seen empty. |
| AD-T2 | The On/Off toggle pauses or resumes the campaign on the ad platform; the change is confirmed by the platform before the UI updates, and failures are shown. | Must | 🟡 | `components/ads/campaign-toggle.tsx`, `lib/store/slices/adIntegrationsSlice.ts` (`reqToToggleAdCampaign` and its three reducer cases) | Built: clicking shows a spinner immediately and the switch **does not move**; it changes only when the API answers with the status the platform confirmed, and the store writes only that one row. A failure leaves the switch exactly where it was and shows the API's plain message, plus the platform's own reason when it gave one and a line of advice for `TOGGLE_NOT_CONFIRMED`, `RECONNECT_REQUIRED` and `STATUS_NOT_TOGGLEABLE`. `TOGGLE_TOO_SOON` disables the switch and counts down from the API's `retry_after_seconds`; a successful change holds it for the same gap so a second click cannot be refused. A campaign whose status cannot be toggled (ended, draft, unknown) has the switch disabled with a tooltip saying why, and the whole control is disabled without `ads.manage`. **NEVER DONE FOR REAL:** no credentials exist, so every click so far would be refused by the API before it reaches a platform. |
| AD-T3 | Columns customisable; export to CSV/Excel. | Must | ✅ | `components/ads/campaigns-table.tsx` (via `ServerList`'s `ColumnChooser`), `hooks/useServerList.ts` with `listKey: "ad_campaigns"`, `components/shared/export-button.tsx`, `lib/exports.ts`, `lib/constants.ts` (`adCampaignExport`) | Built on the existing mechanisms: the chooser shows, hides and reorders the columns and saves them per member through `/app/list-preferences/ad_campaigns`, with the ⓘ help the API serves; the export menu offers CSV and Excel and sends the same platform, date range and filters the table is showing, so the file can never cover a different set of campaigns than the screen. Both need `ads.view`, which the API checks again. |
| AD-T4 | Create campaign wizard: platform → account → objective → name → budget (daily or lifetime) → schedule → audience → creatives → review → publish (or save draft). | Must | ❌ | — | **Out of scope of this work, by instruction (2026-12-01).** There is no API to create a campaign (the backend spec's AD-T4 is ❌), and the wizard also needs the audiences and creatives features, which do not exist. The header's "+ Create campaign" button is still the placeholder the header-navigation work left. |
| AD-T5 | Edit, duplicate and archive campaigns. | Should | ❌ | — | **Out of scope of this work, by instruction (2026-12-01).** No API for any of the three; duplicate also waits on campaign creation (AD-T4). |

## Design
- **Screens affected:** the Ad Manager's Campaigns tab (`app/[orgnization]/ads-manager/campaigns/page.tsx`). The header, tabs, platform switcher, date range and campaign search above it are unchanged — they belong to the area's layout and already write their choices into the URL, which this tab reads.
- **New components:** `components/ads/campaigns-table.tsx` (the table), `components/ads/campaign-toggle.tsx` (the switch).
- **Rewritten:** `components/ads/campaigns-view.tsx` now reads the new table endpoint and renders the table, keeping the alerts, Refresh buttons, per-currency cards and account/status filters it already had.
- **Reused:** `ServerList`, `ColumnChooser`, `ExportButton`, `useServerList`, `Truncated`, `Badge`, `Switch`, `Tooltip`, and the ads formatting helpers.
- **Tokens:** semantic tokens only — the badge colours are `chart-2` (Active), `chart-4` (Paused), `muted` (Ended), `chart-1` (Draft) and `destructive` (Error), the same chart tokens the KPI cards already use. No new colour.

## Decisions
1. **The switch shows the platform, not the click.** No optimistic update anywhere. A click gives a spinner and a disabled switch; the switch moves only on the API's confirmed status. A switch that flips while a campaign keeps spending money is worse than one that takes a second.
2. **A failure changes nothing on screen.** The rejected case clears only the pending flag, so the row keeps the status the platform last reported, and the reason is shown as a toast.
3. **Only the toggled row is updated.** The answer carries that campaign's new status, so the store patches that row rather than reloading the page: a reload would move rows under the cursor and ask the server for everything again.
4. **The cool-down is honoured, not hit.** The API refuses a second change within ten seconds, so the switch counts down and stays disabled — after a success as well as after a `TOGGLE_TOO_SOON`.
5. **"Not available" is spelt out.** Reach and ROAS are words, not a dash, with the API's own reason in the tooltip, because a dash reads as "nothing" and a zero reads as "failed".
6. **Statuses are the API's five badges.** The screen does not map any platform's vocabulary; it only picks a colour and a label per badge, and shows the platform's own word in the tooltip. A sixth, neutral "Unknown" badge covers a status the API could not place.
7. **The toggle column is not sortable**, although it is a column: sorting a table by a control people click would move rows out from under the cursor.
8. **Spend, clicks and the other figures are not sortable either**, because the API cannot sort by them (they are summed from another table over the chosen range). Only the stored campaign fields have sort arrows.
9. **Paging stays in the URL**, like the platform and the date range, so a reloaded or shared link opens on the same rows. The page size, sort and column choices come from `useServerList`.
10. **No selection and no saved-views bar on this tab.** There is no bulk action to select for (AD-T5 is not built), and the export already covers "everything matching". Both can be switched on later without changing the table.

## API Changes
None in this project. It consumes `GET /app/integrations/ads/campaigns/table`, `GET /app/integrations/ads/campaigns/export`, `POST /app/integrations/ads/campaigns/{id}/pause` and `.../resume`, plus the existing `/app/list-preferences/ad_campaigns`. All are described in the [backend spec](../../../../crm_backend/specs/ad-manager/campaigns/spec.md).

## Pending from the backend
Nothing is missing in the API for AD-T1 to AD-T3. What is missing is real data and real permission at the platforms:

- **OrbitOps' Meta and Google credentials, and Meta's App Review for `ads_management`.** Without them the API answers "not configured": the table shows its empty state and every toggle click is refused before a platform is called. This is the only thing standing between AD-T2 and ✅.
- **Reach** is not stored by the sync, so that column will read "Not available" until the sync pulls it. That is the sync's own spec, not this screen's.
- **ROAS** needs a conversion value, which needs conversion tracking on the tenant's own ad accounts.
- **Sorting by a figure** (spend, clicks, CTR) would need the API to sort across the metrics table; it refuses those sort fields today, so the table does not offer them.
- **AD-T4 and AD-T5** have no API at all: no create, edit, duplicate or archive route exists.

## Risks
- **The first real toggle changes live advertising.** Everything about the flow is unproven; the first click with real credentials will pause or resume a campaign that is spending money.
- **The status filter is built from the rows on the page**, so a status that exists only on a later page is not offered. The API has no "distinct statuses" endpoint.
- **The account filter has the same limit** and shows only accounts with campaigns in the range.
- **Needs manual checking** once credentials exist: the switch waiting and then moving, a refusal leaving it alone, the countdown, the column chooser surviving a reload, and that the .xlsx file opens in Excel.

## Implementation Notes
- 2026-12-01: built. No tests were written or run, and `tsc` and `eslint` were not run either, at the requester's instruction.
- `lib/lists/types.ts`'s `ListKey` now includes `ad_campaigns`.
- The old Campaigns tab read the combined campaign list (`/campaigns`) through `reqToGetAdCampaigns`; that thunk stays, because the platform switcher's state check still uses it, but the tab now reads the table endpoint.

## Out-of-SRS behaviour
- The "Unknown" status badge, and the platform's own status word in every badge tooltip.
- The cool-down countdown on the switch, and holding it after a success.
- The per-currency total cards under the table, and the two notes explaining the "Not available" columns (both served by the API).
- The ad account and status filters, and the "showing campaigns matching …" line.
- Hidden extra columns in the chooser (ad account, CPM, leads, lifetime budget, currency, start and end dates, last synced).
