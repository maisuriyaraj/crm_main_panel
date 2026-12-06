# Lead view modes
**SRS section:** 5.3 · **Requirement IDs:** LD-V1, LD-V2, LD-V3, LD-V4, LD-V5 · **Priority:** Must 3, Should 2 · **Feature flag:** crm_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/leads/view-modes/spec.md)
**Overall status in this project:** 🟢 (3 of 3 Must and 2 of 2 Should requirements implemented)

## Summary
The ways to view leads. The table runs on the shared list component — server sort, server paging, the member's column choices, the saved-views bar — and a lead's stage or owner is changed from the row itself. The board reads the API's grouped answer, so it shows exactly the leads the table does, column by column, and loads more cards per column. The grid reads the same list again and lays the board's card out in rows that wrap, loading more at the foot. The calendar reads the same list grouped by day over a window, as a month grid, a week of columns or one day's list, and a card dragged onto another day reschedules its follow-up. All of them show the same match count and share one filter state. Used by all roles with lead access.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| LD-V1 | Table/List: row-and-column layout, sortable headers, column chooser, inline edit of status and owner, row actions (edit, delete, call). | Must | ✅ | `components/shared/server-list.tsx`, `components/shared/column-chooser.tsx`, `components/leads/inline-picker.tsx`, `app/[orgnization]/leads/page.tsx` (`columns`, `quickEdit`, `handleInlineStageChange`, `handleInlineOwnerChange`) | Sortable headers with arrows and the column chooser both come from the list-behaviours feature, **not rebuilt here**. Stage and owner are edited in the row through a popover picker: the change shows at once, the server's answer replaces the row, and a refusal reloads the page of rows and says why. A stage that needs a reason is routed to the reason dialog instead, the same path a board drag takes. Row actions are call, edit and delete. |
| LD-V2 | Kanban/Pipeline: one column per stage with a record-count badge; cards show name, company, mobile, owner, source, tags and call indicator; drag and drop moves a lead between stages and is logged; quick-add (+) at each column's foot creates a lead in that stage; columns load more cards on scroll. | Must | ✅ | `components/leads/kanban-board.tsx`, `components/leads/kanban-card.tsx`, `app/[orgnization]/leads/page.tsx` (`boardQuery`, `handleLoadMoreColumn`, `handleQuickAdd`) | Columns come from `GET /leads/kanban`, each with the server's own count for the whole column. Cards show name, company, mobile (a `tel:` link with the coloured call indicator), source, value, tags, temperature and the owner's initials. Drag and drop moves a lead and is logged server-side. "Add lead here" at a column's foot opens the create form with that stage chosen. "Load more" fetches the next page of that one column and leaves the others alone — a button rather than a scroll trigger, which would fire mid-drag. |
| LD-V3 | Grid: card grid with the same card content, for browsing. | Should | ✅ | `components/leads/leads-grid.tsx`, `components/leads/kanban-card.tsx` (`static`), `app/[orgnization]/leads/page.tsx` (`gridQuery`, `handleLoadMoreGrid`, `LIST_VIEWS`), `lib/store/slices/leadsSlice.ts` (`reqToGetLeadsGrid`, `gridLeads`) | Built 2026-12-06. A fifth tab at `?view=grid`, fed by the existing `GET /leads` — no new endpoint, because none was built server-side. The board's card is reused unchanged, with a `static` prop that turns off dragging where there is nothing to drop onto. Paging is a "Load more" button at the foot that appends the next page, matching the board's per-column button. Clicking a card opens the same detail sheet. Filters, search, sort, saved views and the column chooser are the same shared state the List and Kanban tabs use, under the same `list_key: 'leads'`; no grid-only preference key was added. |
| LD-V4 | Calendar: day, week and month views of leads by next follow-up date (or created date, selectable); drag to reschedule. | Should | ✅ | `components/leads/leads-calendar.tsx`, `lib/leads/calendar.ts`, `app/[orgnization]/leads/page.tsx` (`calendarQuery`, `handleReschedule`, `openCalendarDay`, `stepCalendar`), `lib/store/slices/leadsSlice.ts` (`reqToGetLeadsCalendar`, `reqToRescheduleLead`), `lib/leads/mappers.ts` (`mapLeadCalendarFromApi`) | Built 2026-12-06, once `GET /leads/calendar` and `PATCH /leads/:id/reschedule` existed. A sixth tab at `?view=calendar` with a Day / Week / Month toggle and a Next follow-up / Created date toggle. All three spans are one API window of different widths, worked out from the span and the date on screen — the API takes from/to and knows nothing about day, week or month. Month is a whole-weeks grid (always 35 or 42 days, inside the API's 92-day cap) with the day's count and up to three chips per cell; week is seven columns of the board's own card; day is a list of rows. Dragging a card onto another day calls the reschedule route through dnd-kit — the board's own context, sensor and 6px distance — and **dragging is off entirely on created date and in the day view**. Clicking anything opens the same detail sheet. One filter state with the other views; the span, the `by` and the date are view state, not filters. |
| LD-V5 | Filters, search and sort carry across view modes; the total record count is shown in every view. | Must | ✅ | `app/[orgnization]/leads/page.tsx` (`filters`, `boardQuery`, `total`) | One filter state feeds the table, the board, the grid, the calendar, the export, every bulk action and a saved view. The board's, the grid's and the calendar's query is the table's query minus the page, so the sort reaches all three. The count line sits above every view and reads the `total_matching` the API sends with each answer. The calendar's is the count **for the period on screen**, and the line says so, because a calendar is a window by definition — anything else would make it look as though leads had gone missing. |

## Decisions (2026-12-01)
1. **The board does not filter in the browser.** It asks the API to group the list by stage and renders what comes back. The old board filtered a page of rows it had loaded, which is how a board and a table start disagreeing.
2. **One filter state, two views.** `filters` is built once and handed to the list hook, the board query, the export and the saved-views bar. There is no board-only filter and no view-only search.
3. **Inline edit is optimistic, and reconciled from the answer.** The quick-edit route answers the whole lead, and the reducer replaces the row with it, so nothing is kept in the component to roll back to. A refusal reloads that page of rows instead — the server's own answer, not a guess at the old value.
4. **A reason-stage is never edited inline.** There is nowhere in a table row to type a reason, so picking such a stage opens the reason dialog, which the board's drag already uses.
5. **"Load more" per column, not an automatic scroll trigger.** An intersection observer in a draggable column fires while a card is being dragged over the column's foot.
6. **Quick-add passes a stage, not a pre-made lead.** The create form takes `defaultStageId`, so the member still fills the form and every create rule applies unchanged.

## Decisions (2026-12-06)
1. **The grid is the list again, not a third source.** It reads `GET /leads` with the board's own query — the table's filters, search, sort and page size, minus the page. There is no grid-only filter, no grid-only search and no grid endpoint, because the backend confirmed none was needed: the list already answers every field the card shows.
2. **The card is the board's card, unchanged.** `kanban-card.tsx` gained one prop, `static`, which reuses the disable path the drag overlay already used. It turns dragging off and makes the cursor a pointer, because there is nothing in a grid to drop a card onto. Nothing about the card's content was touched, so a lead looks the same wherever it is browsed.
3. **The grid accumulates; the table replaces.** A table shows one page at a time, a grid grows downward. So the grid keeps its own loaded pages in the slice (`gridLeads`) rather than reading `state.leads`, which the table replaces on every fetch. Sharing one array would have meant one view clearing the other's cards.
4. **"Load more" is a button, not a scroll trigger** — the same decision the board's columns made, and for a second reason here: a button can say how many are left.
5. **The page asked for comes from the store, not the component.** `handleLoadMoreGrid` sends `gridPage + 1`, where `gridPage` is the last page the reducer actually recorded, and the handler refuses to fire while one is in flight. A lead already on screen is dropped by id when a page is appended, as the board's column load-more already does, so a page boundary that shifts under the member cannot double a card.
6. **Any filter, search or sort change restarts the grid at page one.** Appending a new filter set's first page onto the old set's cards would leave leads on screen that no longer match. The same effect that refetches the table and the board does this.
7. **No grid-specific preference key.** The API's list catalog already lists `grid` among the leads list's `view_modes`, so a saved view carries the Grid tab as it carries Kanban, under the same `list_key: 'leads'`. The column chooser is a table concern and is not shown on the grid — the card decides its own fields, as it does on the board — so the grid needs no field the saved-view system does not already carry.
8. **No bulk selection on the grid**, exactly as on the board: there are no checkboxes, so the bulk bar stays on the List tab.

## Decisions (2026-12-06, Calendar)
1. **Day, week and month are one window, not three reads.** The API takes `from`/`to` and knows nothing about the three spans; the screen turns whichever is chosen, plus the date being looked at, into a range. So adding a span later needs no API change, and the three cannot disagree about which leads match.
2. **The span, the `by` and the viewed date are view state, not filters.** They decide which window is read, not which leads match, so they stay out of `filters` and out of a saved view. A view that reopened on a period from months ago would look empty for no reason the member could see.
3. **Month asks for whole weeks.** `startOfWeek(startOfMonth(…))` to `endOfWeek(endOfMonth(…))`, so the grid has no ragged first and last row. That is always 35 or 42 days — checked across 2026–2029 — well inside the API's 92-day cap, and it always divides by seven.
4. **Weeks start on Monday**, which is how a sales week reads in this product.
5. **The drag is the board's drag.** The same dnd-kit context, the same `PointerSensor` and the same 6px distance constraint, so a click is never read as a drag and a card behaves the same wherever it is dragged. Only the drop target differs: a day instead of a stage.
6. **Dragging is off, not merely refused, when it cannot work.** On created date there is nothing to change — when a lead arrived is immutable — and in the day view there is no second day to drop onto. In both cases the cards are plainly non-draggable (`static`, the prop the grid added) and a line of text says why. A drag that always fails is worse than one that cannot start.
7. **A reschedule keeps the time of day.** Dropping a card moves the date and nothing else: somebody who set a follow-up for 10:30 still means 10:30. A lead with no follow-up yet gets 9am rather than midnight. The moment is sent with an offset, as the API requires.
8. **Reconciled from the answer, like the table's inline edit.** The route answers the whole lead, and the reducer moves the card to the day that lead really ended up on — which is not always the day it was dropped, because the API's own time zone decides the date. A refusal re-reads the window, so the card goes back from the server's answer and not from a copy kept in the component. It is deliberately **not** a refetch on success: a window can be 42 days of cards, and re-reading all of them to move one card would blank the calendar somebody is dragging in.
9. **"+N more" narrows to that day rather than rendering everything.** A cell has room for three chips; a day holding two hundred leads hands the whole calendar over to that one day. It moves the window, never the filters, so nothing the member searched for is lost.
10. **No "unscheduled" bucket.** The API already leaves out a lead with no date in the chosen field, and there is nowhere on a calendar to put one. See the open question below rather than treating this as settled.

### Open question for Raj
A lead with **no next follow-up date** is absent from the calendar entirely — the API excludes it and the panel adds no bucket for it. That is the honest reading of a calendar, but it means a lead nobody has scheduled is invisible in this view. If those should be reachable from here, the options are a side list beside the grid or a "no follow-up set" quick filter on the toolbar; the advanced filter can already find them today. **Not built, because it was not asked for.**

## Pending from the backend
Nothing. `GET /leads/kanban`, `PATCH /leads/:id/quick-edit`, `GET /leads/calendar`, `PATCH /leads/:id/reschedule` and `total_matching` are all built; see the backend spec.

**Not part of LD-V4, and not built on either side:** nothing reminds anyone of a follow-up. Reminders are a separate feature with their own table (`lead_followups`), which the backend deliberately left untouched. The calendar shows follow-ups; it does not chase them.

**Depends on another feature:** the call row action and the card's phone link are `tel:` links, because LD-A6's built-in dialler does not exist. The colour comes from the lead's last logged call, which does work. When telephony ships, the link becomes a call action; nothing else here changes.

## Testing
**No test was written or run for the 2026-12-06 Calendar work, by instruction, and nothing was opened in a browser.** What is therefore unproven:

- **Drag and drop across a month or week boundary.** A month grid shows days from the neighbouring months (greyed), and they are real drop targets. Dropping a card on one of those is unproven: the reschedule should succeed and the card should land on a cell the grid is still drawing, but whether the count on the outgoing day drops correctly, and what happens when a card is dragged to the last cell of the window, has not been seen.
- **The disabled-drag state on `by=created_at`.** The cards are rendered `static` and the sensors are swapped out, so nothing should start a drag at all. Neither half has been exercised; a bug here would mean dragging appears to work and silently does nothing, or is sent and refused.
- **The "+N more" narrowing.** It sets the anchor to that day and the span to Day, which should re-read a one-day window. Untested: that the day it lands on is the day that was clicked (the API's own time zone cuts the days, and the anchor is a local Date), and that going back to Month afterwards returns to the month the member came from — it returns to the month *containing that day*, which is the same month in every ordinary case but not for a greyed neighbouring-month cell.
- **The day the reducer moves a card to.** It is read from the saved lead's own `nextFollowupAt`, sliced to ten characters. If the API returns a moment whose UTC date differs from the organization's date, the card lands on the wrong cell until the window is re-read. The backend keeps its own zone, so this is exactly where the panel and the API could disagree.
- The time-of-day preservation in `momentOnDay`, and the 9am default for a lead with no follow-up yet.
- That a window of 35 or 42 days never trips the API's 92-day cap (checked arithmetically across 2026–2029, never against the running API).
- `counts_complete: false` showing its warning line.
- That the span, the `by` and the anchor really stay out of saved views, and that a saved view carrying `viewMode: "calendar"` opens this tab.

**No test was written or run for the 2026-12-06 Grid work either, by instruction, and nothing was opened in a browser.** What is therefore unproven:

- **The load-more paging not losing or duplicating a card.** The reducer drops a lead already on screen by id and the page number comes from the store rather than from a click, but nothing proves a second click mid-flight, or a lead created by someone else between two pages, leaves the grid right.
- **The saved-view and column-chooser state staying in sync across List, Kanban and Grid.** All three read one `useServerList` under `list_key: 'leads'`, and the grid writes `viewMode: 'grid'` into a saved view, but nothing proves a view saved on the Grid tab reopens on it, or that switching tabs leaves the filters and sort untouched.
- The grid restarting at page one on every filter, search, sort and pipeline change — and that it never appends a new filter set's page onto the old set's cards.
- The empty state: that the API's own words and its `create` / `clear_filters` action appear on the grid as they do on the table.
- That the card really does not drag on the grid, and that `useDraggable` outside a `DndContext` stays inert (it reads dnd-kit's default internal context, which was checked in the package but not exercised).
- The responsive column counts at each breakpoint, and that a card with no company, no mobile or no owner still lays out.

**No tests were written or run for this work, by instruction** (2026-12-01).

## Out-of-SRS behaviour
- An Analytics tab sits beside the views (see `leads/analytics`); it still counts one page of up to 100 rows and says so.
- A Deleted tab, for restoring a deleted lead (LD-A3).
- The board shows a "No stage" column when any lead has no stage, because such a lead would otherwise be invisible there.
- A column shows the value of the cards it has loaded, not of the whole column.
- **The calendar's Today button and its back/forward arrows.** The SRS names the three views but not how one moves between periods.
- **Month cells showing the neighbouring months' days, greyed.** The SRS says "month view"; a grid of whole weeks is how one is drawn without a ragged first row.
- **"+N more" narrowing the window to one day** instead of expanding a cell.
- **A line of text saying why cards do not drag** on created date and in the day view.
- **The warning when the API reports its per-day counts are incomplete** (`counts_complete: false`).

## Change Request History
- 2026-12-06: LD-V4 built (Part B). A sixth tab at `?view=calendar`:
  `components/leads/leads-calendar.tsx` with month, week and day layouts and the two
  toggles, `lib/leads/calendar.ts` for the span→window arithmetic,
  `reqToGetLeadsCalendar` and `reqToRescheduleLead` with the mapper and the day-moving
  reducer. Drag and drop reuses the board's own dnd-kit context, sensor and distance;
  a day is the drop target. Dragging is switched off entirely on created date and in
  the day view. "+N more" narrows the window to that one day. No new filter state: the
  span, the `by` and the viewed date are view state. One open question recorded rather
  than answered: whether a lead with no follow-up date should be reachable from this
  view at all. No tests written or run, and nothing opened in a browser, by Raj's
  instruction. Asked by Raj.
- 2026-12-06: LD-V3 built. A fifth tab at `?view=grid`, `components/leads/leads-grid.tsx`
  laying the board's own card out in a grid that wraps to the viewport, fed by the
  existing `GET /leads` with the board's query. `reqToGetLeadsGrid` and the `gridLeads`
  state append a page rather than replacing it, de-duplicating by id as the board's
  column load-more already does; a "Load more" button at the foot asks for the next page.
  `kanban-card.tsx` gained one `static` prop so the same card does not drag where nothing
  can be dropped — its content was not touched. No new endpoint (none exists server-side,
  and none was needed) and no grid-only preference key: the API's list catalog already
  lists `grid` among the leads list's view modes. No tests written or run, and nothing
  opened in a browser, by Raj's instruction. Asked by Raj.
- 2026-12-01: the board moved onto `GET /leads/kanban` with per-column counts, per-column "load more" and a quick-add; inline stage and owner editing in the table through `PATCH /leads/:id/quick-edit`; a call row action; mobile and source on the card; one match count above both views. The column chooser and the saved-views bar were already the shared list-behaviours components and were reused as they are. No tests written or run, by Raj's instruction. Asked by Raj.
