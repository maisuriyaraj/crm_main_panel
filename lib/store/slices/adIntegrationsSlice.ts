import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type { CampaignDraft } from "@/lib/ads/campaign-drafts";

// Meta and Google ad account connections. No token ever reaches the browser: the API
// answers only what a connection is and which accounts it can reach.

export type AdProvider = "meta" | "google";
// What the campaign list is being asked for: one platform, or every connected
// one at once (the platform switcher's "All").
export type AdCampaignScope = AdProvider | "all";
export type AdConnectionStatus = "not_configured" | "not_connected" | "connected" | "expired" | "revoked" | "error";

export interface AdAccount {
    id: string;
    name: string | null;
    currency: string | null;
    time_zone: string | null;
    status: string | null;
    is_manager: boolean;
    selected: boolean;
}

export interface AdConnection {
    status: AdConnectionStatus;
    external_user_name: string | null;
    scopes: string[];
    connected_at: string | null;
    expires_at: string | null;
    last_error: string | null;
    // When the hourly or on-demand sync last finished, and why it last didn't.
    last_synced_at: string | null;
    last_sync_error: string | null;
    syncing: boolean;
    accounts: AdAccount[];
}

export interface AdProviderState {
    provider: AdProvider;
    name: string;
    // The plan includes this platform (ads_enabled and ads_meta / ads_google).
    enabled: boolean;
    // OrbitOps has entered its own credentials for this platform.
    configured: boolean;
    status: AdConnectionStatus;
    connection: AdConnection | null;
}

// What one refresh did. `status` is the platform's answer, not an HTTP failure:
// the connection is still there even when it says `failed`.
export interface AdSyncResult {
    status: "ok" | "failed" | "reconnect_required" | "in_progress";
    reason?: string | null;
    since?: string;
    until?: string;
    accounts?: number;
    campaigns_created?: number;
    campaigns_updated?: number;
    metric_rows?: number;
    no_accounts_selected?: boolean;
}

// Money comes in the ad account's own currency and smallest unit (paise, cents),
// so a figure is only ever shown with the currency beside it.
export interface AdCampaignMetrics {
    impressions: number;
    clicks: number;
    spend_minor: number;
    leads: number | null;
    days: number;
    ctr: number | null;
    cpc_minor: number | null;
    cpm_minor: number | null;
}

export interface AdCampaign {
    id: string;
    // Which platform the campaign came from. The API sends it on every row, so
    // a combined list can label each one without matching ids to a connection.
    provider: AdProvider;
    provider_name: string;
    external_id: string;
    name: string | null;
    status: string | null;
    objective: string | null;
    currency: string | null;
    budget_daily_minor: number | null;
    budget_lifetime_minor: number | null;
    starts_at: string | null;
    ends_at: string | null;
    last_synced_at: string | null;
    account: { id: string; name: string | null; currency: string | null } | null;
    metrics: AdCampaignMetrics;
}

export interface AdCampaignTotals extends Omit<AdCampaignMetrics, "days" | "leads"> {
    currency: string;
    campaigns: number;
    leads: number | null;
}

// One platform's state inside the combined list. It comes back with the figures,
// so the platform switcher knows what is connected without the overview call,
// which needs the organization settings permission the campaigns route doesn't.
export interface AdCampaignProviderState {
    provider: AdProvider;
    provider_name: string;
    enabled: boolean;
    connection_status: AdConnectionStatus | "not_enabled";
    last_synced_at: string | null;
    last_sync_error: string | null;
}

export interface AdCampaignPage {
    provider: AdCampaignScope;
    campaigns: AdCampaign[];
    totals: AdCampaignTotals[];
    range: { from: string; to: string };
    // On the combined list this is the stalest platform's time, and null while
    // one of them has never synced: claiming the newest would say the figures
    // are fresher than some of them are.
    last_synced_at: string | null;
    // Only meaningful for one platform; the combined list answers "connected"
    // when at least one platform is, and carries the detail in `providers`.
    connection_status: AdConnectionStatus;
    providers: AdCampaignProviderState[];
    pagination: { total: number; page: number; limit: number; totalPages: number };
}

// ─── The campaigns table ─────────────────────────────────────────────────────

