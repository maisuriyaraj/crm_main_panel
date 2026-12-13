import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import { mapBillingReportsFromApi } from "@/lib/billing-reports/mappers";
import {
  billingReportErrorMessage,
  type BillingReportsQuery,
  type BillingReportsResponse,
} from "@/lib/billing-reports/types";
import type { ThunkArg } from "./leadAttachmentsSlice";

// SRS 7.9 (BI-R1 to BI-R3): the billing reports over the invoices the organization sends
// its own clients.
//
// One thunk for every report rather than one per report, because the API answers them
// together: they share the period and most of the underlying invoices, and reading them
// in one request is what makes the figures agree with each other. Asking for revenue and
// the collection rate separately could show two different answers if an invoice were paid
// in between.
//
// The export is NOT a thunk. It downloads a file through the browser rather than putting
// anything in the store, so it goes through `lib/billing-reports/export.ts`, the same way
// the list exports do.

interface BillingReportsState {
  reports: BillingReportsResponse | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: BillingReportsState = {
  reports: null,
  isLoading: false,
  error: null,
};

// `reports` goes on the wire as one comma-separated value rather than a repeated
// parameter: the API accepts either, and one value keeps the URL readable in a log.
const paramsFor = (query: BillingReportsQuery) => ({
  ...(query.from ? { from: query.from } : {}),
  ...(query.to ? { to: query.to } : {}),
  ...(query.granularity ? { granularity: query.granularity } : {}),
  ...(query.reports && query.reports.length ? { reports: query.reports.join(",") } : {}),
});

export const reqToGetBillingReports = createAsyncThunk<
  BillingReportsResponse,
  Partial<ThunkArg<BillingReportsQuery, BillingReportsResponse>>,
  { rejectValue: { message: string } }
>("billingReports/get", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingReports, { params: paramsFor(data ?? {}) });
    const result = mapBillingReportsFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: billingReportErrorMessage(error) });
  }
});

const billingReportsSlice = createSlice({
  name: "billingReports",
  initialState,
  reducers: {
    clearBillingReportsError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(reqToGetBillingReports.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(reqToGetBillingReports.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        state.reports = action.payload;
      })
      .addCase(reqToGetBillingReports.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message ?? "Couldn't load your reports";
        // The last good answer is kept on screen behind the error rather than being
        // wiped: a failed refresh should not blank a report somebody is reading.
      });
  },
});

export const { clearBillingReportsError } = billingReportsSlice.actions;
export default billingReportsSlice.reducer;
