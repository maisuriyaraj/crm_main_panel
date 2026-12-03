# Lead actions
**SRS section:** 5.5 · **Requirement IDs:** LD-A1, LD-A2, LD-A3, LD-A4, LD-A5, LD-A6, LD-A7 · **Priority:** Must 5, Should 2 · **Feature flag:** crm_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/leads/actions/spec.md)
**Overall status in this project:** 🟡 (5 of 7 requirements implemented, LD-A2 part-built)

## Summary
Adding, editing, deleting, importing and calling leads. Add, edit and delete work; the duplicate warning and the 30-day restore were built on 2026-11-27, Convert to client on 2026-11-28, bulk tags plus the import wizard on 2026-12-02, and the social lead-form screens on 2026-12-03. Integrated telephony does not exist in this panel, and social leads cover Meta and Google only — not WhatsApp. Used by Sales Executive, Sales Manager, Tenant Admin.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| LD-A1 | "+ Add Lead" form with validation and duplicate check; duplicates show the matching record with options to open it or create anyway. | Must | ✅ | `components/leads/duplicate-lead-dialog.tsx`, `createLead` in `app/[orgnization]/leads/page.tsx`, `components/leads/lead-form-dialog.tsx` | Submitting a new lead that matches an existing one opens a warning naming each match it may show, with **Open it** per match and **Add it anyway** for the lot. "Add it anyway" resends exactly the same body with `confirm_duplicate`. A match the member's role hides is reported as existing, with nothing identifying it, which is all the API sends. Validation also follows the new "any one of name, email or mobile" rule (see [lead-fields](../lead-fields/spec.md)). |
| LD-A2 | "Create Social Leads" pulls leads from connected Meta / Google / WhatsApp lead forms (see 9.2). | Should | 🟡 | `app/[orgnization]/ads-manager/lead-forms/page.tsx`, `components/ads/lead-forms-panel.tsx`, `components/ads/lead-form-mapping-dialog.tsx`, `components/leads/lead-origin.tsx`, `lib/ads/lead-forms.ts`, `lib/store/slices/adLeadFormsSlice.ts` | Built 2026-12-03. Leads are not "created" by a button: a form on Meta or Google is matched to lead fields once and switched on, and after that every person who fills it in arrives as a lead by itself. The new **Lead forms** tab in the Ad Manager lists each connected account's forms, with the platform's own state said in plain words — not part of your plan, not configured by OrbitOps yet, not connected, connection expired — and a **Match questions** dialog putting the form's questions beside a dropdown of lead fields, this organization's custom fields included, refusing to save until one question answers Email or Mobile. A switch per form starts and stops collecting. On the Leads screen a **Meta form** / **Google form** badge sits beside the source, and the lead's own panel says which platform's form it came from with a link to the campaign. **Missing:** WhatsApp, which is out of scope for the feature (leads from chats, not a form); and nothing here has been exercised against a real platform, because neither Meta's `leadgen_management` nor Google's lead form access is granted yet, so every screen has only ever been seen in its not-configured state. **Not type-checked, not linted, not opened in a browser.** |
| LD-A3 | Edit (pencil) and delete (trash) per lead; delete asks for confirmation and is a soft delete restorable for 30 days. | Must | ✅ | the Deleted tab, `components/leads/deleted-leads-view.tsx`, the delete confirmations in `app/[orgnization]/leads/page.tsx` | The confirmation now says the lead can be restored for 30 days instead of saying it cannot be undone, and the toast says where. The **Deleted** tab (shown only with `leads.delete`) lists the deleted leads of the board with the date each can be restored until and how many days are left, and a Restore button. Past the window the button is disabled with a tooltip saying why. |
| LD-A4 | Bulk actions on selected leads: assign owner, change stage, change status, add/remove tags, export, delete. | Must | ✅ | `handleBulkStageChange`, `handleBulkAssign`, `handleBulkTags`, `handleBulkDelete` in `app/[orgnization]/leads/page.tsx`, `components/leads/bulk-tags-dialog.tsx`, `ExportButton` | Stage, owner, tags, export and delete, on the ticked rows or on everything matching the filters. **Tags** was added 2026-12-02: a **Tags** button in the bulk bar opens a small dialog with two tag inputs — add these, remove these — and sends them as `add_tags` / `remove_tags`, so each lead keeps whatever other tags it had. "Change status" is the same control as "change stage": see the decision below. **Not type-checked, not linted, not opened in a browser.** |
| LD-A5 | Import leads from CSV/Excel with column mapping, duplicate handling (skip, update, create) and an error report. | Must | ✅ | `components/leads/lead-import-dialog.tsx`, `lib/leads/import.ts`, `lib/store/slices/leadImportSlice.ts`, the **Import leads** button in `app/[orgnization]/leads/page.tsx`, the codes in `lib/auth/errors.ts` | Built 2026-12-02. **Import leads** beside **New Lead** opens a six-step wizard: Upload (a CSV or .xlsx picker, with the file checked before it is sent) → Map columns (a table of every column in the file, its first example values, and a dropdown of lead fields with **Don't import**, pre-filled with the API's own guesses) → Duplicates (skip / update / create, each with the one-line explanation the API sends) → Review (the file, the row count, which columns are being imported and where they land) → Import (a progress bar polled every 2 seconds) → Results (the four counts and **Download error report**). **Not type-checked, not linted, not opened in a browser.** |
| LD-A6 | Quick call: phone icon opens the dialler (tel: link, or integrated telephony later); after a call the user logs an outcome. The icon is colour-coded: green = answered / connected, yellow = follow-up pending, red = not answered or missed follow-up, grey = never called. | Must | 🟡 | the Mobile column, `CALL_COLOR` in `app/[orgnization]/leads/page.tsx`, `CALL_DOT` in `components/leads/kanban-card.tsx`, the outcome picker in `components/leads/lead-detail-sheet.tsx` | The `tel:` link, the four colours and logging the outcome are all built: picking "call" in the detail sheet's activity box reveals an outcome dropdown, and that is what sets the lead's last call status. **Not built:** the red "missed follow-up" case — the colour follows the last call's outcome alone, and nothing works out that a follow-up date has passed, because nothing watches follow-up dates yet (see Blocked). Integrated telephony does not exist. |
| LD-A7 | Convert a lead into a Billing client (pre-fills client details). | Should | ✅ | the **Convert to client** button in `components/leads/lead-detail-sheet.tsx`, `handleConvertLeadToClient` and `canConvertToClient` in `app/[orgnization]/leads/page.tsx`, `reqToConvertLeadToClient` in `lib/store/slices/billingClientsSlice.ts`, the wording in `lib/clients/types.ts` | Built 2026-11-28 with the Clients screens; see [billing/clients](../../billing/clients/spec.md). The lead detail sheet has **Convert to client** beside Convert to Contact — a contact is a person in the CRM, a client is who an invoice is addressed to, and a lead can become both. It needs `leads.view` + `clients.manage`, which `/auth/me` drops while billing is off, so the button is simply absent then. It sends an empty body (the API pre-fills from the lead), disables itself with a spinner while the request runs so it cannot be pressed twice, then opens the new client. A lead already converted shows what it became and opens that client. **Not type-checked, not linted, not opened in a browser.** |

