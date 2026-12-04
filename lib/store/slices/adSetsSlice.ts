import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type {
  AdSet,
  AdSetAudienceEstimate,
  AdSetBudgetMode,
  AdSetInterestResult,
  AdSetStatus,
  AdSetTargeting,
} from "@/lib/ads/ad-sets";

// Ad sets. Everything here but `publish`, `estimate` and `interests` is the
// organization's own record, so it works with no ad platform connected — which
// is why a failed estimate must never stop a draft from being saved.

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
  message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

export interface AdSetListPage {
  items: AdSet[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
  ageRange: { min: number; max: number; max_is_open_ended: boolean } | null;
  note: string | null;
}

export interface AdSetWriteBody {
  name: string;
  targeting: AdSetTargeting;
  budget_mode: AdSetBudgetMode;
  daily_budget_minor?: number | null;
  lifetime_budget_minor?: number | null;
  start_date: string;
  end_date?: string | null;
}

export const reqToGetAdSets = createAsyncThunk<
  AdSetListPage,
  ThunkArg<{ campaignId?: string; status?: AdSetStatus; page?: number; limit?: number }, AdSetListPage>,
  Rejection
>("adSets/reqToGetAdSets", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adSets, {
        params: {
          ...(data.campaignId ? { campaign_id: data.campaignId } : {}),
          ...(data.status ? { status: data.status } : {}),
          ...(data.page ? { page: data.page } : {}),
          limit: data.limit ?? 25,
        },
      })
    ).data;
    const result: AdSetListPage = {
      items: (body.data ?? []) as AdSet[],
      pagination: body.pagination ?? { total: 0, page: 1, limit: data.limit ?? 25, totalPages: 1 },
      ageRange: body.age_range ?? null,
      note: body.note ?? null,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the ad sets"));
  }
});

export const reqToCreateAdSet = createAsyncThunk<AdSet, ThunkArg<AdSetWriteBody & { campaign_id: string }, AdSet>, Rejection>(
  "adSets/reqToCreateAdSet",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const result = (await Axios.post(apiRoutes.adSets, data)).data.data as AdSet;
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't save the ad set"));
    }
  },
);

export const reqToUpdateAdSet = createAsyncThunk<AdSet, ThunkArg<{ id: string; changes: Partial<AdSetWriteBody> }, AdSet>, Rejection>(
  "adSets/reqToUpdateAdSet",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const result = (await Axios.patch(`${apiRoutes.adSets}/${data.id}`, data.changes)).data.data as AdSet;
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't save your changes"));
    }
  },
);

export const reqToDeleteAdSet = createAsyncThunk<{ id: string }, ThunkArg<{ id: string }, { id: string }>, Rejection>(
  "adSets/reqToDeleteAdSet",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      await Axios.delete(`${apiRoutes.adSets}/${data.id}`);
      onSuccess?.({ id: data.id });
      return { id: data.id };
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't delete the ad set"));
    }
  },
);

export interface AdSetPublishResult {
  ad_set: AdSet;
  published: boolean;
  provider_status: string | null;
  provider_effective_status: string | null;
  activated: boolean;
}

// The one call here that reaches an ad platform. It only answers once the
// platform has confirmed the ad set exists, so the screen must wait for it
// rather than showing "published" and correcting itself afterwards.
export const reqToPublishAdSet = createAsyncThunk<
  AdSetPublishResult,
  ThunkArg<{ id: string; activate: boolean }, AdSetPublishResult>,
  Rejection
>("adSets/reqToPublishAdSet", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.post(`${apiRoutes.adSets}/${data.id}/publish`, { activate: data.activate })).data
      .data as AdSetPublishResult;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "The ad platform didn't confirm it, so nothing was published."));
  }
});

// How many people the chosen targeting could reach. A platform that cannot be
// asked is not an error: the answer carries `available: false` and a reason.
export const reqToEstimateAdAudience = createAsyncThunk<
  AdSetAudienceEstimate,
  ThunkArg<{ campaignId: string; targeting: AdSetTargeting }, AdSetAudienceEstimate>,
  Rejection
>("adSets/reqToEstimateAdAudience", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (
      await Axios.get(apiRoutes.adSetEstimate, {
        params: { campaign_id: data.campaignId, targeting: JSON.stringify(data.targeting) },
      })
    ).data.data as AdSetAudienceEstimate;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't work out an audience size"));
  }
});

export interface AdSetInterestSearch {
  data: AdSetInterestResult[];
  available: boolean;
  unavailable_reason: string | null;
  message: string | null;
  query: string;
}

// Always a live lookup: a platform changes its interest list without notice, and
// an interest that no longer exists is refused at publish time.
export const reqToSearchAdInterests = createAsyncThunk<
  AdSetInterestSearch,
  ThunkArg<{ provider: "meta" | "google"; query: string; accountId?: string }, AdSetInterestSearch>,
  Rejection
