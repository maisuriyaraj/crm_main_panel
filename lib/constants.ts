export const SITE_NAME = "OrbitOps";
export const SITE_DESCRIPTION = "CRM, Sales, Marketing, Billing, Automation, Analytics and Ads Management unified into a single growth platform.";
export const pageRoutes = {
    home: "/",
    signin: "/auth/signin",
    signup: "/auth/signup",
    forgotPassword: "/auth/forgot-password",
    // Where the emailed reset link lands (token in the URL fragment).
    forgotPasswordReset: "/auth/forgot-password/reset",
    // Forced first-login reset for admin-issued temporary passwords.
    resetPassword: "/auth/reset-password",
    acceptInvite: "/auth/accept-invite",
    // Where OrbitOps support lands with the single-use code from the Master
    // Admin panel (code in the URL fragment). Not inside a workspace: there is
    // no session yet when it opens.
    impersonate: "/impersonate",
    dashboard: "/dashboard",
    settingsTeam: "/settings/team",
    settingsSecurity: "/settings/security",
    settingsUsage: "/settings/usage",
    setup: "/setup",
    settingsIntegrations: "/settings/integrations",
    settingsBilling: "/settings/billing",
    // How this organization invoices its own clients: company details, numbering,
    // tax rates, invoice emails and payment gateway keys. A different thing from
    // settingsBilling above, which is what OrbitOps charges the organization.
    settingsBillingSettings: "/settings/billing-settings",
    // The clients this organization invoices. Beside the invoice settings above,
    // in the same Billing area; `/settings/billing` is a different page (the
    // invoices OrbitOps sends this organization).
    billingClients: "/settings/billing-clients",
    // The catalogue an invoice line will be filled in from. Beside the clients
    // and the invoice settings, in the same Billing area.
    billingProducts: "/settings/billing-products",
    // The invoices this organization SENDS its own clients, and the queue of the
    // ones waiting for approval. Named apart from `settingsBilling`, which is the
    // invoices OrbitOps sends this organization — two different documents.
    invoices: "/settings/billing-invoices",
    invoiceNew: "/settings/billing-invoices/new",
    invoiceApprovals: "/settings/billing-invoices/approvals",
    // The credit notes raised against those invoices. Its own screen in the Billing
    // area, because a credit note is its own document and a tenant looks for the list
    // of them rather than hunting through invoices.
    creditNotes: "/settings/billing-credit-notes",
    // The reports over the invoices: revenue, aging, who owes what, tax. Its own screen
    // in the same Billing area, because a report is read on its own and compared with
    // last month rather than worked on alongside a list of invoices.
    billingReports: "/settings/billing-reports",
    // The quotes (estimates) the organization sends its own clients, before anything is
    // billed. Its own screen beside the invoices: most quotes never become invoices, so
    // they are not a stage of one.
    quotes: "/settings/billing-quotes",
    quoteNew: "/settings/billing-quotes/new",
    // The standing arrangements that raise invoices on their own, every week, month,
    // quarter or year. Its own screen beside the invoices, because an arrangement is not
    // an invoice: it exists before the first one it raises and outlives every one of them.
    invoiceSchedules: "/settings/billing-schedules",
    invoiceScheduleNew: "/settings/billing-schedules/new",
    settingsCompany: "/settings/company",
    settingsNotifications: "/settings/notifications",
    settingsTeamRoles: "/settings/team/roles",
    settingsTeamRoleNew: "/settings/team/roles/new",
    leads: "/leads",
    contacts: "/contacts",
    // Ads Manager. Overview is where ad platforms are connected and where a
    // "connect again" notice links back to; Campaigns shows what the hourly sync
    // pulled back. The last five are the Ad Manager's other tabs: each page
    // exists and says the feature is still to come, because a tab the product
    // asks for must lead somewhere rather than to a not-found page.
    adsManager: "/ads-manager",
    adsManagerCampaigns: "/ads-manager/campaigns",
    // The Create Campaign wizard. Its own page rather than a dialog, because a
    // nine-step form that is saved step by step has to survive a reload and be
    // returned to by link.
    adsManagerCampaignNew: "/ads-manager/campaigns/new",
    adsManagerAdSets: "/ads-manager/ad-sets",
    adsManagerCreatives: "/ads-manager/creatives",
    adsManagerAudiences: "/ads-manager/audiences",
    adsManagerAbTesting: "/ads-manager/ab-testing",
    adsManagerAnalytics: "/ads-manager/analytics",
    adsManagerLeadForms: "/ads-manager/lead-forms",
}

