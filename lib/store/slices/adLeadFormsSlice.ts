import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type { LeadFormMapping, LeadFormsPage } from "@/lib/ads/lead-forms";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";

// The lead forms on each connected Meta and Google account, and how each form's
// questions answer lead fields.
//
// Kept apart from the ad connections slice because the two answer different questions
// and reload at different times: a page may know its connections and still be waiting
// for its forms, which is a call to the ad platform and the slowest thing on the screen.
//
// No page access token ever reaches the browser: the API never sends one.

interface AdLeadFormsState {
    // Keyed by provider, because the screen shows Meta and Google side by side and
    // either can be loading, stale or unreadable on its own.
    pages: Partial<Record<AdProvider, LeadFormsPage>>;
    loading: AdProvider | null;
    // Which provider's forms have been asked for at least once, so a provider with no
    // forms can be told apart from one that has not been read yet.
    loaded: Partial<Record<AdProvider, boolean>>;
    errors: Partial<Record<AdProvider, string | null>>;
    // The form whose mapping is being saved, started or stopped, so one row's spinner
    // never freezes the rest of the list.
    saving: string | null;
}

const initialState: AdLeadFormsState = {
    pages: {},
    loading: null,
    loaded: {},
    errors: {},
    saving: null,
};

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
    message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

const formsUrl = (provider: AdProvider) => `${apiRoutes.adLeadForms}/${provider}/lead-forms`;
const formUrl = (provider: AdProvider, formId: string, tail: string) =>
    `${formsUrl(provider)}/${encodeURIComponent(formId)}/${tail}`;

// This one calls Meta or Google, so it can take a few seconds and can answer a state
// rather than an error: "not configured", "not connected", "connect again". Those come
// back inside the page, not as a failure.
export const reqToGetAdLeadForms = createAsyncThunk<
    LeadFormsPage,
    ThunkArg<{ provider: AdProvider }, LeadFormsPage>,
    Rejection
>(
    "adLeadForms/reqToGetAdLeadForms",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.get(formsUrl(data.provider))).data.data as LeadFormsPage;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't read your lead forms"));
        }
    },
);

export interface SaveLeadFormMappingData {
    provider: AdProvider;
    formId: string;
    fieldMapping: Record<string, string>;
    questions?: Array<{ key: string; label: string | null; type: string | null }>;
    formName?: string | null;
    pageId?: string | null;
    pageName?: string | null;
    accountId?: string | null;
    active?: boolean;
}

// Creating and changing a mapping are the same call: the screen edits one form's
// mapping and never holds two.
export const reqToSaveAdLeadFormMapping = createAsyncThunk<
    LeadFormMapping,
    ThunkArg<SaveLeadFormMappingData, LeadFormMapping>,
    Rejection
>(
    "adLeadForms/reqToSaveAdLeadFormMapping",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.post(formUrl(data.provider, data.formId, "mapping"), {
                field_mapping: data.fieldMapping,
                ...(data.questions ? { questions: data.questions } : {}),
                ...(data.formName !== undefined ? { external_form_name: data.formName } : {}),
                ...(data.pageId !== undefined ? { external_page_id: data.pageId } : {}),
                ...(data.pageName !== undefined ? { external_page_name: data.pageName } : {}),
                ...(data.accountId !== undefined ? { external_account_id: data.accountId } : {}),
                ...(data.active !== undefined ? { active: data.active } : {}),
            })).data.data as LeadFormMapping;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't save the mapping"));
        }
    },
);

// Start or stop watching a mapped form. The mapping is kept either way.
export const reqToSetAdLeadFormWatch = createAsyncThunk<
    LeadFormMapping,
    ThunkArg<{ provider: AdProvider; formId: string; active: boolean }, LeadFormMapping>,
    Rejection
>(
    "adLeadForms/reqToSetAdLeadFormWatch",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.put(formUrl(data.provider, data.formId, "watch"), { active: data.active })).data.data as LeadFormMapping;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't change whether this form is watched"));
        }
    },
);

export const reqToRemoveAdLeadFormMapping = createAsyncThunk<
    { provider: AdProvider; external_form_id: string },
    ThunkArg<{ provider: AdProvider; formId: string }, { provider: AdProvider; external_form_id: string }>,
    Rejection
>(
    "adLeadForms/reqToRemoveAdLeadFormMapping",
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
        try {
            const result = (await Axios.delete(formUrl(data.provider, data.formId, "mapping"))).data.data;
            onSuccess?.(result);
            return result;
        } catch (error) {
            onFailure?.(error);
            return rejectWithValue(rejectMessage(error, "Couldn't stop watching this form"));
        }
    },
);

// One form's row rewritten from what the API just confirmed, rather than the whole page
// re-read: the list is a call to the ad platform, and a toggle must not cost one.
const applyMapping = (state: AdLeadFormsState, provider: AdProvider, mapping: LeadFormMapping) => {
    const page = state.pages[provider];
    if (!page) return;
    page.forms = page.forms.map((form) =>
        form.external_form_id === mapping.external_form_id
            ? { ...form, mapping, watch_state: mapping.active ? "watching" : "paused" }
            : form,
    );
    const existing = page.mapped.findIndex((entry) => entry.external_form_id === mapping.external_form_id);
    if (existing >= 0) page.mapped[existing] = mapping;
    else page.mapped = [...page.mapped, mapping];
};

const adLeadFormsSlice = createSlice({
    name: "adLeadForms",
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder.addCase(reqToGetAdLeadForms.pending, (state, action) => {
            state.loading = action.meta.arg.data.provider;
            state.errors[action.meta.arg.data.provider] = null;
        });
        builder.addCase(reqToGetAdLeadForms.fulfilled, (state, action) => {
            state.loading = null;
            const provider = action.meta.arg.data.provider;
            state.pages[provider] = action.payload;
            state.loaded[provider] = true;
            state.errors[provider] = null;
        });
        builder.addCase(reqToGetAdLeadForms.rejected, (state, action) => {
            state.loading = null;
            state.errors[action.meta.arg.data.provider] = action.payload?.message || "An error occurred";
        });

        for (const thunk of [reqToSaveAdLeadFormMapping, reqToSetAdLeadFormWatch, reqToRemoveAdLeadFormMapping]) {
            builder.addCase(thunk.pending, (state, action) => {
                state.saving = action.meta.arg.data.formId;
            });
            builder.addCase(thunk.rejected, (state) => {
                // Nothing changed on the API side, so nothing changes here: the screen
                // shows the reason and the row stays as it was.
                state.saving = null;
            });
        }

        for (const thunk of [reqToSaveAdLeadFormMapping, reqToSetAdLeadFormWatch]) {
            builder.addCase(thunk.fulfilled, (state, action) => {
                state.saving = null;
                applyMapping(state, action.meta.arg.data.provider, action.payload);
            });
        }

        builder.addCase(reqToRemoveAdLeadFormMapping.fulfilled, (state, action) => {
            state.saving = null;
            const { provider, formId } = action.meta.arg.data;
            const page = state.pages[provider];
            if (!page) return;
            // A form that only existed in this list because it had a mapping goes with
            // it; one the platform still offers stays, back to "not mapped yet".
            page.forms = page.forms
                .filter((form) => !(form.external_form_id === formId && form.missing_at_provider))
                .map((form) =>
                    form.external_form_id === formId ? { ...form, mapping: null, watch_state: "not_mapped" } : form,
                );
            page.mapped = page.mapped.filter((entry) => entry.external_form_id !== formId);
        });
    },
});

export default adLeadFormsSlice.reducer;