// A figure the API cannot know. It says so rather than sending 0, because a
// reach or a ROAS of zero reads as a failing campaign instead of an unmeasured
// one. The reason is shown as plain words in a tooltip.
export interface AdFigure {
    value: number | null;
    available: boolean;
    unavailable_reason: string | null;
}

// The five status badges the Campaigns tab shows, worked out by the API from
// whatever each platform last reported, plus `unknown` for a word neither
// platform's own list covers.
export type AdCampaignBadge = "active" | "paused" | "ended" | "draft" | "error" | "unknown";

export interface AdCampaignToggleState {
    // The platform says this campaign is running. Only ever the platform's word:
    // the switch never moves on a click alone.
    on: boolean;
    available: boolean;
    unavailable_reason: string | null;
}

export interface AdCampaignRowMetrics extends AdCampaignMetrics {
    conversion_value_minor: number | null;
    reach: AdFigure;
    roas: AdFigure;
}

// How much of a campaign's budget has gone. Which spend it is measured against
// depends on the kind of budget, and `period` says which, because a daily budget
// starts again every day while a lifetime one is spent once over the whole run.
// `spent_percent` is null — never 0 — for a campaign with no budget at the
// platform, since "no budget" and "nothing spent" are different things.
export interface AdCampaignBudgetProgress {
    basis: "daily" | "lifetime" | null;
    budget_minor: number | null;
    spent_minor: number | null;
    spent_percent: number | null;
    period: "today" | "campaign_to_date" | null;
    available: boolean;
    unavailable_reason: string | null;
    // What the budget alerts have already announced for this campaign (AD-B2):
    // `level_sent` is 0, 80 or 100, and `ahead_of_pace` is true while it is spending
    // fast enough to run out before its run ends. A bar showing 94% without saying
    // "you were told at 80%" only invites the question.
    alert: AdCampaignBudgetAlert | null;
}

export interface AdCampaignBudgetAlert {
    basis: "daily" | "lifetime" | null;
    level_sent: number;
    last_sent_at: string | null;
    ahead_of_pace: boolean;
    thresholds: number[];
}

export interface AdCampaignRow {
    id: string;
    external_id: string;
    name: string | null;
    objective: string | null;
    provider: AdProvider;
    provider_name: string;
    // The platform's own word, kept beside the badge so nothing is lost.
    provider_status: string | null;
    status_badge: AdCampaignBadge;
    toggle: AdCampaignToggleState;
    // Why this campaign shows an Error badge, in plain words.
    error: string | null;
    currency: string | null;
    budget_daily_minor: number | null;
    budget_lifetime_minor: number | null;
    budget_basis: "daily" | "lifetime" | null;
    budget_spent_percent: number | null;
    budget_progress: AdCampaignBudgetProgress | null;
    starts_at: string | null;
    ends_at: string | null;
    last_synced_at: string | null;
    account: { id: string; name: string | null; currency: string | null } | null;
    metrics: AdCampaignRowMetrics;
}

export interface AdCampaignTableTotals extends AdCampaignTotals {
    conversion_value_minor: number | null;
    reach: AdFigure;
    roas: AdFigure;
}

export interface AdCampaignTablePage {
    rows: AdCampaignRow[];
    // The finished heading line and its pieces, so the range and the platform
    // name are worded once, by the API.
    title: string;
    titleParts: { prefix: string; scope: string; range: string };
    range: { from: string; to: string };
    platform: AdProvider | null;
    providers: AdCampaignProviderState[];
    lastSyncedAt: string | null;
    totals: AdCampaignTableTotals[];
    notes: string[];
    hasAnyWithoutFilters: boolean;
    emptyState: {
        reason: string | null;
        title: string | null;
        message: string | null;
        action: string | null;
    } | null;
    pagination: unknown;
}

interface AdIntegrationsState {
    providers: AdProviderState[];
    isLoaded: boolean;
    isLoading: boolean;
    pending: AdProvider | null;
    // The platform whose figures are being refreshed right now.
    syncing: AdProvider | null;
    lastSync: { provider: AdProvider; result: AdSyncResult } | null;
    campaigns: AdCampaignPage | null;
    campaignsLoading: boolean;
    campaignsError: string | null;
    // What the platform switcher needs and nothing more: which platforms the
    // plan allows and which are connected. Kept apart from `providers` because
    // that comes from the overview call, which needs the organization settings
    // permission the campaigns screens don't ask for.
    platformStates: AdCampaignProviderState[];
    platformStatesLoaded: boolean;
    // The campaigns table, its own loading flag, and which campaign's switch is
    // waiting on the ad platform right now.
    table: AdCampaignTablePage | null;
    tableLoading: boolean;
    tableError: string | null;
    togglingId: string | null;
    // Which campaign is waiting on the platform for a change or an archive, and
    // which is being copied. Kept apart from `togglingId` so one row's spinner
    // never appears on another's, and apart from each other because a copy does
    // not involve a platform at all.
    editingId: string | null;
    archivingId: string | null;
    duplicatingId: string | null;
    error: string | null;
}