// One client's page. The id comes from the clients list or from a conversion.
export const billingClientRoute = (clientId: string) => `${pageRoutes.billingClients}/${clientId}`;

// One invoice, and the form that edits it. A draft is edited freely; a sent
// invoice opens the same form, which says that saving records a revision.
export const invoiceRoute = (invoiceId: string) => `${pageRoutes.invoices}/${invoiceId}`;
export const invoiceDetailRoute = (invoiceId: string) => `${pageRoutes.invoices}/${invoiceId}`;
export const invoiceEditRoute = (invoiceId: string) => `${pageRoutes.invoices}/${invoiceId}/edit`;

// One quote, and the form that edits it. A draft and a sent quote both open the same
// form; one the client has already answered opens read-only, because changing the terms
// of an accepted offer would rewrite what was agreed.
export const quoteRoute = (quoteId: string) => `${pageRoutes.quotes}/${quoteId}`;
export const quoteEditRoute = (quoteId: string) => `${pageRoutes.quotes}/${quoteId}/edit`;

// One recurring arrangement, and the form that edits it. An active or paused one opens
// the form; a finished or cancelled one opens read-only, because changing what a stopped
// arrangement says it would bill rewrites the record of what was agreed.
export const invoiceScheduleRoute = (scheduleId: string) =>
  `${pageRoutes.invoiceSchedules}/${scheduleId}`;
export const invoiceScheduleEditRoute = (scheduleId: string) =>
  `${pageRoutes.invoiceSchedules}/${scheduleId}/edit`;

// Joins an org id/slug with a pageRoutes value. `route` already carries its
// own leading slash, so this must not add a second one between the two.
export const buildOrgRoute = (orgSlug: string, route: string) => `/${orgSlug}${route}`;

// NEXT_PUBLIC_ so it is inlined into the client bundle; falls back to the
// local backend for development. The API mounts every route under /api.
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api/";

// Public origin of this site. Social previews, canonical links and the sitemap
// need absolute URLs, so set this to the real domain in production.
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

