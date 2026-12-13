# Spec Index

This file is maintained automatically by Claude.
Every time a new spec is created or a spec status changes,
this file is updated. Do not edit manually.

Every spec under specs/** (excluding WORKFLOW.md, TEMPLATE.md,
and this file) must have exactly one row here. Descriptions must
stay to one line; do not append change history into this file.

## Format
Group | File Path | Description | Status

## Specs

auth | specs/auth/auth-flow.md | Shared login, silent token refresh, forced password reset, role-gated app shell, and Org Admin team management. | Implemented
navigation | specs/navigation/sidebar-nav.md | User Panel sidebar nav component covering the full planned module set (Dashboard, Leads, Contacts, Companies, Deals, Tasks, Ads Manager submenu, Growth, admin-only Team) and its layout wiring. | Implemented
leads | specs/leads/leads-ui.md | Leads module screens (List, Kanban, Analytics), forms, activity/notes, and tags — originally built on local demo data, now wired to the real API by lead-api-implementation.md. | Implemented
leads | specs/leads/lead-api-implementation.md | Wires the Leads UI to the real backend API — Redux slice, api routes, snake_case/camelCase mapping — replacing the local demo data. | Implemented
leads | specs/leads/analytics/spec.md | SRS 5.8 Leads analytics: the Analytics tab reading GET /leads/analytics — six widgets, date-range control, skeletons and Retry; 1 of 1 implemented | Implemented
leads | specs/leads/lead-detail/spec.md | Attachments tab on the lead detail sheet: upload with checks and progress, list, fresh-link download, delete, storage usage and limit message, behind storage_enabled. | Implemented
tenant-shell | specs/tenant-shell/impersonation/spec.md | SRS 3.8 Tenant impersonation, this project's half: the /impersonate exchange screen and the "OrbitOps support is signed in" banner. | Implemented
billing | specs/billing/settings-permissions/spec.md | SRS 7.10 Invoice settings screen: company billing details and numbering, tax rates, invoice emails, payment gateway keys, accounting sync | Draft
billing | specs/billing/create-edit-invoice/spec.md | SRS 7.3 Create and edit invoice: list with filters and totals, the form with client and item pickers and live GST, detail with PDF, payments, attachments and version history, approval queue; 5 of 8 requirements done, nothing run | Implemented
billing | specs/billing/advanced-invoicing/spec.md | SRS 7.6 Advanced invoicing: quotes/estimates (BI-X5) built end to end — list, form, send, accept/reject and convert-to-invoice with the non-blocking total-change warning; the BI-X2/X3/X4 rows in it are stale. | Implemented
billing | specs/billing/clients/spec.md | SRS 7.7 Clients: list, form and client page for whom the organization invoices, Convert to client on a lead (LD-A7), and the credit-limit warning now used by the invoice form; invoices and balance real, a client's payments wait on SRS 7.5 | Implemented
billing | specs/billing/products-services/spec.md | SRS 7.8 Products and services: the price list an invoice line is filled in from — list with search, status and unit filters, the form with the tax-rate picker, active/inactive toggle, item-code clash dialog; BI-PR2 built both halves, snapshot never run | Implemented
billing | specs/billing/reports/spec.md | SRS 7.9 Billing reports: the reports screen under billing settings — shared date filter with financial-year presets, a tab per report with summary cards, recharts charts and tables, per-currency pickers, and CSV/Excel/PDF download on each; BI-R1 and BI-R2 done, BI-R3 (profit & loss) closed — no expense data exists; nothing run | Implemented
leads | specs/leads/actions/spec.md | SRS 5.5 Lead actions: add with duplicate warning, edit, 30-day restore, bulk actions with tags, the CSV/Excel import wizard, quick call, Convert to client, and the Ad Manager lead-form screens that bring Meta and Google form leads in; 5 of 7 done, LD-A2 part-built, nothing run | Implemented
ad-manager | specs/ad-manager/ad-sets/spec.md | SRS 6.6 Ad Sets tab: the list with status badges, the targeting form with a live interest search and debounced audience estimate, daily/lifetime budget and schedule, Save as draft against Publish with a full confirmation; plus the auto-optimisation panel with its limits, Run now and shift log; AD-S3 done, AD-S1, AD-S2 and AD-S4 have named gaps | Implemented
ad-manager | specs/ad-manager/budget/spec.md | SRS 6.11 Budget management: the spend-vs-budget bar in the campaigns table, colour-coded and worded, from the API budget_progress; AD-B1 done, AD-B2 shows what the alerts have already announced | Implemented
ad-manager | specs/ad-manager/creatives/spec.md | SRS 6.7 Creatives tab: library grid with previews and format badges, upload dialog with platform-spec pre-check, carousel card ordering, ad-copy editing with the one-destination toggle, delete; CTR shows "Not linked yet" until ads exist | Implemented
team | ../docs/specs/team-management-spec.md | Cross-app Team Management: Team page, invitations, accept-invite page, permission-based gating (shared with backend) | Implemented
bookings | ../docs/bookings/spec.md | Public Book a Demo form on the v2 availability and create endpoints (shared with backend, mst_admin) | Approved