const initialState: AdIntegrationsState = {
    providers: [],
    isLoaded: false,
    isLoading: false,
    pending: null,
    syncing: null,
    lastSync: null,
    campaigns: null,
    campaignsLoading: false,
    campaignsError: null,
    platformStates: [],
    platformStatesLoaded: false,
    table: null,
    tableLoading: false,
    tableError: null,
    togglingId: null,
    editingId: null,
    archivingId: null,
    duplicatingId: null,
    error: null,
};

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };
type Overview = { providers: AdProviderState[] };

const rejectMessage = (error: unknown, fallback: string) => ({
    message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

export const reqToGetAdIntegrations = createAsyncThunk<Overview, ThunkArg<null, Overview>, Rejection>(
    "adIntegrations/reqToGetAdIntegrations",
    async ({ onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.get(apiRoutes.adIntegrations)).data.data as Overview;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't load your ad account connections"));
        }
    },
);

// Answers the provider's sign-in page to open; the browser comes back through the API.
export const reqToConnectAdProvider = createAsyncThunk<{ authorization_url: string }, ThunkArg<{ provider: AdProvider; returnTo: "setup" | "settings" }, { authorization_url: string }>, Rejection>(
    "adIntegrations/reqToConnectAdProvider",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.post(`${apiRoutes.adIntegrations}/${data.provider}/connect`, { return_to: data.returnTo })).data.data;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't start connecting"));
        }
    },
);

export const reqToSelectAdAccounts = createAsyncThunk<Overview, ThunkArg<{ provider: AdProvider; accountIds: string[] }, Overview>, Rejection>(
    "adIntegrations/reqToSelectAdAccounts",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.put(`${apiRoutes.adIntegrations}/${data.provider}/accounts`, { account_ids: data.accountIds })).data.data as Overview;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't save the accounts"));
        }
    },
);

export const reqToDisconnectAdProvider = createAsyncThunk<Overview & { revoked_at_provider?: boolean }, ThunkArg<{ provider: AdProvider }, Overview & { revoked_at_provider?: boolean }>, Rejection>(
    "adIntegrations/reqToDisconnectAdProvider",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.delete(`${apiRoutes.adIntegrations}/${data.provider}`)).data.data;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't disconnect"));
        }
    },
);

// Refresh: the API syncs inside the request, so the answer already carries the
// result and the fresh overview.
export const reqToSyncAdProvider = createAsyncThunk<
    Overview & { provider: AdProvider; sync: AdSyncResult },
    ThunkArg<{ provider: AdProvider }, Overview & { provider: AdProvider; sync: AdSyncResult }>,
    Rejection
>(
    "adIntegrations/reqToSyncAdProvider",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.post(`${apiRoutes.adIntegrations}/${data.provider}/sync`, {})).data.data;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't refresh the figures"));
        }
    },
);

// Just the platform states, for a tab that shows no campaign figures of its own
// (the unbuilt tabs, and the connections page for a member who may not read the
// overview). It asks the combined campaign list for a single row, because that
// is the only answer carrying connection status that needs `ads.view` alone.
export const reqToGetAdPlatformStates = createAsyncThunk<AdCampaignProviderState[], ThunkArg<null, AdCampaignProviderState[]>, Rejection>(
    "adIntegrations/reqToGetAdPlatformStates",
    async ({ onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const body = (await Axios.get(apiRoutes.adCampaignsCombined, { params: { limit: 1 } })).data;
            const result = (body.providers ?? []) as AdCampaignProviderState[];
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't check which ad platforms are connected"));
        }
    },
);

export interface AdCampaignQuery {
    provider: AdCampaignScope;
    from?: string;
    to?: string;
    // Only one platform at a time can be asked about an ad account, so the
    // combined list ignores it.
    accountId?: string;
    status?: string;
    // Campaign name, a "contains" match the API runs over stored names.
    search?: string;
    page?: number;
    limit?: number;
}