// Full URL for an apiRoutes path, for callers outside the shared Axios client.
// Plain concatenation turned ".../api/" + "/auth/logout" into "//auth/logout",
// which the API answers with 404 — logout then silently did nothing.
export const apiUrl = (path: string) => `${API_BASE_URL.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;

export const apiRoutes = {
    getPricingPlans: "/admin/plan-lists",
    publicBookings: "/public/bookings",
    bookingAvailability: "/public/bookings/availability",
    login: "/auth/login",
    refreshToken: "/auth/refresh",
    logout: "/auth/logout",
    logoutAll: "/auth/logout-all",
    me: "/auth/me",
    resetPassword: "/auth/reset-password",
    changePassword: "/auth/change-password",
    forgotPassword: "/auth/password/forgot",
    resetPasswordWithToken: "/auth/password/reset",
    sessions: "/auth/sessions",
    appUsers: "/app/users",
    memberOptions: "/app/members/options",
    appRoles: "/app/roles",
    appPermissions: "/app/permissions",
    appTeams: "/app/teams",
    invitations: "/app/invitations",
    ownershipTransfer: "/app/ownership/transfer",
    teamAudit: "/app/team/audit",
    invitationPreview: "/auth/invitations/preview",
    invitationAccept: "/auth/invitations/accept",
    leads: "/leads",
    leadStatuses: "/leads/statuses",
    leadPipelines: "/leads/pipelines",
    leadNotes: "/leads/notes",
    leadsExport: "/leads/export",
    // The board, grouped by stage, and the advanced filter builder: its field
    // catalog and the POST that takes a condition tree too long for a URL.
    leadsKanban: "/leads/kanban",
    // LD-V4's calendar: the same list grouped by the day each lead falls on,
    // over a from/to window the screen works out from day, week or month.
    leadsCalendar: "/leads/calendar",
    // LD-R1's six widgets, in one answer, counted on the server over the
    // member's own record scope.
    leadAnalytics: "/leads/analytics",
    leadsFilterFields: "/leads/filter-fields",
    leadsSearchAdvanced: "/leads/search-advanced",
    // The two tenant-owned lead picklists and the fields a tenant adds to its
    // own leads. Reading them needs only leads.view; shaping them needs
    // leads.pipeline.manage, the same key that gates the pipeline.
    leadSources: "/leads/sources",
    leadChannels: "/leads/channels",
    leadCustomFields: "/leads/custom-fields",
    // Who a new lead with no owner goes to. Same permission as the pipeline.
    leadAssignmentRules: "/leads/assignment-rules",
    // The whole list of rule ids, in the order they should be tried.
    leadAssignmentRulesOrder: "/leads/assignment-rules/order",
    // Asks whether this email or mobile is already on a lead, before the Add
    // Lead form submits.
    leadDuplicateCheck: "/leads/check-duplicates",
    // Importing leads from a CSV or Excel file. The preview reads the file and
    // answers its columns; the second one starts the background job. Its status
    // and its row-by-row report hang off the job's own id.
    leadsImportPreview: "/leads/import/preview",
    leadsImport: "/leads/import",
    contacts: "/contacts",
    contactNotes: "/contacts/notes",
    contactsExport: "/contacts/export",
    // The shared list contract: a member's column choices per list, and the saved
    // views ("VIEW FILTER") of a list. Both take the list key — "leads", "contacts".
    listPreferences: "/app/list-preferences",
    savedViews: "/app/saved-views",
    features: "/features",
    storageUsage: "/storage/usage",
    usage: "/app/usage",
    usageHeldLeads: "/app/usage/held-leads",
    // One search across leads, contacts, clients, campaigns and invoices. The API
    // leaves out any group the member may not read, so the dialog renders what
    // comes back and never has to check a permission itself.
    globalSearch: "/app/search",
    // The organization's own invoices from OrbitOps, read only, and asking
    // OrbitOps about a different plan (the only write here).
    billingInvoices: "/app/billing/invoices",
    billingUpgradeRequest: "/app/billing/upgrade-request",
    // The settings behind the invoices the organization sends its own clients.
    // Tax rates, one template and one gateway take a trailing id, key or provider.
    billingSettingsCompany: "/app/billing-settings/company",
    billingSettingsTaxRates: "/app/billing-settings/tax-rates",
    billingSettingsEmailTemplates: "/app/billing-settings/email-templates",
    billingSettingsPaymentGateways: "/app/billing-settings/payment-gateways",
    // When the organization chases an unpaid invoice (SRS 7.5, BI-P5). The schedule
    // belongs to the organization, not to any one invoice, so it lives with the other
    // billing settings; one rule takes a trailing id.
    billingSettingsReminders: "/app/billing-settings/reminders",
    // What the organization charges a client for paying late (SRS 7.5, BI-P6). One rule
    // per organization, so a single resource rather than a list.
    billingSettingsLateFee: "/app/billing-settings/late-fee",
    // The organization's own SMS account, used to text invoice reminders (SRS 7.5,
    // BI-P5). One account per organization, so a single resource.
    billingSettingsSms: "/app/billing-settings/sms",
    // Accounting sync: the tenant's own Zoho Books, QuickBooks or Tally. One
    // connection takes a trailing provider; the Tally voucher file is a download.
    billingSettingsAccounting: "/app/billing-settings/accounting",
    billingSettingsAccountingItems: "/app/billing-settings/accounting/sync-items",
    billingSettingsAccountingSync: "/app/billing-settings/accounting/sync",
    billingSettingsTallyExport: "/app/billing-settings/accounting/tally/export.xml",
    // GST e-invoicing (SRS 7.6, BI-X6): the organization's own registration on the
    // Indian GST portal. One resource, because a tenant has one GSTIN; "/test"
    // authenticates without registering anything, "/invoices" lists what has been
    // registered and "/retry" sends the failures again.
    billingSettingsEinvoicing: "/app/billing-settings/einvoicing",
    billingSettingsEinvoicingTest: "/app/billing-settings/einvoicing/test",
    billingSettingsEinvoicingInvoices: "/app/billing-settings/einvoicing/invoices",
    billingSettingsEinvoicingRetry: "/app/billing-settings/einvoicing/retry",
    // The clients the organization invoices. One client takes a trailing id, and
    // "/{id}/status" is the only way a client leaves the list: there is no delete.
    billingClients: "/app/billing/clients",
    // The products and services the organization sells. One item takes a
    // trailing id, and "/{id}/status" is the only way an item leaves the list:
    // there is no delete, so an invoice keeps reading correctly forever.
    billingProducts: "/app/billing/products",
    // The invoices the organization SENDS its own clients (SRS 7.3). One invoice
    // takes a trailing id, then "/submit", "/approve", "/void", "/payments",
    // "/number", "/pdf" or "/attachments" — and, since SRS 7.5, "/payment-links",
    // "/reminders" or "/late-fees".
    //
    // Note the path: `billing-invoices`, not `billing/invoices`. That one is
    // already taken by `billingInvoices` above, which is the invoices OrbitOps
    // sends this organization — a different document, so it cannot share a path.
    invoices: "/app/billing-invoices",
    // The credit notes the organization raises against those invoices (SRS 7.6). A
    // sibling of the invoices path, not a child of it: a credit note is its own
    // document with its own number series and its own screen, even though it always
    // credits exactly one invoice. One takes a trailing id, then "/issue" or "/pdf";
    // "?invoice_id=" narrows the list to one invoice, which is what an invoice page asks
    // for.
    creditNotes: "/app/billing-credit-notes",
    // The reports over those invoices (SRS 7.9): revenue, aging, collection rate,
    // revenue by client and by product, the GSTR-1-ready tax summary and payments
    // received. A sibling of the invoices for the same reason they are a sibling of
    // `billingInvoices`: these report on what the organization bills its clients, never
    // on what OrbitOps bills the organization. Read-only; "/export" downloads one report
    // as CSV, Excel or PDF.
    billingReports: "/app/billing-reports",
    billingReportsExport: "/app/billing-reports/export",
    // The quotes the organization sends its own clients (SRS 7.5). A sibling of the
    // invoices and the credit notes for the same reason: a quote is its own document with
    // its own QTE number series, and it becomes an invoice only if the client accepts.
    // One takes a trailing id, then "/send", "/accept", "/reject", "/convert" or "/pdf".
    quotes: "/app/billing-quotes",
    // The recurring billing arrangements (SRS 7.6). A sibling of the invoices, the credit
    // notes and the quotes for the same reason: an arrangement is its own thing with its
    // own list, not a child of any one invoice. One schedule takes a trailing id, and
    // pause/resume/cancel/refresh-lines hang off that.
    invoiceSchedules: "/app/invoice-schedules",
    // How those invoices look: logo, colours, which blocks are drawn (SRS 7.6). A
    // sibling of the invoices rather than part of the billing settings, because a
    // tenant keeps several and picks one per invoice. One takes a trailing id, then
    // "/default" or "/logo".
    invoiceTemplates: "/app/invoice-templates",
    notifications: "/app/notifications",
    notificationsReadAll: "/app/notifications/read-all",
    // Each member's own choice of which notices they get.
    notificationPreferences: "/app/notification-preferences",
    // Multi-factor sign-in: the three sign-in steps take the short-lived MFA token,
    // the rest act on the signed-in member.
    mfaEnrollStart: "/auth/mfa/enroll/start",
    mfaEnrollConfirm: "/auth/mfa/enroll/confirm",
    mfaVerify: "/auth/mfa/verify",
    mfaStatus: "/auth/mfa",
    mfaSetupStart: "/auth/mfa/setup/start",
    mfaSetupConfirm: "/auth/mfa/setup/confirm",
    mfaDisable: "/auth/mfa/disable",
    mfaRecoveryCodes: "/auth/mfa/recovery-codes",
    mfaPolicy: "/app/security/mfa-policy",
    // Tenant impersonation: the exchange takes the single-use code and no token;
    // ending takes the support session's own token.
    impersonationExchange: "/auth/impersonation/exchange",
    impersonationEnd: "/auth/impersonation/end",
    // First-login setup wizard and the organization logo.
    onboarding: "/app/onboarding",
    onboardingCompany: "/app/onboarding/company",
    onboardingLocale: "/app/onboarding/locale",
    onboardingLogo: "/app/onboarding/logo",
    onboardingComplete: "/app/onboarding/complete",
    organizationLogo: "/app/organization/logo",
    // Company settings: the same service and fields as the wizard's steps above,
    // for editing them any time after setup.
    settings: "/app/settings",
    settingsCompany: "/app/settings/company",
    settingsLocale: "/app/settings/locale",
    settingsLogo: "/app/settings/logo",
    // Connecting Meta and Google ad accounts, and what the sync pulled back
    // ("/{provider}/connect", "/{provider}/accounts", "/{provider}",
    // "/{provider}/sync", "/{provider}/campaigns").
    adIntegrations: "/app/integrations/ads",
    // Every connected platform's campaigns in one list, for the platform
    // switcher's "All" option. One campaign's own paths hang off this one, and
    // all of them act on a campaign the platform already has: "/{id}/pause" and
    // "/{id}/resume" for the switch, "/{id}" (PATCH) to change its name, budget
    // or schedule, "/{id}/archive" to retire it, and "/{id}/duplicate" to copy
    // it into a new draft. Duplicate is the only one that calls no platform.
    adCampaignsCombined: "/app/integrations/ads/campaigns",
    // The nine KPI cards and the two charts, all three worked out by the API
    // from the figures the sync stored. They take the same date range and
    // platform choice as the campaign list.
    // The campaigns table: every column the Campaigns tab shows, for the chosen
    // range and platform, plus the same rows as a CSV or Excel file. Pausing and
    // resuming a campaign uses "/campaigns/{id}/pause" and "/campaigns/{id}/resume",
    // which call the ad platform and wait for it to confirm.
    adCampaignTable: "/app/integrations/ads/campaigns/table",
    adCampaignExport: "/app/integrations/ads/campaigns/export",
    // The Create Campaign wizard. A campaign is the organization's own draft row
    // until it is published, so every step here is saved with no ad platform
    // involved: "/campaigns/drafts" lists the ones still open, "/campaigns/draft"
    // starts one from a platform and an account, and one draft's own paths hang
    // off this one ("/{id}", "/{id}/{step}" for the per-step save,
    // "/{id}/publish"). Publishing is the only call here that reaches a platform.
    adCampaignDrafts: "/app/integrations/ads/campaigns/drafts",
    adCampaignDraft: "/app/integrations/ads/campaigns/draft",
    adKpis: "/app/integrations/ads/kpis",
    adChartPerformance: "/app/integrations/ads/charts/performance",
    adChartChannelMix: "/app/integrations/ads/charts/channel-mix",
    // The Analytics tab. The comparison and the attribution read figures the
    // hourly sync already stored, so both answer with no platform reachable;
    // the breakdown is the one call here that reaches a platform live and
    // answers "not available" with a reason rather than failing.
    adAnalyticsComparison: "/app/integrations/ads/analytics/comparison",
    adAnalyticsBreakdown: "/app/integrations/ads/analytics/breakdown",
    // Leads attributed to each campaign, with how many reached each CRM stage.
    // Only ads.view: the lead counts are narrowed to whatever leads the caller
    // may see, rather than the whole view needing a second permission.
    adAnalyticsAttribution: "/app/integrations/ads/analytics/lead-attribution",
    // The creative library: the images, videos and carousels kept ready to put
    // on an ad, with the ad copy that goes with them. One creative's own paths
    // hang off this one ("/{id}", "/{id}/preview", "/{id}/cards/{cardId}/preview").
    adCreatives: "/app/integrations/ads/creatives",
    // The ad platforms' published size, shape and length limits, so a file can
    // be pre-checked before it is uploaded. The API checks it again either way.
    adCreativeSpecs: "/app/integrations/ads/creatives/specs",
    // Ad sets: who an ad set is aimed at, what it may spend and when it runs.
    // An ad set is the organization's own record until it is published, so all of
    // this works with no ad platform connected. One ad set's own paths hang off
    // this one ("/{id}", "/{id}/publish" — publishing is the only call here that
    // reaches Meta).
    adSets: "/app/integrations/ads/ad-sets",
    // The two lookups that do reach a platform: how many people a targeting could
    // reach, and the platform's own interest list. Both answer "not available"
    // with a reason rather than failing when a platform cannot be asked.
    adSetEstimate: "/app/integrations/ads/ad-sets/estimate",
    adSetInterests: "/app/integrations/ads/ad-sets/interests",
    // A/B tests: two or more versions of one thing run against each other, with a
    // winner. A variant is an ad set, so a test names ad sets that already exist and
    // creates nothing at a platform — the whole form works with none connected. One
    // test's own paths hang off this one ("/{id}", "/{id}/start", "/{id}/cancel",
    // "/{id}/apply" — applying is the only call here that reaches a platform, and it
    // pauses the losing variants' ad sets).
    adTests: "/app/integrations/ads/tests",
    // Auto-optimisation: the toggle and the limits that let OrbitOps move part of the
    // weakest ad set's daily budget to the strongest one, and the log of every
    // decision it made. Reading and saving reach no platform; only the run does.
    adOptimisation: "/app/integrations/ads/ad-sets/optimisation",
    adBudgetShifts: "/app/integrations/ads/ad-sets/optimisation/shifts",
    adOptimisationRun: "/app/integrations/ads/ad-sets/optimisation/run",
    // The lead forms on each connected account, and which of a form's questions
    // answers which lead field. One form's own paths hang off the provider's
    // ("/{provider}/lead-forms/{formId}/mapping", ".../watch").
    // Saved audiences: the reusable groups of people an ad can be aimed at, of all
    // five kinds. An audience is the organization's own record until OrbitOps builds
    // it at the platform, which happens in the background — so creating one answers
    // at once with the audience marked Building. One audience's own paths hang off
    // this one ("/{id}", "/{id}/resync").
    adAudiences: "/app/integrations/ads/audiences",
    // How many of your own leads a saved view would put into an audience, counted
    // under your own record scope, before anything is created.
    adAudienceCrmPreview: "/app/integrations/ads/audiences/crm-preview",
    // Step one of the customer-list upload: the file goes up once, and the API reads
    // it, hashes it in memory and throws the file away before answering. Only hashes
    // are kept, and only until the audience is built.
    adAudienceUploadPreview: "/app/integrations/ads/audiences/upload-preview",
    // The pixels and conversion tags the organization has told OrbitOps about, with
    // the status of each. One source's own paths hang off this one ("/{id}",
    // "/{id}/check" — the check is the only one that reaches a platform).
    adTrackingSources: "/app/integrations/ads/tracking-sources",
    adLeadForms: "/app/integrations/ads",
}
