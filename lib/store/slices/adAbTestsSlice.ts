import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type { AdTest, AdTestApplyResult, AdTestStatus, AdTestWriteBody } from "@/lib/ads/ab-tests";

// A/B tests. Everything here but `apply` is the organization's own record, so it works
// with no ad platform connected — which is why a card whose figures could not be read
// must still render, with its reason, rather than the list failing.

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
  message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

export interface AdTestListPage {
  items: AdTest[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
  variantLimits: { min: number; max: number } | null;
  confidenceRequired: number | null;
  note: string | null;
}

export const reqToGetAdTests = createAsyncThunk<
  AdTestListPage,
  ThunkArg<{ campaignId?: string; status?: AdTestStatus; page?: number; limit?: number }, AdTestListPage>,
  Rejection
>("adAbTests/reqToGetAdTests", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adTests, {
        params: {
          ...(data.campaignId ? { campaign_id: data.campaignId } : {}),
          ...(data.status ? { status: data.status } : {}),
          ...(data.page ? { page: data.page } : {}),
          limit: data.limit ?? 25,
        },
      })
    ).data;
    const result: AdTestListPage = {
      items: (body.data ?? []) as AdTest[],
      pagination: body.pagination ?? { total: 0, page: 1, limit: data.limit ?? 25, totalPages: 1 },
      variantLimits: body.variant_limits ?? null,
      confidenceRequired: body.confidence_required ?? null,
      note: body.note ?? null,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the A/B tests"));
  }
});

export const reqToCreateAdTest = createAsyncThunk<
  AdTest,
  ThunkArg<AdTestWriteBody & { campaign_id: string }, AdTest>,
  Rejection
>("adAbTests/reqToCreateAdTest", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.post(apiRoutes.adTests, data)).data.data as AdTest;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't save the test"));
  }
});

export const reqToUpdateAdTest = createAsyncThunk<
  AdTest,
  ThunkArg<{ id: string; changes: Partial<AdTestWriteBody> }, AdTest>,
  Rejection
>("adAbTests/reqToUpdateAdTest", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.patch(`${apiRoutes.adTests}/${data.id}`, data.changes)).data.data as AdTest;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't save your changes"));
  }
});

export const reqToDeleteAdTest = createAsyncThunk<{ id: string }, ThunkArg<{ id: string }, { id: string }>, Rejection>(
  "adAbTests/reqToDeleteAdTest",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      await Axios.delete(`${apiRoutes.adTests}/${data.id}`);
      onSuccess?.({ id: data.id });
      return { id: data.id };
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't delete the test"));
    }
  },
);

// Starting and cancelling reach no platform: starting only says the figures count from
// now on, and cancelling leaves every variant's ad set exactly as it was.
export const reqToStartAdTest = createAsyncThunk<AdTest, ThunkArg<{ id: string }, AdTest>, Rejection>(
  "adAbTests/reqToStartAdTest",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const result = (await Axios.post(`${apiRoutes.adTests}/${data.id}/start`, {})).data.data as AdTest;
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't start the test"));
    }
  },
);

export const reqToCancelAdTest = createAsyncThunk<AdTest, ThunkArg<{ id: string }, AdTest>, Rejection>(
  "adAbTests/reqToCancelAdTest",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const result = (await Axios.post(`${apiRoutes.adTests}/${data.id}/cancel`, {})).data.data as AdTest;
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't cancel the test"));
    }
  },
);

// The one call here that reaches an ad platform: it pauses the losing variants' ad sets
// and only answers once the platform has confirmed each one, so the screen must wait for
// it rather than showing them as paused and correcting itself afterwards.
export const reqToApplyAdTestWinner = createAsyncThunk<
  AdTestApplyResult,
  ThunkArg<{ id: string; variantId?: string }, AdTestApplyResult>,
  Rejection
