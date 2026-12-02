# Lead search, filter and sort
**SRS section:** 5.4 · **Requirement IDs:** LD-F1, LD-F2, LD-F3, LD-F4 · **Priority:** Must 4 · **Feature flag:** crm_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/leads/search-filter-sort/spec.md)
**Overall status in this project:** 🟢 (4 of 4 requirements implemented)

## Summary
Finding the right leads. Everything happens on the server: one search box, a row of quick filters, and a dialog for building a condition tree over any lead field. Whatever is on screen can be saved as a named view, through the shared saved-views bar. Used by all roles with lead access.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| LD-F1 | Search records by name, company, email, mobile and tags (partial match). | Must | ✅ | `app/[orgnization]/leads/page.tsx` (`searchInput`, `search`, `SEARCH_DEBOUNCE_MS`) | One box, typed into, debounced, sent as `?search=`. The API matches name, company, email, mobile — including a number written differently from how it was saved — and tags. Nothing is matched in the browser. |
| LD-F2 | Quick filters: lifecycle status (Active, Closed, Dead), ownership (Self, My team, All — limited by role), pipeline, channel (CHL). | Must | ✅ | `app/[orgnization]/leads/page.tsx` (`ownershipChoices`, `lifecycleFilter`, `channelFilter`, `filters`), `components/leads/pipeline-selector.tsx` | Lifecycle, ownership, pipeline and channel each send their own query parameter. The ownership dropdown offers only what the member's role allows (`ownershipChoices` reads `user.scopes.leads` and whether they are in a team), and a member whose scope is their own records sees a line of text instead of a dropdown. The pipeline selector is the pipelines feature's own component, reused. Priority, temperature and source sit beside them (see Out-of-SRS). |
| LD-F3 | Advanced filter builder: any field, operators (is, is not, contains, before, after, between, empty), AND/OR groups. | Must | ✅ | `components/leads/advanced-filter-dialog.tsx`, `lib/leads/advanced-filter.ts`, `app/[orgnization]/leads/page.tsx` (`advancedFilter`, `applyAdvancedFilter`) | A dialog that builds a condition tree: field, operator, value, with groups nested inside groups up to the API's own limit. The field list, the operators each field allows and a choice list's options all come from `GET /leads/filter-fields`, so the dialog cannot offer a combination the server refuses, and a field this organization adds appears without a release. The value control follows the field's type — a date input for a date, the list's own options for a choice list, a checkbox for yes/no, a dropdown of the screen's own stages, sources, channels, pipelines or people for a reference — and `is empty` takes no value at all. The tree travels as the `filter` query value, so it reaches the board, the export and a bulk action unchanged. A chip on the button says how many conditions are on. |
| LD-F4 | Save filters as named views (see SH-L4). | Must | ✅ | `components/shared/saved-views-bar.tsx`, `hooks/useServerList.ts`, `app/[orgnization]/leads/page.tsx` (`applyFilters`, `SavedViewsBar`) | **Reused, not rebuilt.** The bar above the list is the shared list-behaviours component, pointed at `list_key: "leads"`. Saving captures the quick filters, the search, the advanced condition tree, the sort, the columns and which view was open; applying one puts all of it back — the tree included, read out of the view's stored JSON. Private or shared, with a per-member default. |

## Decisions (2026-12-01)
1. **The condition tree is just another filter value.** It is serialised to JSON and carried as `filters.filter`, beside `search`, `lifecycle` and the rest. That is why it reaches the board, the export, every bulk action and a saved view without any of them knowing about it.
2. **The builder's catalog is the API's.** No field list, operator list or type rule is written out in this repo. `lib/leads/advanced-filter.ts` holds the tree's shape and the editing helpers only.
3. **An unfinished row is dropped, not refused.** A condition with no value yet is left out of what is sent, so a half-typed row never blocks Apply. The Apply button is disabled only while nothing at all is complete.
4. **The dialog edits a copy.** Closing it without applying leaves the list exactly as it was; "Clear advanced filter" applies "none" rather than closing quietly, so the list and the dialog can never disagree.
5. **The caps are the server's, shown here.** The condition and group buttons stop at the limits `GET /leads/filter-fields` reports, so the member is not allowed to build something that is refused on Apply.
6. **Ownership choices are narrowed before they are drawn.** The dropdown is built from the member's own record scope, so "All leads" is not offered to someone who may only see their own — the API would cap it anyway, and offering it would look like a bug.

## Pending from the backend
Nothing. `GET /leads/filter-fields`, `?filter=`, `POST /leads/search-advanced` and the extended search are all built; see the backend spec. `POST /leads/search-advanced` is not used by this screen yet: every tree built here fits in a URL, and the GET keeps the list, the board and the export reading one code path. It is there for a tree that does not fit.

## Testing
**No tests were written or run for this work, by instruction** (2026-12-01).

## Out-of-SRS behaviour
- Priority, temperature and source quick filters, which the SRS does not list.
- A chip on the Advanced filter button summarising the tree.
- The advanced tree can also name lifecycle, stage, pipeline, source, channel and owner, so a saved view can hold "stage is X or stage is Y", which no quick filter can say.

## Change Request History
- 2026-12-01: the advanced filter builder (LD-F3) built, with the API's own field catalog behind it and the tree carried as a plain filter value; search confirmed server-side and now covering mobile and tags; the quick filters confirmed complete; saved views confirmed as the shared list-behaviours bar, reused rather than rebuilt. No tests written or run, by Raj's instruction. Asked by Raj.
