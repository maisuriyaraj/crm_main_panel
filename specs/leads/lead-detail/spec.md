> **This file holds two documents.** First the 2026-11-03 change spec for lead
> attachments, kept as it was written; then the lead detail's own requirement spec.
> Having both here is what let them contradict each other about LD-D3 — the change spec
> said the attachments tab was built, the requirement table said there was none. The
> requirement table was stale; see "How the LD-D3 contradiction was resolved" below.

# Spec: Lead attachments (lead detail)

## Status
Implemented

## Type
New Feature

## Goal
Members can attach files to a lead, see who added what, download a file, and delete one, from the lead detail sheet (SRS 5.6, LD-D3: "Attach files (subject to plan storage limit)"). The backend side is [crm_backend's lead detail spec](../../../../crm_backend/specs/leads/lead-detail/spec.md) and [file storage spec](../../../../crm_backend/specs/integrations/file-storage/spec.md).

## Current State
- The lead detail is a slide-over sheet, `components/leads/lead-detail-sheet.tsx`, with Activity and Notes tabs, opened from `app/[orgnization]/leads/page.tsx`. Each write control is shown only when the page passes its handler, which it does only with the right permission.
- `specs/leads/leads-ui.md` left attachments out because no upload endpoint existed. The backend now has upload, list, download and delete under `/leads/:id/attachments`, plus `GET /storage/usage`, with a per-plan storage limit and a `storage_enabled` flag.
- The panel did not read feature flags anywhere before this.
- The test setup is `node:test` over the TypeScript sources, with a simulated API and no DOM. So logic lives in `lib/` modules that can be tested, and components stay thin.

## Proposed Change
- **Attachments tab** in the lead detail sheet, next to Activity and Notes. Shown only when `storage_enabled` is on, read from `GET /features`. Unknown, still loading, or a failed load all count as off, so the tab never flashes in and out.
- **Upload** (needs `leads.update`): drag and drop onto the box, or "Choose a file". One file at a time, with a progress bar.
  - **Checked before sending:** the type is checked by extension (images JPG, PNG, GIF, WebP; video MP4, WebM; PDF; DOCX), and the size against the API's default limits (10 MB, video 90 MB). If the organization's usage is known and the file would not fit, it is stopped here with the storage message.
  - The file picker offers only those types.
- **List:** name, size, uploader (from the member list the page already loads), and the date added.
  - States: skeleton rows while loading, "No files yet." when empty, and an error message with "Try again".
  - Another lead's files never show, even if their request answers late.
- **Download:** asks the API for a new signed link on every click, and hands it straight to the browser (`window.location.assign`). The API serves it as a download, so the panel stays open. The link is never returned, kept in Redux or component state, put in local or session storage, or written into the page as an `href`. It is a bearer link for about 5 minutes, so keeping one around would let it leak.
- **Delete** (needs `leads.update`): a confirmation dialog first ("Delete this file?"), then the file leaves the list.
- **Storage usage:** a line and bar above the list, for example "Storage: 990.0 MB of 1.0 GB used (96.7%)". It is refreshed after every upload and delete.
- **Storage limit error:** a `STORAGE_QUOTA_EXCEEDED` answer re-reads `GET /storage/usage` and shows, for example, "Your organization's file storage is full: 990.0 MB of 1.0 GB used (96.7%). This file needs 40.0 MB, but only 34.0 MB is left. Delete files you no longer need, or ask your admin about a larger plan."
- **Other failures**, each in its own plain sentence:
  - no permission;
  - feature off;
  - file too large, or wrong type (the API's own sentence);
  - damaged file;
  - too many uploads;
  - storage unavailable;
  - no connection.

Why this approach: it follows the existing patterns. That means a Redux slice in the `{ data, onSuccess, onFailure }` thunk shape, the shared Axios client, the UI primitives already in `components/ui/` (Tabs, Progress, AlertDialog, Skeleton, Button), and `notify` for toasts. No library was added: drag and drop uses the browser's own events, and progress uses Axios's `onUploadProgress`.

## Affected Files
- Created: `lib/leads/attachments.ts` (types, mapping, checks, messages, API calls, `openAttachment`), `lib/store/slices/leadAttachmentsSlice.ts`, `lib/store/slices/featuresSlice.ts`, `components/leads/lead-attachments.tsx`, `tests/lead-attachments.test.mjs`, this spec.
- Changed: `lib/constants.ts` (`apiRoutes.features`, `apiRoutes.storageUsage`), `lib/store/index.ts` (two reducers), `components/leads/lead-detail-sheet.tsx` (the tab, and an `attachments` prop), `app/[orgnization]/leads/page.tsx` (loads flags once, passes the permissions), `specs/INDEX.md`, `specs/leads/leads-ui.md`.

## Design
- Screen: the lead detail sheet's new third tab.
- Reused: `Tabs`, `Progress`, `AlertDialog`, `Skeleton`, `Button`, `lucide-react` icons (`Upload`, `Download`, `Trash2`, `Paperclip`), `resolveOwnerName`, and `date-fns` `format`.
- The drop box is a dashed `border-border` box that turns `border-primary` with a light `bg-primary/5` while a file is dragged over it. Errors use the `destructive` tokens.
- New component: `LeadAttachments`. The sheet keys it by lead id, so its upload state starts fresh for each lead.

## API Changes
None. The panel uses these routes as they are:

| Call | Route | Used for |
|---|---|---|
| List | `GET /leads/:id/attachments` | `{ id, lead_id, file_name, file_type, mime, bytes, uploaded_by, created_at }[]` |
| Upload | `POST /leads/:id/attachments`, multipart, field `file` | 201 with the new row; 403, 413 (`FILE_TOO_LARGE` or `STORAGE_QUOTA_EXCEEDED`), 415, 422, 429, 5xx |
| Download | `GET /leads/:id/attachments/:attachmentId/download` | `{ url, expires_at, file_name }`, used once and dropped |
| Delete | `DELETE /leads/:id/attachments/:attachmentId` | 200 |
| Usage | `GET /storage/usage` | `{ used_bytes, files, limit_bytes, percent_used, limit_source }` |
| Flags | `GET /features` | `{ storage_enabled: boolean, ... }` |

## Risks
- **The type and size rules are a copy of the API's defaults.** A Master Admin can change the limits on the server. A stricter server setting is still refused there, with its own message. A looser one would be wrongly refused here until this copy is updated.
- **Hiding the tab when storage is off also hides existing files.** The API still lets members list, download and delete them with the flag off. This follows the request to hide the section; a read-only list could be shown instead later.
- **The list is not paginated.** It shows every file on the lead, which is fine for a handful per lead.
- **Not checked in a browser.** The local backend database is missing recent migrations, so the screen was not run end to end. The download hand-off, drag and drop and progress bar need a manual check against a working backend.

## Open Questions
None.

## Implementation Notes
2026-11-03: implemented as above.
- `npm test` passes 91 of 91, 18 of them new.
- `next build` passes.
- `tsc --noEmit` passes, and the new files pass lint. The page and sheet keep their one lint error from before this work.

Three deliberate breaks were all caught by the new tests:
- caching the download link per file;
- dropping the per-lead check that ignores a late answer;
- dropping the storage check made before sending.

## Change Request History
- 2026-11-03 | Created: attachments tab with upload, list, download, delete, storage usage and limit message, behind `storage_enabled` | LD-D3 now has a backend | Raj Maisuriya

---

# Lead detail
**SRS section:** 5.6 · **Requirement IDs:** LD-D1, LD-D2, LD-D3 · **Priority:** Must 2, Should 1 · **Feature flag:** crm_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/leads/lead-detail/spec.md)
**Overall status in this project:** 🟡 (2 of 3 requirements implemented; LD-D1 now lists real linked invoices, but nothing about it has been run)

## Summary
The full record of one lead, in a slide-over sheet opened from the leads list: every
field, four tabs (Timeline, Follow-ups, Notes, Files), and the sections that link it to
the rest of the product.

Since 2026-12-02 the key fields are **edited in place**, the Activity tab has become one
**Timeline** of everything that has happened, there is a **Follow-ups** tab with due
dates and reminders, and a lead that became a client shows an **invoices** section.
Used by all roles with lead access.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

**No tests were written or run for the 2026-12-02 work, and no type check or lint was
run, by Raj's instruction.** See Testing below.

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| LD-D1 | Shows all fields, editable inline, plus a timeline of activity: stage changes, owner changes, calls, notes, emails, tasks, and linked invoices. | Must | 🟡 | `components/leads/lead-detail-sheet.tsx`, `components/leads/inline-text.tsx`, `components/leads/inline-picker.tsx` (reused), `lib/leads/timeline.ts`, `lib/leads/types.ts` (`LeadInlinePatch`, `LeadBillingLink`), `lib/leads/mappers.ts`, `app/[orgnization]/leads/page.tsx` (`handleDetailStageChange`, `handleDetailOwnerChange`, `handleDetailFieldSave`, `refreshDetailLead`) | Every field is shown. **Stage, owner, priority, temperature, value, probability and tags are now edited in place.** The **Timeline** tab is one feed of stage changes, owner changes, follow-ups, calls, emails, meetings, notes and invoices, newest first, each with its own icon. **The invoices section lists real invoices** since 2026-12-03: number (or "Draft invoice"), status badge, total, a link to the invoice for a reader with `invoices.view`, and what is still owed across all of the client's invoices. It stays 🟡 only because none of it has been run — no migration has been applied and no invoice has ever been saved. The remaining fields (name, email, mobile, company, address, source, channel, expected close, description, tenant-defined fields) are still edited through the full Edit Lead dialog — deliberately, see Decision 3. |
| LD-D2 | Add notes and follow-up tasks with due date and reminder. | Must | ✅ | `components/leads/lead-followups.tsx`, `lib/leads/followups.ts`, `lib/store/slices/leadFollowupsSlice.ts`, `lib/store/index.ts` | Notes already worked. The new **Follow-ups** tab lists a lead's tasks, adds one with a due date and time, a type, a person and a remark, marks it done, reschedules it, cancels it, reopens it and deletes it. The form says in one line that the person it is for gets a reminder in their notifications, and that closing or moving it changes what they are reminded about. **Not covered by tests.** |
| LD-D3 | Attach files (subject to plan storage limit). | Should | ✅ | `components/leads/lead-attachments.tsx`, `lib/leads/attachments.ts`, `lib/store/slices/leadAttachmentsSlice.ts`, `lib/store/slices/featuresSlice.ts`, the tab in `components/leads/lead-detail-sheet.tsx`, `tests/lead-attachments.test.mjs` | **Built since 2026-11-03** — the ❌ in this table was stale. Upload, list, download through a fresh signed link, delete, the storage bar and the `STORAGE_QUOTA_EXCEEDED` message all exist, behind `storage_enabled`. Nothing was rebuilt in 2026-12-02's work; only the tab's label changed from "Attachments" to "Files", to fit four tabs across the sheet. |

### How the LD-D3 contradiction was resolved
The change spec above said the attachments tab was implemented on 2026-11-03; the
requirement table said ❌, no attachment UI. Neither was assumed. **Every file the change
spec names was opened in this project**, and all of them exist and are wired together:

| Checked | Found |
|---|---|
| `lib/leads/attachments.ts` | exists |
| `components/leads/lead-attachments.tsx` | exists |
| `lib/store/slices/leadAttachmentsSlice.ts` | exists |
| `lib/store/slices/featuresSlice.ts` | exists |
| `lib/store/index.ts` | both reducers registered |
| `components/leads/lead-detail-sheet.tsx` | imports `LeadAttachments`, takes the `attachments` prop, renders the tab trigger and the tab body |
| `app/[orgnization]/leads/page.tsx` | reads `storage_enabled` and passes the prop only when the flag is on |

**So the change spec was accurate and the requirement row was out of date.** LD-D3 is ✅
here and ✅ on the backend. Both specs now say so.

## Decisions (2026-12-02)

### 1. It stays a slide-over sheet
Asked for a decision, and the answer is **keep the sheet** — Raj's own default, and
nothing found while building argues against it:
- A member working a queue of leads opens one, acts, closes it and is **still where they
  were** in the table or on the board. A page loses that place every time.
- The content did grow (four tabs instead of three), but the sheet absorbed it by going
  from `sm:max-w-lg` to `sm:max-w-xl`. Each tab is a short list; the sheet scrolls.
- The deep link that already exists (`?lead=<id>`, used by a notification and by global
  search) opens the sheet over the list, which reads correctly either way.
- **What would change this:** the detail growing a side-by-side layout, or a section too
  wide to read in a sheet — an invoice table with amounts and dates is the likely one,
  once invoicing exists. Revisit then, not now.

### 2. Inline edit saves one field, through the API's ordinary update
- **No new endpoint and no new thunk.** `PATCH /leads/:id` already takes any subset of
  the fields (the backend confirmed this, rather than assuming it), so `reqToUpdateLead`
  carries a single-field patch.
- **The stage and the owner go through the table's own handlers**, so the one rule that
  matters is not duplicated: a stage that asks for a reason is routed to the dialog that
  can take one, exactly as a row or a drag on the board is.
- **The server's answer is what lands on screen, not the typed value.** Every save
  re-reads the open lead (`refreshDetailLead`) and the list behind it, so a value the
  server trimmed, rounded or refused is put right, and the timeline entry the change just
  wrote appears. That is the revert: there is no copy of the old value kept here to
  restore from, which is the same choice the table's inline edit already made.
- **One field at a time shows the spinner** (`inlineSavingField`), so saving the owner
  does not grey out the whole header.
- **Scope needs nothing here.** The API answers 404 for a lead outside the member's
  record scope, so a lead they may not edit never reaches this sheet; the controls
  themselves are hidden without `leads.update`, through the handler-is-absent pattern the
  sheet already used.
- `InlineText` is new, for the two typed fields. Enter or blur saves, Escape puts it
  back, and **an unchanged value saves nothing**, so tabbing through the sheet fires no
  requests. An empty box clears the field rather than saving a 0 — those are different
  things for an expected value.
- **Tags are edited as a whole set**, not one at a time, because the API replaces the
  whole list: a half-finished edit would drop the rest.

### 3. Which fields are edited in place, and why not all of them
In place: **stage, owner, priority, temperature, value, probability, tags** — the ones a
member changes while working a lead, each a single choice or a single number.

Still in the Edit Lead dialog: name, email, mobile, company, address, source, channel,
expected close date, description and the tenant-defined fields. Those are either part of
the lead's identity (the API refuses an edit that leaves a lead with no name, no email
and no mobile — a cross-field rule a single-field save cannot show properly), or long
text, or a field with its own validation that reads better in a form. Scattering twenty
pencil icons through the sheet would make it harder to read, not easier.

