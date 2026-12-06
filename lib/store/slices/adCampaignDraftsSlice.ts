import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import {
  CAMPAIGN_WIZARD_STEPS,
  type AdProviderKey,
  type CampaignDraft,
  type CampaignDraftListResult,
  type CampaignDraftStatus,
  type CampaignWizardStep,
} from "@/lib/ads/campaign-drafts";

// The Create Campaign wizard's drafts. Nothing here reaches Meta or Google: a
// campaign is built in full as the organization's own record first, and only
// publishing (a later part) writes it to a platform. That is why every step
// saves on its own — a half-filled wizard is a legitimate thing to keep.

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
  message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

const draftPath = (id: string) => `${apiRoutes.adCampaignDraft}/${id}`;

// The fields each step sends. The step is in the path and the API checks only
// that step's fields, so these shapes are kept apart rather than merged into one
// partial campaign object.
export type CampaignStepBody =
  | { objective: string }
  | { name: string }
  | { budget_basis: "daily"; budget_daily_minor: number }
  | { budget_basis: "lifetime"; budget_lifetime_minor: number }
  | { schedule_starts_at: string; schedule_ends_at?: string | null }
  | { ad_set_id: string }
  | { creative_id: string }
  | Record<string, never>;

// What the publish route answers once the platform has described the campaign
// back. `provider_status` is the platform's own word, which is the only status a
// screen may claim after a publish.
export interface CampaignPublishResult {
  message: string | null;
  campaign: CampaignDraft;
  published: boolean;
  provider_status: string | null;
  provider_effective_status: string | null;
  activated: boolean;
}

interface AdCampaignDraftsState {
  // The open drafts, for the "continue a draft" list.
  items: CampaignDraft[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
  note: string | null;
  isLoading: boolean;
  error: string | null;

  // The draft the wizard currently has open.
  current: CampaignDraft | null;
  currentLoading: boolean;
  currentError: string | null;

  isSaving: boolean;
  saveError: string | null;

  // Publishing is kept apart from saving a step: one waits on OrbitOps, the
  // other waits on Meta or Google, and only the second one can spend money.
  isPublishing: boolean;
  publishError: string | null;
}

const initialState: AdCampaignDraftsState = {
  items: [],
  pagination: { total: 0, page: 1, limit: 25, totalPages: 1 },
  note: null,
  isLoading: false,
  error: null,

  current: null,
  currentLoading: false,
  currentError: null,

  isSaving: false,
  saveError: null,

  isPublishing: false,
  publishError: null,
};

export const reqToGetAdCampaignDrafts = createAsyncThunk<
  CampaignDraftListResult,
  ThunkArg<
    { status?: CampaignDraftStatus; provider?: AdProviderKey; page?: number; limit?: number },
    CampaignDraftListResult
  >,
  Rejection
>("adCampaignDrafts/reqToGetAdCampaignDrafts", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adCampaignDrafts, {
        params: {
          ...(data.status ? { status: data.status } : {}),
          ...(data.provider ? { provider: data.provider } : {}),
          ...(data.page ? { page: data.page } : {}),
          limit: data.limit ?? 25,
        },
      })
    ).data;
    const result: CampaignDraftListResult = {
      items: (body.data ?? []) as CampaignDraft[],
      pagination: body.pagination ?? { total: 0, page: 1, limit: data.limit ?? 25, totalPages: 1 },
      steps: (body.steps ?? CAMPAIGN_WIZARD_STEPS) as CampaignWizardStep[],
      note: body.note ?? null,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load your saved drafts"));
  }
});

// Step 1 of the wizard, and the only call that makes a draft exist. The platform
// and the account are fixed from here on: they decide what the campaign bills to.
export const reqToCreateAdCampaignDraft = createAsyncThunk<
  CampaignDraft,
  ThunkArg<{ provider: AdProviderKey; account_id: string }, CampaignDraft>,
  Rejection
>("adCampaignDrafts/reqToCreateAdCampaignDraft", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.post(apiRoutes.adCampaignDraft, data)).data.data as CampaignDraft;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't start a campaign draft"));
  }
});

export const reqToGetAdCampaignDraft = createAsyncThunk<CampaignDraft, ThunkArg<{ id: string }, CampaignDraft>, Rejection>(
  "adCampaignDrafts/reqToGetAdCampaignDraft",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const result = (await Axios.get(draftPath(data.id))).data.data as CampaignDraft;
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't open that draft"));
    }
  },
);

// One step at a time. The API refuses a step whose earlier steps are empty, so
// the screen offers them in order; this call is still the one that decides.
export const reqToSaveAdCampaignDraftStep = createAsyncThunk<
  CampaignDraft,
  ThunkArg<{ id: string; step: CampaignWizardStep; body: CampaignStepBody }, CampaignDraft>,
  Rejection
>("adCampaignDrafts/reqToSaveAdCampaignDraftStep", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.patch(`${draftPath(data.id)}/${data.step}`, data.body)).data.data as CampaignDraft;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't save this step"));
  }
});