## Pending from the backend
Nothing for LD-A2 as of 2026-12-03: the backend built the whole of it (see its [actions spec](../../../../crm_backend/specs/leads/actions/spec.md) → Decisions and API). This panel uses all four routes — `GET /app/integrations/:provider/lead-forms`, `POST .../lead-forms/:formId/mapping`, `PUT .../watch`, `DELETE .../mapping` — and every code they return. Two things are waiting on neither side's code: **Meta's `leadgen_management` permission** (App Review) and **Google's lead form API access**. Until Raj has those, the forms list answers a not-configured state and no lead can arrive, so the screens are untried.

Nothing for LD-A1 and LD-A3: both are built in `crm_backend` (see its [actions spec](../../../../crm_backend/specs/leads/actions/spec.md) → API) and this panel uses every route and code they added.

Nothing for LD-A4 or LD-A5 either, as of 2026-12-02:
- **LD-A4's bulk tags** — `PATCH /leads/bulk` now takes `data.add_tags` and `data.remove_tags` (a delta, at most 50 each), on the ticked ids or on everything matching. The Tags dialog uses both.
- **LD-A5** — the four `/leads/import/*` routes exist: `POST /import/preview` (multipart, answers the columns, a sample, the field catalog, the strategies and the limits), `POST /import` (`job_id`, `column_mapping`, `duplicate_strategy`, optional `pipeline_id`), `GET /import/:jobId/status` and `GET /import/:jobId/report.csv`. The wizard uses all four and every error code they can return.
- **Still waiting on the backend:** nothing. One thing to know rather than wait for — **the backend has no "my recent imports" list route**, so a member who closes the wizard while a job is running cannot reopen it on that job; the import itself keeps running and finishes server-side, and the lead list shows the result. A list route would fix it.
- **LD-A7** — **nothing is missing, and the panel half is built.** `POST /leads/:id/convert-to-client` (`leads.view` + `clients.manage`, and both `crm_enabled` and `billing_enabled`) pre-fills the client from the lead, so the panel sends an empty body. The Convert to client button, its error wording and the jump to the new client all use it; see [billing/clients](../../billing/clients/spec.md) for the screens it lands on.