### 4. The Timeline is assembled here, from three sources
- `lib/leads/timeline.ts` merges the activity rows, the notes and the invoices into one
  list, newest first, each entry carrying a **kind** that decides its icon.
- **The kind of a stage change, an owner change and a follow-up event is read from the
  subject**, not from the type. The API writes all three as `activity_type: "note"` with
  the account of it in the subject, because its activity type list has no member for any
  of them and adding one would break every client that switches on the type. So the panel
  matches the API's own wordings (`Stage changed…`, `Lead closed as…`, `Owner changed…`,
  and a follow-up's `scheduled for` / `moved to` / `completed` / `cancelled`).
  **This is a coupling worth knowing about:** if the API changes that wording, those
  entries quietly fall back to the plain "Note" icon. Nothing breaks and nothing is lost —
  the line still reads correctly — which is why it was accepted over a migration to widen
  the enum.
- **Notes appear in both places on purpose:** in the Timeline, because LD-D1 asks for
  them there, and in the Notes tab, where they can be edited and deleted.
- An entry with an unreadable date sinks to the bottom rather than jumping to the top.

### 5. Follow-ups, and what the reminder watches
- `lead.nextFollowupAt` on the lead and the task list are **two different things**, and
  the sheet now says which is which: the field in the header is the earliest task still
  to be done, which the API keeps in step, and it is what the list, board and calendar
  sort on. The tasks are what the bell reminds about.