// The one call in this slice that reaches Meta or Google, and the heaviest write
// the product makes: it brings a campaign that can spend money into existence.
// `activate` is left out unless asked for, so the campaign is created paused.
//
// There is deliberately no reducer case writing an optimistic result: the screen
// shows nothing new until the platform has confirmed, exactly as the on/off
// switch does.
export const reqToPublishAdCampaignDraft = createAsyncThunk<
  CampaignPublishResult,
  ThunkArg<{ id: string; activate: boolean }, CampaignPublishResult>,
  Rejection
>("adCampaignDrafts/reqToPublishAdCampaignDraft", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (await Axios.post(`${draftPath(data.id)}/publish`, { activate: data.activate })).data;
    const result: CampaignPublishResult = {
      message: body.message ?? null,
      campaign: body.data?.campaign as CampaignDraft,
      published: !!body.data?.published,
      provider_status: body.data?.provider_status ?? null,
      provider_effective_status: body.data?.provider_effective_status ?? null,
      activated: !!body.data?.activated,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "This campaign was not published"));
  }
});

// Only a draft can be discarded. A published campaign could be spending and its
// figures are history, so the API refuses it here.
export const reqToDeleteAdCampaignDraft = createAsyncThunk<
  { id: string },
  ThunkArg<{ id: string }, { id: string }>,
  Rejection
>("adCampaignDrafts/reqToDeleteAdCampaignDraft", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    await Axios.delete(draftPath(data.id));
    onSuccess?.({ id: data.id });
    return { id: data.id };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't discard this draft"));
  }
});

const adCampaignDraftsSlice = createSlice({
  name: "adCampaignDrafts",
  initialState,
  reducers: {
    // Leaving the wizard: the next visit must read the draft again rather than
    // show the last one's half-filled fields.
    clearCurrentCampaignDraft: (state) => {
      state.current = null;
      state.currentError = null;
      state.saveError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(reqToGetAdCampaignDrafts.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(reqToGetAdCampaignDrafts.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        state.items = action.payload.items;
        state.pagination = action.payload.pagination;
        state.note = action.payload.note;
      })
      .addCase(reqToGetAdCampaignDrafts.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToGetAdCampaignDraft.pending, (state) => {
        state.currentLoading = true;
        state.currentError = null;
      })
      .addCase(reqToGetAdCampaignDraft.fulfilled, (state, action) => {
        state.currentLoading = false;
        state.currentError = null;
        state.current = action.payload;
      })
      .addCase(reqToGetAdCampaignDraft.rejected, (state, action) => {
        state.currentLoading = false;
        state.currentError = action.payload?.message ?? null;
      });

    // The three writes share one saving flag: the wizard shows one step at a
    // time, so only one of them can ever be in flight.
    for (const thunk of [reqToCreateAdCampaignDraft, reqToSaveAdCampaignDraftStep]) {
      builder
        .addCase(thunk.pending, (state) => {
          state.isSaving = true;
          state.saveError = null;
        })
        .addCase(thunk.fulfilled, (state, action) => {
          state.isSaving = false;
          state.saveError = null;
          state.current = action.payload;
        })
        .addCase(thunk.rejected, (state, action) => {
          state.isSaving = false;
          state.saveError = action.payload?.message ?? null;
        });
    }

    builder
      .addCase(reqToPublishAdCampaignDraft.pending, (state) => {
        state.isPublishing = true;
        state.publishError = null;
      })
      // Only the platform's own answer is written here. A failure writes no
      // campaign at all: the draft on screen keeps what it had, and the screen
      // re-reads it from the API, because a refused publish changes the stored
      // draft (its reason, and its status) in ways this reducer must not guess.
      .addCase(reqToPublishAdCampaignDraft.fulfilled, (state, action) => {
        state.isPublishing = false;
        state.publishError = null;
        state.current = action.payload.campaign;
        state.items = state.items.filter((item) => item.id !== action.payload.campaign.id);
      })
      .addCase(reqToPublishAdCampaignDraft.rejected, (state, action) => {
        state.isPublishing = false;
        state.publishError = action.payload?.message ?? null;
      });

    builder
      .addCase(reqToDeleteAdCampaignDraft.pending, (state) => {
        state.isSaving = true;
        state.saveError = null;
      })
      .addCase(reqToDeleteAdCampaignDraft.fulfilled, (state, action) => {
        state.isSaving = false;
        state.saveError = null;
        state.items = state.items.filter((item) => item.id !== action.payload.id);
        if (state.current?.id === action.payload.id) state.current = null;
      })
      .addCase(reqToDeleteAdCampaignDraft.rejected, (state, action) => {
        state.isSaving = false;
        state.saveError = action.payload?.message ?? null;
      });
  },
});

export const { clearCurrentCampaignDraft } = adCampaignDraftsSlice.actions;
export default adCampaignDraftsSlice.reducer;