## Blocked on another feature
- **WhatsApp lead forms (part of LD-A2)** — a lead from WhatsApp comes out of a conversation, not a submitted form, so there is nothing to match questions to. It needs WhatsApp messaging to exist first and a design of its own.
- **Calendar / reminders (LD-V4, LD-D2)** — the "missed follow-up" red on the call icon needs something that knows a follow-up is overdue. Today the colour is the last call's outcome only.
- **Integrated telephony** — not scoped anywhere; the `tel:` link is the whole of LD-A6's dialler.

## Decisions (2026-12-03)
Asked by Raj. Change them only through `/sdd-change`.

### Lead forms live in the Ad Manager, not on the Leads screen (LD-A2)
The SRS words LD-A2 as a "Create Social Leads" action beside the other lead buttons, and that is not what was built. A form belongs to a connected ad account, it is set up once rather than per lead, and the commonest reason somebody is waiting for leads that never arrive is a form nobody switched on — all of which belongs next to Connections. So the work sits on a new **Lead forms** tab in the Ad Manager, with a pointer to it from the Connections tab, and the Leads screen only *reads* the result. A button on the Leads screen that pulled leads on demand would also be a lie: the leads arrive by themselves, whether or not anybody is looking.

### The mapping dialog refuses to save rather than warning (LD-A2)
Two rules are checked in the dialog before the Save button comes alive: at least one question must answer Email or Mobile, and no two questions may fill the same lead field. The API enforces the first one too, but a member finds out here instead of after a round trip, and the second is checked only here because it is a mistake rather than a refusal. The reason the first is hard rather than advisory: without an email or a mobile a collected lead cannot be matched against the people already in the CRM, and cannot be contacted, so the form would look as though it were working while collecting nothing usable.

### Nothing about where a lead goes is on the form (LD-A2)
The lead field dropdown offers names, contact details, the plain detail fields and this organization's own custom fields — and deliberately not owner, stage, pipeline or source. A stranger filling in a public form must not be able to choose who gets their enquiry or what state it starts in: those stay with the organization's own assignment rules.

### The campaign is a filtered link, not a page (LD-A2)
A lead that came from a form can be traced to a campaign, but this product has no page for a single campaign. The link goes to the Campaigns tab filtered to that platform and searching the campaign's name, which is as close as the product gets, and it is only offered to a member who may read the Ads module at all. Everyone else sees the campaign's name as plain text.

## Decisions (2026-12-02)
Asked by Raj. Change them only through `/sdd-change`.

### No separate "change status" control (LD-A4)
The backend resolved this first, and this panel follows it: "change stage" and "change status" are the same action. SRS 5.2 makes every stage map to a lifecycle outcome (open / won / lost) and 5.1's "Lifecycle status" is what those outcomes drive, so a lead's Active / Closed / Dead reading comes from its stage and is stored nowhere. **So no second control was built**, and the existing **Change stage** dropdown in the bulk bar is what satisfies both bullets of LD-A4. The full reasoning, and what would reopen it, is in the backend's [actions spec](../../../../crm_backend/specs/leads/actions/spec.md) → Decisions.