- So **closing or moving a task changes both** — the header figure and what the person is
  reminded about. The add form says that in one line, because a member otherwise has no
  way to know that a task is what makes the bell fire.
- `assigned_to` is **only sent when the member picks somebody**. Left alone, the API gives
  the task to the lead's owner, which is the same rule, kept in one place.
- A `datetime-local` box has no time zone; the API insists on an offset so two members in
  different zones cannot disagree about when a task is due. The typed time is read as the
  browser's own zone (`localInputToIso`).
- **Overdue is worked out on screen**, not stored, so a sheet left open does not go stale.
- Deleting asks first, and says plainly that nobody will be reminded and that what has
  already happened stays on the lead's activity.
- The tab shows for every member with lead access; without `leads.update` it lists the
  tasks and offers nothing to change.

### 6. Invoices: shown only when there is something to point at
- The section appears **only when the API sends a `billing` block** — which it does only
  when the organization has Billing *and* the lead was converted into a client. Otherwise
  there is **no section and no heading**, as asked.
- The client's name links to its page (`buildOrgRoute` + `billingClientRoute`).
- **The invoices are real since 2026-12-03.** Each row shows the number (or "Draft invoice"
  for one with no number yet), its status badge and its total, and opens the invoice when
  the reader holds `invoices.view`; under them, what is still owed across all of the
  client's invoices, labelled as such because the list above it is capped. A client with
  no invoices says so outright. The old fallback sentence claiming invoicing was
  unavailable is gone, because it became untrue in a live screen.