>("adSets/reqToSearchAdInterests", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adSetInterests, {
        params: {
          provider: data.provider,
          q: data.query,
          ...(data.accountId ? { account_id: data.accountId } : {}),
        },
      })
    ).data;
    const result: AdSetInterestSearch = {
      data: (body.data ?? []) as AdSetInterestResult[],
      available: body.available === true,
      unavailable_reason: body.unavailable_reason ?? null,
      message: body.message ?? null,
      query: body.query ?? data.query,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't search the ad platform's interests"));
  }
});

interface AdSetsState {
  items: AdSet[];
  pagination: AdSetListPage["pagination"];
  note: string | null;
  isLoading: boolean;
  error: string | null;
  // Which ad set is being saved, published or deleted right now, so only that
  // row's buttons wait.
  savingId: string | null;
  publishingId: string | null;
  deletingId: string | null;
  isSaving: boolean;
  // The estimate panel beside the targeting form.
  estimate: AdSetAudienceEstimate | null;
  estimateLoading: boolean;
  estimateError: string | null;
  interests: AdSetInterestSearch | null;
  interestsLoading: boolean;
}

const initialState: AdSetsState = {
  items: [],
  pagination: { total: 0, page: 1, limit: 25, totalPages: 1 },
  note: null,
  isLoading: false,
  error: null,
  savingId: null,
  publishingId: null,
  deletingId: null,
  isSaving: false,
  estimate: null,
  estimateLoading: false,
  estimateError: null,
  interests: null,
  interestsLoading: false,
};

const adSetsSlice = createSlice({
  name: "adSets",
  initialState,
  reducers: {
    // Closing the form drops the estimate, so the next ad set never opens
    // showing the last one's audience.
    adSetFormClosed: (state) => {
      state.estimate = null;
      state.estimateError = null;
      state.interests = null;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(reqToGetAdSets.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetAdSets.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.items = action.payload.items;
      state.pagination = action.payload.pagination;
      state.note = action.payload.note;
    });
    builder.addCase(reqToGetAdSets.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    for (const thunk of [reqToCreateAdSet, reqToUpdateAdSet]) {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message || "An error occurred";
      });
    }
    builder.addCase(reqToCreateAdSet.fulfilled, (state, action) => {
      state.isSaving = false;
      state.items = [action.payload, ...state.items];
    });
    builder.addCase(reqToUpdateAdSet.fulfilled, (state, action) => {
      state.isSaving = false;
      state.items = state.items.map((item) => (item.id === action.payload.id ? action.payload : item));
    });

    builder.addCase(reqToDeleteAdSet.pending, (state, action) => {
      state.deletingId = action.meta.arg.data.id;
    });
    builder.addCase(reqToDeleteAdSet.fulfilled, (state, action) => {
      state.deletingId = null;
      state.items = state.items.filter((item) => item.id !== action.payload.id);
    });
    builder.addCase(reqToDeleteAdSet.rejected, (state, action) => {
      state.deletingId = null;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToPublishAdSet.pending, (state, action) => {
      state.publishingId = action.meta.arg.data.id;
    });
    builder.addCase(reqToPublishAdSet.fulfilled, (state, action) => {
      state.publishingId = null;
      // Only the ad set the platform confirmed changes, and only to what the
      // API says it now is.
      state.items = state.items.map((item) => (item.id === action.payload.ad_set.id ? action.payload.ad_set : item));
    });
    builder.addCase(reqToPublishAdSet.rejected, (state) => {
      // Nothing is assumed about the ad set: the list is reloaded by the screen,
      // because a refused publish can still have left an error on the record.
      state.publishingId = null;
    });

    builder.addCase(reqToEstimateAdAudience.pending, (state) => {
      state.estimateLoading = true;
      state.estimateError = null;
    });
    builder.addCase(reqToEstimateAdAudience.fulfilled, (state, action) => {
      state.estimateLoading = false;
      state.estimate = action.payload;
    });
    builder.addCase(reqToEstimateAdAudience.rejected, (state, action) => {
      state.estimateLoading = false;
      state.estimate = null;
      state.estimateError = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToSearchAdInterests.pending, (state) => {
      state.interestsLoading = true;
    });
    builder.addCase(reqToSearchAdInterests.fulfilled, (state, action) => {
      state.interestsLoading = false;
      state.interests = action.payload;
    });
    builder.addCase(reqToSearchAdInterests.rejected, (state) => {
      state.interestsLoading = false;
      state.interests = null;
    });
  },
});

export const { adSetFormClosed } = adSetsSlice.actions;
export default adSetsSlice.reducer;