### Bulk tags (LD-A4)
- **A dialog, not a dropdown.** Stage and owner are one value for the whole batch, which a dropdown says perfectly. Tags are a *change* — some added, some taken away — so they need two inputs and a sentence saying what happens to a lead's other tags.
- **Two `TagInput`s, the same component the lead form uses**, so a tag is typed the same way everywhere.
- **Empty sides are left out of the request.** Sending `remove_tags: []` would be asking the API to change nothing.
- **Apply is disabled until something is typed**, and the inputs are emptied each time the dialog opens, so the previous change cannot be applied twice by accident.
- **It says what it will touch** — "3 selected lead(s)" or "all 1,240 matching lead(s)" — because a select-all change is the one most easily made by mistake.

### The import wizard (LD-A5)
- **Six steps in one dialog**, because each one asks a different question and a single long form would hide the mapping, which is the step that actually matters.
- **The field list and the duplicate choices come from the API's own answer**, never hardcoded here, so the dropdown can never offer a field the API would refuse and the three explanations cannot drift from what the API really does.
- **The API's guessed mapping is the starting point, never the decision.** Every guess is on screen in its own dropdown before anything runs.
- **Example values beside each column.** A column called "Field 7" is only mappable if the member can see what is in it.
- **Two refusals are caught before the request:** a field mapped from two columns (it names both), and a mapping with no name, email or mobile. Both are what the API refuses, said earlier and in plain words.
- **The file is checked before it is uploaded** — extension and size — so a plainly wrong file does not cost an upload. The API checks the real bytes and its answer always wins.
- **Polling, not a socket.** The status route is asked every 2 seconds while the job runs; the job writes its counts every 25 rows, so anything faster only adds requests. The interval is cleared the moment the job stops, the dialog closes or the screen unmounts.
- **The progress step can be closed.** The import is a background job: closing the dialog does not stop it. The dialog says so rather than trapping the member in front of a bar.
- **Reopening starts over.** There is no route listing a member's imports, so a reopened dialog cannot find a job that is still running; it starts clean rather than showing a stale one. The lead list shows the result either way.
- **The report is offered whatever the outcome**, not only on errors: it is the only place that says why a row was skipped, and a clean import's report is the receipt.
- **Imported leads land on the board being looked at.** The pipeline selector's current board is sent as `pipeline_id`, and the review step names it, because that is also the board a Stage column in the file is matched against.
- **The button is shown at the plan's lead limit**, unlike **New Lead**, which is disabled there. An import does not refuse the file at the limit: it imports what fits and reports the rest as skipped, which is more useful than a disabled button.
- **FILE_REQUIRED and FILE_TOO_LARGE are worded locally** (`lib/leads/import.ts`), because in the shared map they already speak about an image — the logo upload got those codes first.

## Decisions (2026-11-27)
Asked by Raj. Change them only through `/sdd-change`.

### The duplicate warning (LD-A1)
- **The form asks by submitting.** The check is not run while someone types: a warning that appears mid-typing on a half-entered number is noise, and the API runs the check again on create anyway. So the 409 is what opens the warning. The dedicated check route exists and is unused by this panel for that reason.
- **The form stays open behind the warning.** It used to close on submit; now the caller closes it only once the API has taken the lead, so going back from the warning leaves everything as it was typed.
- **"Add it anyway" resends the same body** with `confirm_duplicate: true` through the same function as the first attempt, so there is no second code path that could drift.
- **"Open it" leaves the form.** When the match is on the loaded page the sheet opens straight away; otherwise the filters are cleared and `?lead=<id>` is set, which the screen's existing deep-link handler picks up.
- **A hidden match is described as a count and nothing else.** The API deliberately sends no name, owner or id for a match outside the member's record scope, so the dialog says a matching lead exists and that their role does not let them open it — and "add it anyway" is then the only way forward, which is correct.

### Restore (LD-A3)
- **A tab, not a page.** The Deleted leads list is a fourth tab beside List, Kanban and Analytics, because it is the same records read the other way round and the board selector above it still applies.
- **Shown only with `leads.delete`,** which is the permission the API gates both the list and the restore on. Undoing a delete is the same decision as making one.
- **It reads its own list.** The tab fetches `include_deleted=true&status=deleted` itself with its own paging rather than going through the shared list contract: it has no column chooser, no saved views and no bulk actions, so a second list key would buy nothing.
- **Both the deadline and the days left are shown.** A date alone makes the member count; "4 days left" alone hides which date.
- **Past the deadline the button is disabled, with the reason in a tooltip,** rather than hidden or left clickable. A missing button looks like a bug; a clickable one would be refused.
- **A refused restore reloads the list.** The window can close while the tab is open, so the row is re-read rather than left promising a button that no longer works.
- **No bulk restore.** Nothing in the SRS asks for one, and the API has no bulk route for it.