// The campaigns the sync stored, with the chosen range's figures added up. This
// calls no ad platform, so it answers whether or not they are reachable.
export const reqToGetAdCampaigns = createAsyncThunk<AdCampaignPage, ThunkArg<AdCampaignQuery, AdCampaignPage>, Rejection>(
    "adIntegrations/reqToGetAdCampaigns",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const combined = data.provider === "all";
            const url = combined ? apiRoutes.adCampaignsCombined : `${apiRoutes.adIntegrations}/${data.provider}/campaigns`;
            const response = await Axios.get(url, {
                params: {
                    ...(data.from ? { from: data.from } : {}),
                    ...(data.to ? { to: data.to } : {}),
                    ...(!combined && data.accountId ? { account_id: data.accountId } : {}),
                    ...(data.status ? { status: data.status } : {}),
                    ...(data.search ? { search: data.search } : {}),
                    ...(data.page ? { page: data.page } : {}),
                    limit: data.limit ?? 25,
                },
            });
            const body = response.data;
            const providers = (body.providers ?? []) as AdCampaignProviderState[];
            const result: AdCampaignPage = {
                provider: data.provider,
                campaigns: (body.data ?? []) as AdCampaign[],
                totals: (body.totals ?? []) as AdCampaignTotals[],
                range: body.range ?? { from: data.from ?? "", to: data.to ?? "" },
                last_synced_at: body.last_synced_at ?? null,
                // The combined list has no single connection: it is "connected"
                // when any platform is, so the empty table says the right thing.
                connection_status: combined
                    ? (providers.some((entry) => entry.connection_status === "connected") ? "connected" : "not_connected")
                    : body.connection_status ?? "not_connected",
                providers,
                pagination: body.pagination ?? { total: 0, page: 1, limit: data.limit ?? 25, totalPages: 0 },
            };
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't load your campaigns"));
        }
    },
);

// ─── The campaigns table and its on/off switch ───────────────────────────────

export interface AdCampaignTableQuery {
    // One platform, or every connected one when it is left out.
    platform?: AdProvider;
    from?: string;
    to?: string;
    accountId?: string;
    status?: string;
    search?: string;
    // This product's own campaign ids, comma separated.
    ids?: string;
    page?: number;
    perPage?: number;
    sortBy?: string;
    sortDir?: "ASC" | "DESC";
}

// The query the table, the export and a saved view all share, so the file always
// matches what is on screen. Only values that are set travel.
export const adCampaignTableParams = (query: AdCampaignTableQuery): Record<string, string> => {
    const params: Record<string, string | undefined> = {
        platform: query.platform,
        from: query.from,
        to: query.to,
        account_id: query.accountId,
        status: query.status,
        search: query.search,
        // Particular campaigns by their own ids, comma separated. It is how a
        // screen lands on one exact campaign — a just-published one, say —
        // instead of searching for its name, which two campaigns can share.
        ids: query.ids,
        page: query.page ? String(query.page) : undefined,
        per_page: query.perPage ? String(query.perPage) : undefined,
        sort_by: query.sortBy,
        sort_dir: query.sortBy ? (query.sortDir ?? "ASC").toLowerCase() : undefined,
    };
    return Object.fromEntries(
        Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== ""),
    );
};

// The table reads only what the sync stored, so it answers whether or not Meta
// and Google are reachable.
export const reqToGetAdCampaignTable = createAsyncThunk<AdCampaignTablePage, ThunkArg<AdCampaignTableQuery, AdCampaignTablePage>, Rejection>(
    "adIntegrations/reqToGetAdCampaignTable",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const body = (await Axios.get(apiRoutes.adCampaignTable, { params: adCampaignTableParams(data) })).data;
            const result: AdCampaignTablePage = {
                rows: (body.data ?? []) as AdCampaignRow[],
                title: body.title ?? "Campaigns",
                titleParts: body.title_parts ?? { prefix: "Campaigns", scope: "All accounts", range: "" },
                range: body.range ?? { from: data.from ?? "", to: data.to ?? "" },
                platform: body.platform ?? null,
                providers: (body.providers ?? []) as AdCampaignProviderState[],
                lastSyncedAt: body.last_synced_at ?? null,
                totals: (body.totals ?? []) as AdCampaignTableTotals[],
                notes: (body.notes ?? []) as string[],
                hasAnyWithoutFilters: body.has_any_without_filters === true,
                emptyState: body.empty_state ?? null,
                pagination: body.pagination ?? null,
            };
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't load your campaigns"));
        }
    },
);

