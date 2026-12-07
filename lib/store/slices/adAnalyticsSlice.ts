import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type {
  AdAttributionResponse,
  AdBreakdownDimension,
  AdBreakdownResponse,
  AdComparisonGroupBy,
  AdComparisonResponse,
} from "@/lib/ads/analytics";

// The Analytics tab's three answers. They are kept apart from the KPI slice
// because they are asked for separately and one failing must not blank the
// others: a breakdown the platform refused is a normal state of this screen,
// and the comparison beside it is still perfectly good.
//
// All three need only `ads.view`. Attribution reports lead counts, but it
// narrows them to whatever leads the caller is allowed to see rather than asking
// for a second permission, so the view is never hidden from somebody entitled to
// it — the figures are simply theirs rather than the whole organization's.

export type AdAnalyticsPlatform = "meta" | "google" | undefined;

// These routes take two explicit days, and refuse any parameter they do not
// know. So there is no preset name to send and no `range` key at all: the
// header's preset is resolved to its two days before it gets here.
export interface AdAnalyticsQuery {
  from: string;
  to: string;
  platform?: AdAnalyticsPlatform;
  // This product's own campaign id, to narrow to a single campaign.
  campaign_id?: string;
}

// The comparison is the one answer that is grouped, and the API does the
// grouping, so which grouping is asked for travels with the request.
export interface AdComparisonQuery extends AdAnalyticsQuery {
  group_by?: AdComparisonGroupBy;
}

// A breakdown is always about one published campaign, because the platform is
// asked about that campaign — so the id is required rather than optional, and
// the platform is implied by the campaign rather than sent.
export interface AdBreakdownQuery {
  from: string;
  to: string;
  campaign_id: string;
  dimension: AdBreakdownDimension;
}

interface AdAnalyticsState {
  comparison: AdComparisonResponse | null;
  comparisonLoading: boolean;
  comparisonError: string | null;
  breakdown: AdBreakdownResponse | null;
  breakdownLoading: boolean;
  breakdownError: string | null;
  attribution: AdAttributionResponse | null;
  attributionLoading: boolean;
  attributionError: string | null;
}

const initialState: AdAnalyticsState = {
  comparison: null,
  comparisonLoading: false,
  comparisonError: null,
  breakdown: null,
  breakdownLoading: false,
  breakdownError: null,
  attribution: null,
  attributionLoading: false,
  attributionError: null,
};

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
  message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

const paramsFor = (data: AdAnalyticsQuery) => ({
  from: data.from,
  to: data.to,
  ...(data.platform ? { platform: data.platform } : {}),
  ...(data.campaign_id ? { campaign_id: data.campaign_id } : {}),
});

// These three answers are not wrapped inside `data`: the API puts the rows in
// `data` and everything that describes them — the range, the totals, the
// platform states, whether a live answer was available — beside it at the top of
// the envelope, the same way the campaigns table does. So the response is read
// from the envelope as a whole rather than from `data` alone, which would throw
// all of that away.
const bodyOf = <T>(response: { data: unknown }): T => {
  const body = { ...(response.data as Record<string, unknown>) };
  // The envelope's own two fields are not part of the answer.
  delete body.message;
  delete body.status;
  return body as unknown as T;
};

export const reqToGetAdComparison = createAsyncThunk<
  AdComparisonResponse,
  ThunkArg<AdComparisonQuery, AdComparisonResponse>,
  Rejection
>("adAnalytics/reqToGetAdComparison", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.adAnalyticsComparison, {
      params: { ...paramsFor(data), ...(data.group_by ? { group_by: data.group_by } : {}) },
    });
    const result = bodyOf<AdComparisonResponse>(response);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the campaign comparison"));
  }
});

export const reqToGetAdBreakdown = createAsyncThunk<
  AdBreakdownResponse,
  ThunkArg<AdBreakdownQuery, AdBreakdownResponse>,
  Rejection
>("adAnalytics/reqToGetAdBreakdown", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.adAnalyticsBreakdown, {
      params: { from: data.from, to: data.to, campaign_id: data.campaign_id, dimension: data.dimension },
    });
    const result = bodyOf<AdBreakdownResponse>(response);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the breakdown"));
  }
});

export const reqToGetAdAttribution = createAsyncThunk<
  AdAttributionResponse,
  ThunkArg<AdAnalyticsQuery, AdAttributionResponse>,
  Rejection
>("adAnalytics/reqToGetAdAttribution", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.adAnalyticsAttribution, { params: paramsFor(data) });
    const result = bodyOf<AdAttributionResponse>(response);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load lead attribution"));
  }
});

const adAnalyticsSlice = createSlice({
  name: "adAnalytics",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(reqToGetAdComparison.pending, (state) => {
      state.comparisonLoading = true;
      state.comparisonError = null;
    });
    builder.addCase(reqToGetAdComparison.fulfilled, (state, action) => {
      state.comparisonLoading = false;
      state.comparisonError = null;
      state.comparison = action.payload;
    });
    builder.addCase(reqToGetAdComparison.rejected, (state, action) => {
      state.comparisonLoading = false;
      state.comparisonError = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetAdBreakdown.pending, (state) => {
      state.breakdownLoading = true;
      state.breakdownError = null;
    });
    builder.addCase(reqToGetAdBreakdown.fulfilled, (state, action) => {
      state.breakdownLoading = false;
      state.breakdownError = null;
      state.breakdown = action.payload;
    });
    builder.addCase(reqToGetAdBreakdown.rejected, (state, action) => {
      state.breakdownLoading = false;
      state.breakdownError = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetAdAttribution.pending, (state) => {
      state.attributionLoading = true;
      state.attributionError = null;
    });
    builder.addCase(reqToGetAdAttribution.fulfilled, (state, action) => {
      state.attributionLoading = false;
      state.attributionError = null;
      state.attribution = action.payload;
    });
    builder.addCase(reqToGetAdAttribution.rejected, (state, action) => {
      state.attributionLoading = false;
      state.attributionError = action.payload?.message || "An error occurred";
    });
  },
});

export default adAnalyticsSlice.reducer;