### Delete wording
- Every delete confirmation and toast now names the 30 days and says where to undo it. The old copy said the delete could not be undone, which was already untrue (it was a soft delete) and is now plainly wrong.

## Screens and routes
| Where | What |
|---|---|
| `/{org}/leads` toolbar | Unchanged, plus the Lead settings button (see [lead-fields](../lead-fields/spec.md)). |
| `/{org}/leads?view=deleted` | The Deleted leads tab: name, company, email, mobile, restore-until, days left, Restore. |
| Add Lead dialog | On a 409 `DUPLICATE_LEAD`, the duplicate warning opens over it. |
| Row and bulk delete confirmations | Reworded for the 30-day window. |
| Detail sheet, activity box | An outcome dropdown when the activity is a call. |
| `/{org}/leads` header | **Import leads** beside **New Lead** and the Export menu, for members with `leads.create`. Shown at the plan limit too. |
| Import leads dialog | The six-step wizard: Upload → Map columns → Duplicates → Review → Import (progress) → Results, with **Download error report**. |
| Bulk action bar | A **Tags** button between Assign to and Delete, opening the add/remove tags dialog. |
| `/{org}/ads-manager/lead-forms` | The **Lead forms** tab: each connected platform's forms, how many questions are matched, whether each is being collected, when its last lead arrived, and what went wrong if anything did. Needs `ads.view`; managing a form needs `ads.manage` + `organization.settings.manage` as well, and without them the page says so and points at the campaigns. |
| Match questions dialog | The form's questions on the left, a grouped lead-field dropdown on the right (How to reach them / Name / Other details / Your own lead fields), with **Don't use this answer** as the default. |
| `/{org}/ads-manager` (Connections) | A line under Platforms pointing at the Lead forms tab, because connecting a platform does not by itself bring a lead in. |
| `/{org}/leads`, Source column | A **Meta form** / **Google form** badge on a lead that arrived through a platform's own form. |
| Detail sheet, details block | "Came from: Meta lead form · Campaign: …", the campaign linking to the Campaigns tab for anyone with `ads.view`. |

## Error codes shown in plain words
Added to `API_ERROR_MESSAGES` in `lib/auth/errors.ts`, so no raw server message reaches a screen: `DUPLICATE_LEAD`, `RESTORE_PERIOD_OVER`, `SOURCE_IN_USE`, `CHANNEL_IN_USE`, `NAME_TAKEN`, `FIELD_KEY_TAKEN`, `UNKNOWN_CUSTOM_FIELD`, and from 2026-12-02 `UNSUPPORTED_IMPORT_FILE`, `IMPORT_FILE_UNREADABLE`, `IMPORT_FILE_EMPTY`, `IMPORT_TOO_MANY_ROWS`, `IMPORT_TOO_MANY_COLUMNS`, `IMPORT_MAPPING_INCOMPLETE`, `IMPORT_ALREADY_STARTED`, `IMPORT_FILE_GONE`, `IMPORT_NOT_FOUND`, and from 2026-12-03 `CONTACT_FIELD_REQUIRED`, `UNKNOWN_PAGE`, `PAGE_ACCESS_MISSING`, `PAGE_SUBSCRIBE_FAILED`. `FILE_REQUIRED` and `FILE_TOO_LARGE` are answered by `importErrorMessage` in `lib/leads/import.ts` instead: in the shared map they speak about an image, because the logo upload got those codes first. A row refused inside the import is never a code at all — it is a sentence on that row of the report. `SOURCE_IN_USE` and `CHANNEL_IN_USE` are also caught in the settings dialog, which keeps the sentence on screen next to the list instead of in a toast that disappears.

## State
`lib/store/slices/leadsSlice.ts` gained `reqToRestoreLead` and `reqToCheckLeadDuplicates`. The duplicate check stores nothing: its answer belongs to the one form that asked.