export interface AdCampaignToggleResult {
    campaign: Pick<AdCampaignRow, "id" | "name" | "provider" | "provider_name" | "provider_status" | "status_badge" | "toggle" | "error">;
    changed: boolean;
    confirmed_status: string | null;
}

// Pausing or resuming a campaign at the ad platform. This is the one call in the
// product that changes something outside OrbitOps, and it only answers once the
// platform has confirmed the campaign's new status — so a screen must wait for
// it rather than moving its switch and correcting itself afterwards.
export const reqToToggleAdCampaign = createAsyncThunk<
    AdCampaignToggleResult,
    ThunkArg<{ id: string; action: "pause" | "resume" }, AdCampaignToggleResult>,
    Rejection
>(
    "adIntegrations/reqToToggleAdCampaign",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const url = `${apiRoutes.adCampaignsCombined}/${data.id}/${data.action}`;
            const result = (await Axios.post(url)).data.data as AdCampaignToggleResult;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "The platform didn't confirm the change, so nothing was changed."));
        }
    },
);

// ─── Editing, archiving and duplicating a live campaign (AD-T5) ─────────────
//
// Edit and archive are the same kind of call as the toggle: they change a campaign
// that already exists at Meta or Google, and they answer only once the platform has
// confirmed. So a screen waits for them rather than changing a row and correcting
// itself afterwards. Duplicate is the odd one out: it calls no platform at all and
// only makes a new draft here.
//
// All three answer the campaign in the wizard's own shape (`CampaignDraft`), not the
// table row's, so a row is never patched wholesale from one of these answers.

export interface AdCampaignEditBody {
    name?: string;
    budget_basis?: "daily" | "lifetime";
    budget_daily_minor?: number | null;
    budget_lifetime_minor?: number | null;
    schedule_starts_at?: string;
    // Sent as null, the end date is cleared, which is the only way to turn a dated
    // run into an open-ended one. Left out, it is unchanged.
    schedule_ends_at?: string | null;
}

export interface AdCampaignEditResult {
    campaign: CampaignDraft;
    changed: string[];
    provider_status: string | null;
    provider_effective_status: string | null;
    provider_name: string | null;
}

export const reqToEditAdCampaign = createAsyncThunk<
    AdCampaignEditResult,
    ThunkArg<{ id: string; body: AdCampaignEditBody }, AdCampaignEditResult>,
    Rejection
>(
    "adIntegrations/reqToEditAdCampaign",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const url = `${apiRoutes.adCampaignsCombined}/${data.id}`;
            const result = (await Axios.patch(url, data.body)).data.data as AdCampaignEditResult;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "The platform didn't confirm the change, so nothing was changed."));
        }
    },
);

export interface AdCampaignArchiveResult {
    campaign: CampaignDraft;
    // False when the campaign was already retired: no platform was called.
    changed: boolean;
    provider_status: string | null;
    provider_effective_status: string | null;
}

// Retiring a campaign at the platform. Neither Meta nor Google can undo this, which
// is why the API insists on a real boolean `confirm: true` rather than accepting the
// request on its own.
export const reqToArchiveAdCampaign = createAsyncThunk<
    AdCampaignArchiveResult,
    ThunkArg<{ id: string }, AdCampaignArchiveResult>,
    Rejection
>(
    "adIntegrations/reqToArchiveAdCampaign",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const url = `${apiRoutes.adCampaignsCombined}/${data.id}/archive`;
            const result = (await Axios.post(url, { confirm: true })).data.data as AdCampaignArchiveResult;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "The platform didn't confirm it, so the campaign was not archived."));
        }
    },
);

export interface AdCampaignDuplicateResult {
    campaign: CampaignDraft;
    copied_from: string;
    ad_sets_copied: number;
    note: string | null;
}

// Copying a campaign into a new DRAFT. No platform is called, so this is the one
// action here that is finished the moment it answers. The copy costs nobody
// anything until somebody publishes it from the wizard.
export const reqToDuplicateAdCampaign = createAsyncThunk<
    AdCampaignDuplicateResult,
    ThunkArg<{ id: string; name?: string }, AdCampaignDuplicateResult>,
    Rejection