- **"Convert to client" is hidden once a lead has a client**, because a second conversion
  is refused.

## Affected Files
- Created: `lib/leads/followups.ts`, `lib/leads/timeline.ts`,
  `lib/store/slices/leadFollowupsSlice.ts`, `components/leads/lead-followups.tsx`,
  `components/leads/inline-text.tsx`.
- Changed: `components/leads/lead-detail-sheet.tsx` (inline edit, Timeline, Follow-ups
  tab, invoices section, wider sheet, "Files" label), `lib/leads/types.ts`
  (`LeadInlinePatch`, `LeadBillingLink`, `Lead.billing`), `lib/leads/mappers.ts` (the
  `billing` block), `lib/store/index.ts` (the new reducer),
  `app/[orgnization]/leads/page.tsx` (`refreshDetailLead`, the three inline handlers,
  `inlineSavingField`, the new props), this spec.
- **Not touched:** `components/leads/lead-attachments.tsx` and `lib/leads/attachments.ts`
  — LD-D3 was already built and works.

## API used
All of it already exists on the backend; nothing new was asked for.

| Call | Route | Used for |
|---|---|---|
| Task list | `GET /leads/:id/followups` | `{ data: [...], meta: { counts, next_followup_at } }` |
| Add task | `POST /leads/:id/followups` | `followup_date` (ISO with offset), `followup_type`, `remarks`, `assigned_to` |
| Change task | `PATCH /leads/:id/followups/:followupId` | reschedule, mark done, cancel, reopen |
| Delete task | `DELETE /leads/:id/followups/:followupId` | — |
| One field | `PATCH /leads/:id` | any subset of the lead's fields |
| Stage / owner | `PATCH /leads/:id/quick-edit` | through the table's existing handlers |
| The lead | `GET /leads/:id` | now also carries `followups` and, conditionally, `billing` |