`lib/store/slices/leadImportSlice.ts` (new, registered as `leadImport`) holds the uploaded file's preview and the running job, with `reqToPreviewLeadImport`, `reqToStartLeadImport`, `reqToGetLeadImportStatus` and a `leadImportReset` action. Which step the wizard is on, the mapping being edited and the chosen strategy stay in the dialog: they are screen state, not shared state. The API calls themselves live in `lib/leads/import.ts`, which also maps the API's snake_case into the panel's own shapes.

## Testing
**No tests were written or run for the 2026-12-03 lead-form work, by instruction**, and `tsc` and `npm run lint` were skipped as a verification step, also by instruction. Nothing has been opened in a browser.

Never exercised, from the 2026-12-03 work: every one of the not-configured, not-connected and expired states; the forms list against a real Meta or Google account (impossible until the permissions are granted); the mapping dialog's two refusals; saving a mapping; the watch switch in both directions; removing a mapping; a form that has disappeared at the platform; and the origin badge and campaign link, since no lead can yet arrive from a form.

**No tests were written or run for the 2026-12-02 work either, by instruction**, and `npm run lint` and `tsc` were not run, also by instruction. **Nothing in the import wizard or the Tags dialog has been opened in a browser**, so every part of it is unproven.

Never exercised, from the 2026-12-02 work: the whole wizard end to end against a real file, the mapping table with many columns, the two mapping refusals, the progress polling (including a job that finishes between two polls), the failed-job path, the report download, and the Tags dialog against both a ticked selection and a select-all one.

From the earlier work, never exercised: the duplicate warning's three ways out (open, add anyway, go back), the deep link when the match is not on the loaded page, the Deleted tab's paging, a restore refused because the window closed, and a restore refused because the plan is full.

## Out-of-SRS behaviour
- The Lead forms tab itself: the SRS asks for a "Create Social Leads" action, not a tab (see Decisions).
- The "no two questions may fill the same field" check in the mapping dialog.
- Keeping owner, stage, pipeline and source out of the mapping dropdown.
- The badge on the Leads screen and the "Came from" line, neither of which the SRS asks for.
- The pointer from Connections to Lead forms.
- The wizard's own guard rails: catching a field mapped twice, and a mapping with no name, email or mobile, before the request goes out.
- Example values from the file beside each column in the mapping table.
- Sending the board being looked at as the import's pipeline.
- Offering the report after a clean import, not only after errors.
- Convert to Contact (`handleConvertLead`) and the Contacts screens are not in the SRS.
- Days left beside each restore deadline.
- The disabled Restore button with its explanation, rather than no button.
- Clearing the filters when opening a duplicate match that is not on the loaded page.

## Change Request History
- 2026-12-03: LD-A2 part-built in the panel. The **Lead forms** tab in the Ad Manager, the match-questions dialog with the email-or-mobile rule, the per-form collecting switch, the `adLeadForms` slice, `lib/ads/lead-forms.ts`, the origin badge and "Came from" line on the Leads screens, the pointer from Connections, and four new error codes in plain words. WhatsApp left out of scope. No tests, lint or type-check run, and nothing opened in a browser, by Raj's instruction. Asked by Raj.
- 2026-12-02: LD-A4 completed and LD-A5 built in the panel. The Tags dialog in the bulk bar (`add_tags` / `remove_tags`); the **Import leads** button and the six-step import wizard, with `lib/leads/import.ts`, the new `leadImport` slice and nine new error codes in plain words. No separate "change status" control, following the backend's decision. No tests, lint or type-check run, and nothing opened in a browser, by Raj's instruction. Asked by Raj.
- 2026-11-28: LD-A7 built in the panel. Convert to client on the lead detail sheet, with the busy state, the plain-words error handling and the jump to the new client. The Clients screens it lands on are in [billing/clients](../../billing/clients/spec.md). No tests, lint or type-check run, by Raj's instruction. Asked by Raj.
- 2026-11-27: LD-A1 and LD-A3 built in the panel. The duplicate warning with Open it / Add it anyway and the hidden-match case; the Deleted leads tab with restore deadlines and a Restore button; delete confirmations reworded for the 30-day window; LD-A6's call outcome and coloured call indicator. No tests, lint or type-check run, by Raj's instruction. Asked by Raj.