>(
    "adIntegrations/reqToDuplicateAdCampaign",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const url = `${apiRoutes.adCampaignsCombined}/${data.id}/duplicate`;
            const result = (await Axios.post(url, data.name ? { name: data.name } : {})).data.data as AdCampaignDuplicateResult;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't copy this campaign"));
        }
    },
);

// The overview says the same things about a platform in its own shape, so the
// switcher can be fed from either call.
const platformStateOf = (entry: AdProviderState): AdCampaignProviderState => ({
    provider: entry.provider,
    provider_name: entry.name,
    enabled: entry.enabled,
    connection_status: !entry.enabled ? "not_enabled" : entry.status,
    last_synced_at: entry.connection?.last_synced_at ?? null,
    last_sync_error: entry.connection?.last_sync_error ?? null,
});

const adIntegrationsSlice = createSlice({
    name: "adIntegrations",
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder.addCase(reqToGetAdIntegrations.pending, (state) => {
            state.isLoading = true;
            state.error = null;
        });
        builder.addCase(reqToGetAdIntegrations.fulfilled, (state, action) => {
            state.isLoading = false;
            state.error = null;
            state.providers = action.payload.providers;
            state.isLoaded = true;
            state.platformStates = action.payload.providers.map(platformStateOf);
            state.platformStatesLoaded = true;
        });
        builder.addCase(reqToGetAdIntegrations.rejected, (state, action) => {
            state.isLoading = false;
            state.error = action.payload?.message || "An error occurred";
        });
        for (const thunk of [reqToConnectAdProvider, reqToSelectAdAccounts, reqToDisconnectAdProvider]) {
            builder.addCase(thunk.pending, (state, action) => {
                state.pending = action.meta.arg.data.provider;
                state.error = null;
            });
            builder.addCase(thunk.rejected, (state, action) => {
                state.pending = null;
                state.error = action.payload?.message || "An error occurred";
            });
        }
        builder.addCase(reqToConnectAdProvider.fulfilled, (state) => {
            state.pending = null;
        });
        for (const thunk of [reqToSelectAdAccounts, reqToDisconnectAdProvider]) {
            builder.addCase(thunk.fulfilled, (state, action) => {
                state.pending = null;
                state.providers = action.payload.providers;
                state.isLoaded = true;
                // Disconnecting must put that platform back to "Connect" in the
                // switcher straight away, not at the next page load.
                state.platformStates = action.payload.providers.map(platformStateOf);
                state.platformStatesLoaded = true;
            });
        }

        // A refresh has its own pending flag: the connection cards stay usable
        // while the figures are being pulled.
        builder.addCase(reqToSyncAdProvider.pending, (state, action) => {
            state.syncing = action.meta.arg.data.provider;
            state.error = null;
        });
        builder.addCase(reqToSyncAdProvider.fulfilled, (state, action) => {
            state.syncing = null;
            state.providers = action.payload.providers;
            state.isLoaded = true;
            state.platformStates = action.payload.providers.map(platformStateOf);
            state.platformStatesLoaded = true;
            state.lastSync = { provider: action.payload.provider, result: action.payload.sync };
        });
        builder.addCase(reqToSyncAdProvider.rejected, (state, action) => {
            state.syncing = null;
            state.error = action.payload?.message || "An error occurred";
        });

        builder.addCase(reqToGetAdCampaigns.pending, (state) => {
            state.campaignsLoading = true;
            state.campaignsError = null;
        });
        builder.addCase(reqToGetAdCampaigns.fulfilled, (state, action) => {
            state.campaignsLoading = false;
            state.campaignsError = null;
            state.campaigns = action.payload;
            // The combined answer already carries every platform's state, so
            // the switcher never needs its own request on this tab.
            if (action.payload.providers.length) {
                state.platformStates = action.payload.providers;
                state.platformStatesLoaded = true;
            }
        });
        builder.addCase(reqToGetAdCampaigns.rejected, (state, action) => {
            state.campaignsLoading = false;
            state.campaignsError = action.payload?.message || "An error occurred";
        });

        builder.addCase(reqToGetAdCampaignTable.pending, (state) => {
            state.tableLoading = true;
            state.tableError = null;
        });
        builder.addCase(reqToGetAdCampaignTable.fulfilled, (state, action) => {
            state.tableLoading = false;
            state.tableError = null;
            state.table = action.payload;
            if (action.payload.providers.length) {
                state.platformStates = action.payload.providers;
                state.platformStatesLoaded = true;
            }
        });
        builder.addCase(reqToGetAdCampaignTable.rejected, (state, action) => {
            state.tableLoading = false;
            state.tableError = action.payload?.message || "An error occurred";
        });

        builder.addCase(reqToToggleAdCampaign.pending, (state, action) => {
            state.togglingId = action.meta.arg.data.id;
        });
        builder.addCase(reqToToggleAdCampaign.fulfilled, (state, action) => {
            state.togglingId = null;
            // Only the row the platform confirmed changes, and only to what the
            // platform said: the rest of the table is left exactly as it was.
            const row = state.table?.rows.find((entry) => entry.id === action.payload.campaign.id);
            if (!row) return;
            row.provider_status = action.payload.campaign.provider_status;
            row.status_badge = action.payload.campaign.status_badge;
            row.toggle = action.payload.campaign.toggle;
            row.error = action.payload.campaign.error;
        });
        // Edit and archive answer the campaign in the wizard's shape, which has no
        // badge, no switch state and no figures. So only the fields that really
        // overlap are patched, and anything badge-shaped is left to the refetch the
        // screen asks for — a half-translated row would be worse than a stale one.
        builder.addCase(reqToEditAdCampaign.pending, (state, action) => {
            state.editingId = action.meta.arg.data.id;
        });
        builder.addCase(reqToEditAdCampaign.fulfilled, (state, action) => {
            state.editingId = null;
            const confirmed = action.payload.campaign;
            const row = state.table?.rows.find((entry) => entry.id === confirmed.id);
            if (!row) return;
            row.name = confirmed.name;
            row.budget_basis = confirmed.budget.basis;
            row.budget_daily_minor = confirmed.budget.budget_daily_minor;
            row.budget_lifetime_minor = confirmed.budget.budget_lifetime_minor;
            // The change went through, so whatever the row was complaining about
            // before is over — which is what the API stored too.
            row.error = null;
        });
        builder.addCase(reqToEditAdCampaign.rejected, (state) => {
            // The platform refused, so nothing here moves. The row keeps the
            // budget and the name the platform last confirmed.
            state.editingId = null;
        });

        builder.addCase(reqToArchiveAdCampaign.pending, (state, action) => {
            state.archivingId = action.meta.arg.data.id;
        });
        builder.addCase(reqToArchiveAdCampaign.fulfilled, (state) => {
            // Deliberately no row patch: "archived" has to become the Ended badge
            // and a disabled switch, and only the table route works that out. The
            // screen refetches, so the row changes once, to what the API says.
            state.archivingId = null;
        });
        builder.addCase(reqToArchiveAdCampaign.rejected, (state) => {
            state.archivingId = null;
        });

        // A copy is a new draft, so no row in this table changes at all: the table
        // never lists drafts.
        builder.addCase(reqToDuplicateAdCampaign.pending, (state, action) => {
            state.duplicatingId = action.meta.arg.data.id;
        });
        builder.addCase(reqToDuplicateAdCampaign.fulfilled, (state) => {
            state.duplicatingId = null;
        });
        builder.addCase(reqToDuplicateAdCampaign.rejected, (state) => {
            state.duplicatingId = null;
        });

        builder.addCase(reqToToggleAdCampaign.rejected, (state) => {
            // Nothing was changed at the platform, so nothing changes here. The
            // screen shows the reason and the switch stays where it was.
            state.togglingId = null;
        });

        // A switcher that cannot be told what is connected is left as it is
        // rather than showing every platform as unavailable.
        builder.addCase(reqToGetAdPlatformStates.fulfilled, (state, action) => {
            if (action.payload.length) {
                state.platformStates = action.payload;
                state.platformStatesLoaded = true;
            }
        });
    },
});

// Platforms whose connection has stopped working, so the member must connect
// again. A platform that was never connected is not one of them.
export const providersNeedingReconnect = (providers: AdProviderState[]) =>
    providers.filter((entry) => entry.enabled && (entry.status === "expired" || entry.status === "error"));

export default adIntegrationsSlice.reducer;