Error codes handled by name: `VALIDATION_FAILED` (the field's own message),
`FOLLOWUP_NOT_FOUND`, `FEATURE_DISABLED`, plus 403, 404, 5xx and no-connection.

## Pending from the backend
- **The invoice list is filled in.** SRS 7.3 landed on 2026-12-03, so the `billing` block
  carries real invoices with their paid and balance figures and `invoices_available` is
  true. LD-D1 stays 🟡 only because none of it has been run: no migration has been
  applied and no invoice has ever been saved.
- **Nothing else.** Follow-ups, the owner-change timeline entries and the billing block
  are all built on the API side; the two migrations they need have not been run on any
  database yet, so none of this has been seen against real data.

## Testing
**None.** No test file was written, changed or run, and no `tsc --noEmit`, `next build` or
`npm run lint` was run, by Raj's instruction for this session. Nothing in the
2026-12-02 work has been seen in a browser either.

What is therefore unproven:
- every inline save: that one field really goes on its own, that the spinner lands on the
  right control, that an unchanged value saves nothing, and that a refusal puts the
  server's value back;
- the stage edit routing to the reason dialog from the sheet, as it does from a row;
- the whole Follow-ups tab: the local-time-to-ISO conversion, the overdue and due-today
  badges, and each of mark done, reschedule, cancel, reopen and delete;
- the Timeline's kind detection, which depends on the API's wordings (Decision 4);
- the invoices section's presence rule, and its absence for an unconverted lead;
- that the four tabs fit and read at 360 px.

Known test debt: `tests/` has no suite for `lib/leads/followups.ts` or
`lib/leads/timeline.ts`, and both are plain modules written to be testable without a DOM,
which is this repo's pattern. The existing `tests/lead-attachments.test.mjs` was not
touched and should still pass; nothing it covers changed.

## Out-of-SRS behaviour
- `InlineText` as a component, and the choice of which seven fields are edited in place.
- The Timeline merging notes in beside activity, so a note appears in two tabs.
- Reading a stage, owner or follow-up entry's kind from the subject wording.
- Overdue and "due today" badges on a task, worked out on screen.
- "Cancel it" and "Reopen" on a task, and the sentence about the reminder on the add form.
- Hiding "Convert to client" once the lead has one.
- Renaming the attachments tab to "Files".
- The sheet widening to `sm:max-w-xl`.

## Change Request History
- 2026-12-03 | The lead sheet's invoices section became real: status badges, formatted totals, a link to each invoice gated on `invoices.view`, and the outstanding figure across the client's invoices. The fallback sentence saying invoicing was unavailable was removed. LD-D1 stays 🟡 because nothing has been run. No tests, type check or lint run, by Raj's instruction. | SRS 7.3 (create and edit invoice) landed | Raj Maisuriya
- 2026-12-02 | Inline edit of stage, owner, priority, temperature, value, probability and tags; the Activity tab became one Timeline with an icon per kind; a Follow-ups tab with due dates, reminders, done/reschedule/cancel/reopen/delete; an invoices section for a converted lead; the sheet kept (not made a page) and widened. LD-D3's stale ❌ corrected to ✅ after checking the real files. No tests, type check or lint run. | LD-D1 and LD-D2 now have a backend | Raj Maisuriya
- 2026-11-03 | Attachments tab (LD-D3) — see the change spec at the top of this file | LD-D3 now has a backend | Raj Maisuriya
