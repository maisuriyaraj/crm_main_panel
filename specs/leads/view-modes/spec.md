# Lead view modes
**SRS section:** 5.3 · **Requirement IDs:** LD-V1, LD-V2, LD-V3, LD-V4, LD-V5 · **Priority:** Must 3, Should 2 · **Feature flag:** crm_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/leads/view-modes/spec.md)
**Overall status in this project:** 🟢 (3 of 3 Must requirements implemented; Grid and Calendar still to come)

## Summary
The ways to view leads. The table runs on the shared list component — server sort, server paging, the member's column choices, the saved-views bar — and a lead's stage or owner is changed from the row itself. The board reads the API's grouped answer, so it shows exactly the leads the table does, column by column, and loads more cards per column. Both views show the same match count. Grid and Calendar are not built. Used by all roles with lead access.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| LD-V1 | Table/List: row-and-column layout, sortable headers, column chooser, inline edit of status and owner, row actions (edit, delete, call). | Must | ✅ | `components/shared/server-list.tsx`, `components/shared/column-chooser.tsx`, `components/leads/inline-picker.tsx`, `app/[orgnization]/leads/page.tsx` (`columns`, `quickEdit`, `handleInlineStageChange`, `handleInlineOwnerChange`) | Sortable headers with arrows and the column chooser both come from the list-behaviours feature, **not rebuilt here**. Stage and owner are edited in the row through a popover picker: the change shows at once, the server's answer replaces the row, and a refusal reloads the page of rows and says why. A stage that needs a reason is routed to the reason dialog instead, the same path a board drag takes. Row actions are call, edit and delete. |
| LD-V2 | Kanban/Pipeline: one column per stage with a record-count badge; cards show name, company, mobile, owner, source, tags and call indicator; drag and drop moves a lead between stages and is logged; quick-add (+) at each column's foot creates a lead in that stage; columns load more cards on scroll. | Must | ✅ | `components/leads/kanban-board.tsx`, `components/leads/kanban-card.tsx`, `app/[orgnization]/leads/page.tsx` (`boardQuery`, `handleLoadMoreColumn`, `handleQuickAdd`) | Columns come from `GET /leads/kanban`, each with the server's own count for the whole column. Cards show name, company, mobile (a `tel:` link with the coloured call indicator), source, value, tags, temperature and the owner's initials. Drag and drop moves a lead and is logged server-side. "Add lead here" at a column's foot opens the create form with that stage chosen. "Load more" fetches the next page of that one column and leaves the others alone — a button rather than a scroll trigger, which would fire mid-drag. |
| LD-V3 | Grid: card grid with the same card content, for browsing. | Should | ❌ | — | No grid view. The card component is ready to reuse; only the layout and the tab are missing. |
| LD-V4 | Calendar: day, week and month views of leads by next follow-up date (or created date, selectable); drag to reschedule. | Should | ❌ | — | No calendar view, and no calendar endpoint behind it either. |
| LD-V5 | Filters, search and sort carry across view modes; the total record count is shown in every view. | Must | ✅ | `app/[orgnization]/leads/page.tsx` (`filters`, `boardQuery`, `total`) | One filter state feeds the table, the board, the export, every bulk action and a saved view. The board's query is the table's query minus the page, so the sort reaches it too. The count line sits above both views and reads the `total_matching` the API sends with each answer, so it is the same number in both. |

## Decisions (2026-12-01)
1. **The board does not filter in the browser.** It asks the API to group the list by stage and renders what comes back. The old board filtered a page of rows it had loaded, which is how a board and a table start disagreeing.
2. **One filter state, two views.** `filters` is built once and handed to the list hook, the board query, the export and the saved-views bar. There is no board-only filter and no view-only search.
3. **Inline edit is optimistic, and reconciled from the answer.** The quick-edit route answers the whole lead, and the reducer replaces the row with it, so nothing is kept in the component to roll back to. A refusal reloads that page of rows instead — the server's own answer, not a guess at the old value.
4. **A reason-stage is never edited inline.** There is nowhere in a table row to type a reason, so picking such a stage opens the reason dialog, which the board's drag already uses.
5. **"Load more" per column, not an automatic scroll trigger.** An intersection observer in a draggable column fires while a card is being dragged over the column's foot.
6. **Quick-add passes a stage, not a pre-made lead.** The create form takes `defaultStageId`, so the member still fills the form and every create rule applies unchanged.

## Pending from the backend
Nothing. `GET /leads/kanban`, `PATCH /leads/:id/quick-edit` and `total_matching` are built; see the backend spec.

**Depends on another feature:** the call row action and the card's phone link are `tel:` links, because LD-A6's built-in dialler does not exist. The colour comes from the lead's last logged call, which does work. When telephony ships, the link becomes a call action; nothing else here changes.

## Testing
**No tests were written or run for this work, by instruction** (2026-12-01).

## Out-of-SRS behaviour
- An Analytics tab sits beside the views (see `leads/analytics`); it still counts one page of up to 100 rows and says so.
- A Deleted tab, for restoring a deleted lead (LD-A3).
- The board shows a "No stage" column when any lead has no stage, because such a lead would otherwise be invisible there.
- A column shows the value of the cards it has loaded, not of the whole column.

## Change Request History
- 2026-12-01: the board moved onto `GET /leads/kanban` with per-column counts, per-column "load more" and a quick-add; inline stage and owner editing in the table through `PATCH /leads/:id/quick-edit`; a call row action; mobile and source on the card; one match count above both views. The column chooser and the saved-views bar were already the shared list-behaviours components and were reused as they are. No tests written or run, by Raj's instruction. Asked by Raj.