>("adAbTests/reqToApplyAdTestWinner", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (
      await Axios.post(`${apiRoutes.adTests}/${data.id}/apply`, {
        confirm: true,
        ...(data.variantId ? { variant_id: data.variantId } : {}),
      })
    ).data.data as AdTestApplyResult;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "The ad platform didn't confirm it, so nothing was changed."));
  }
});

interface AdAbTestsState {
  items: AdTest[];
  pagination: AdTestListPage["pagination"];
  note: string | null;
  variantLimits: { min: number; max: number } | null;
  confidenceRequired: number | null;
  isLoading: boolean;
  error: string | null;
  isSaving: boolean;
  // Which test is being acted on right now, so only that card's buttons wait.
  startingId: string | null;
  cancellingId: string | null;
  applyingId: string | null;
  deletingId: string | null;
}

const initialState: AdAbTestsState = {
  items: [],
  pagination: { total: 0, page: 1, limit: 25, totalPages: 1 },
  note: null,
  variantLimits: null,
  confidenceRequired: null,
  isLoading: false,
  error: null,
  isSaving: false,
  startingId: null,
  cancellingId: null,
  applyingId: null,
  deletingId: null,
};

// Replaces one card with whatever the API now says it is, and nothing else.
const replace = (state: AdAbTestsState, test: AdTest) => {
  state.items = state.items.map((item) => (item.id === test.id ? test : item));
};

const adAbTestsSlice = createSlice({
  name: "adAbTests",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(reqToGetAdTests.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetAdTests.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.items = action.payload.items;
      state.pagination = action.payload.pagination;
      state.note = action.payload.note;
      state.variantLimits = action.payload.variantLimits;
      state.confidenceRequired = action.payload.confidenceRequired;
    });
    builder.addCase(reqToGetAdTests.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    for (const thunk of [reqToCreateAdTest, reqToUpdateAdTest]) {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message || "An error occurred";
      });
    }
    builder.addCase(reqToCreateAdTest.fulfilled, (state, action) => {
      state.isSaving = false;
      state.items = [action.payload, ...state.items];
    });
    builder.addCase(reqToUpdateAdTest.fulfilled, (state, action) => {
      state.isSaving = false;
      replace(state, action.payload);
    });

    builder.addCase(reqToDeleteAdTest.pending, (state, action) => {
      state.deletingId = action.meta.arg.data.id;
    });
    builder.addCase(reqToDeleteAdTest.fulfilled, (state, action) => {
      state.deletingId = null;
      state.items = state.items.filter((item) => item.id !== action.payload.id);
    });
    builder.addCase(reqToDeleteAdTest.rejected, (state, action) => {
      state.deletingId = null;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToStartAdTest.pending, (state, action) => {
      state.startingId = action.meta.arg.data.id;
    });
    builder.addCase(reqToStartAdTest.fulfilled, (state, action) => {
      state.startingId = null;
      replace(state, action.payload);
    });
    builder.addCase(reqToStartAdTest.rejected, (state, action) => {
      state.startingId = null;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToCancelAdTest.pending, (state, action) => {
      state.cancellingId = action.meta.arg.data.id;
    });
    builder.addCase(reqToCancelAdTest.fulfilled, (state, action) => {
      state.cancellingId = null;
      replace(state, action.payload);
    });
    builder.addCase(reqToCancelAdTest.rejected, (state, action) => {
      state.cancellingId = null;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToApplyAdTestWinner.pending, (state, action) => {
      state.applyingId = action.meta.arg.data.id;
    });
    builder.addCase(reqToApplyAdTestWinner.fulfilled, (state, action) => {
      state.applyingId = null;
      // Only what the API says the test now is. A partial apply is a real outcome and
      // the card shows it as one.
      replace(state, action.payload.test);
    });
    builder.addCase(reqToApplyAdTestWinner.rejected, (state, action) => {
      // Nothing is assumed about the ad sets: a refused apply can still have paused some
      // of them, so the screen reloads rather than guessing.
      state.applyingId = null;
      state.error = action.payload?.message || "An error occurred";
    });
  },
});

export default adAbTestsSlice.reducer;
