import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  analyticsErrorMessage,
  fetchLeadAnalytics,
  type LeadAnalyticsQuery,
  type LeadAnalyticsResponse,
} from "@/lib/leads/analytics";

// The Leads Analytics tab's six widgets. One request answers all of them, so there is
// one loading flag and one error here rather than six: the widgets are drawn from one
// set of counts and showing half of them from an older answer would let two charts on
// the same screen disagree.
//
// It is kept in its own slice rather than in the leads one because the leads slice holds
// the list the member is working — a page of rows, its filters and its selection — and
// analytics is a separate read that must not be cleared when the list is refreshed, nor
// clear it.
interface LeadAnalyticsState {
  data: LeadAnalyticsResponse | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: LeadAnalyticsState = {
  data: null,
  isLoading: false,
  error: null,
};

// The one argument every thunk here takes (see .claude/rules/state-management.md).
export interface ThunkArg<D, R> {
  data: D;
  onSuccess?: (result: R) => void;
  onFailure?: (error: unknown) => void;
}

export const reqToGetLeadAnalytics = createAsyncThunk<
  LeadAnalyticsResponse,
  ThunkArg<LeadAnalyticsQuery, LeadAnalyticsResponse>,
  { rejectValue: { message: string } }
>("leadAnalytics/reqToGetLeadAnalytics", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = await fetchLeadAnalytics(data);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: analyticsErrorMessage(error, "Failed to load lead analytics") });
  }
});

const leadAnalyticsSlice = createSlice({
  name: "leadAnalytics",
  initialState,
  reducers: {
    // Switching board or period should not leave the old board's charts on screen under
    // a new heading, so the screen can clear them before it asks again.
    clearLeadAnalytics: (state) => {
      state.data = null;
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(reqToGetLeadAnalytics.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(reqToGetLeadAnalytics.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        state.data = action.payload;
      })
      .addCase(reqToGetLeadAnalytics.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message ?? "Failed to load lead analytics";
      });
  },
});

export const { clearLeadAnalytics } = leadAnalyticsSlice.actions;
export default leadAnalyticsSlice.reducer;
