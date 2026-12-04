import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type {
  AdBudgetShift,
  AdOptimisationMetric,
  AdOptimisationPanel,
  AdOptimisationRunResult,
  AdShiftStatus,
} from "@/lib/ads/optimisation";

// Auto-optimisation. Reading the panel and saving the settings call no ad platform, so
// both work with nothing connected; "Run now" is the one call that reads the platform's
// figures and writes budgets to it, which is why the screen waits for it rather than
// assuming what it did.

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
  message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

export const reqToGetAdOptimisation = createAsyncThunk<
  AdOptimisationPanel,
  ThunkArg<{ campaignId: string }, AdOptimisationPanel>,
  Rejection
>("adOptimisation/reqToGetAdOptimisation", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (
      await Axios.get(apiRoutes.adOptimisation, { params: { campaign_id: data.campaignId } })
    ).data.data as AdOptimisationPanel;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the auto-optimisation settings"));
  }
});

export interface AdOptimisationBody {
  campaign_id: string;
  enabled: boolean;
  metric: AdOptimisationMetric;
  lookback_days: number;
  max_shift_percent: number;
  min_daily_budget_minor: number;
  max_daily_budget_minor: number;
  min_spend_minor: number;
  min_conversions: number;
}

export const reqToSaveAdOptimisation = createAsyncThunk<
  AdOptimisationPanel,
  ThunkArg<AdOptimisationBody, AdOptimisationPanel>,
  Rejection
>("adOptimisation/reqToSaveAdOptimisation", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.put(apiRoutes.adOptimisation, data)).data.data as AdOptimisationPanel;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't save the auto-optimisation settings"));
  }
});

export interface AdBudgetShiftPage {
  items: AdBudgetShift[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
}

export const reqToGetAdBudgetShifts = createAsyncThunk<
  AdBudgetShiftPage,
  ThunkArg<{ campaignId: string; status?: AdShiftStatus; page?: number; limit?: number }, AdBudgetShiftPage>,
  Rejection
>("adOptimisation/reqToGetAdBudgetShifts", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adBudgetShifts, {
        params: {
          campaign_id: data.campaignId,
          ...(data.status ? { status: data.status } : {}),
          ...(data.page ? { page: data.page } : {}),
          limit: data.limit ?? 10,
        },
      })
    ).data;
    const result: AdBudgetShiftPage = {
      items: (body.data ?? []) as AdBudgetShift[],
      pagination: body.pagination ?? { total: 0, page: 1, limit: data.limit ?? 10, totalPages: 1 },
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the budget shift log"));
  }
});

// The one call that reaches an ad platform: it reads each ad set's figures and writes two
// budgets. A run that moved nothing answers normally, with the reason.
export const reqToRunAdOptimisation = createAsyncThunk<
  AdOptimisationRunResult,
  ThunkArg<{ campaignId: string }, AdOptimisationRunResult>,
  Rejection
>("adOptimisation/reqToRunAdOptimisation", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (
      await Axios.post(apiRoutes.adOptimisationRun, { campaign_id: data.campaignId })
    ).data.data as AdOptimisationRunResult;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "The run couldn't be finished"));
  }
});

interface AdOptimisationState {
  panel: AdOptimisationPanel | null;
  isLoading: boolean;
  error: string | null;
  isSaving: boolean;
  isRunning: boolean;
  lastRun: AdOptimisationRunResult | null;
  shifts: AdBudgetShift[];
  shiftsPagination: AdBudgetShiftPage["pagination"];
  shiftsLoading: boolean;
}

const initialState: AdOptimisationState = {
  panel: null,
  isLoading: false,
  error: null,
  isSaving: false,
  isRunning: false,
  lastRun: null,
  shifts: [],
  shiftsPagination: { total: 0, page: 1, limit: 10, totalPages: 1 },
  shiftsLoading: false,
};

const adOptimisationSlice = createSlice({
  name: "adOptimisation",
  initialState,
  reducers: {
    // Moving to another campaign drops the last run's result, so one campaign's outcome
    // is never read as another's.
    adOptimisationCleared: (state) => {
      state.panel = null;
      state.lastRun = null;
      state.shifts = [];
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(reqToGetAdOptimisation.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetAdOptimisation.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.panel = action.payload;
    });
    builder.addCase(reqToGetAdOptimisation.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToSaveAdOptimisation.pending, (state) => {
      state.isSaving = true;
      state.error = null;
    });
    builder.addCase(reqToSaveAdOptimisation.fulfilled, (state, action) => {
      state.isSaving = false;
      state.panel = action.payload;
    });
    builder.addCase(reqToSaveAdOptimisation.rejected, (state, action) => {
      state.isSaving = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToRunAdOptimisation.pending, (state) => {
      state.isRunning = true;
      state.error = null;
    });
    builder.addCase(reqToRunAdOptimisation.fulfilled, (state, action) => {
      state.isRunning = false;
      state.lastRun = action.payload;
      // The answer carries the panel as it now is, so the limits and the last-run line
      // never lag behind what just happened.
      state.panel = action.payload.settings;
    });
    builder.addCase(reqToRunAdOptimisation.rejected, (state, action) => {
      state.isRunning = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetAdBudgetShifts.pending, (state) => {
      state.shiftsLoading = true;
    });
    builder.addCase(reqToGetAdBudgetShifts.fulfilled, (state, action) => {
      state.shiftsLoading = false;
      state.shifts = action.payload.items;
      state.shiftsPagination = action.payload.pagination;
    });
    builder.addCase(reqToGetAdBudgetShifts.rejected, (state, action) => {
      state.shiftsLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });
  },
});

export const { adOptimisationCleared } = adOptimisationSlice.actions;
export default adOptimisationSlice.reducer;
