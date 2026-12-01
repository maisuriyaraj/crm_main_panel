import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type { AdChannelMixResponse, AdKpiResponse, AdPerformanceResponse } from "@/lib/ads/insights";

// The Ad Manager's KPI cards and its two charts. All three read figures the
// hourly sync already stored, so none of them calls an ad platform and all
// three answer whether or not Meta and Google are reachable.
//
// They are kept in their own slice rather than in the connections one because
// they need only `ads.view`, while that slice's overview call also needs the
// organization settings permission — mixing them would tie a figure a marketing
// role may read to a request it may not make.

// One platform, or every connected one at once (the switcher's "All"). WhatsApp
// is not a platform of its own here: Click-to-WhatsApp ads are Meta ads.
export type AdInsightsPlatform = "meta" | "google" | undefined;

export interface AdInsightsQuery {
  // Sent by name when the API knows the preset, else as two days.
  range: string;
  from?: string;
  to?: string;
  platform?: AdInsightsPlatform;
}

interface AdInsightsState {
  kpis: AdKpiResponse | null;
  kpisLoading: boolean;
  kpisError: string | null;
  performance: AdPerformanceResponse | null;
  performanceLoading: boolean;
  performanceError: string | null;
  channelMix: AdChannelMixResponse | null;
  channelMixLoading: boolean;
  channelMixError: string | null;
}

const initialState: AdInsightsState = {
  kpis: null,
  kpisLoading: false,
  kpisError: null,
  performance: null,
  performanceLoading: false,
  performanceError: null,
  channelMix: null,
  channelMixLoading: false,
  channelMixError: null,
};

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
  message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

const paramsFor = (data: AdInsightsQuery) => ({
  range: data.range,
  ...(data.from ? { from: data.from } : {}),
  ...(data.to ? { to: data.to } : {}),
  ...(data.platform ? { platform: data.platform } : {}),
});

export const reqToGetAdKpis = createAsyncThunk<AdKpiResponse, ThunkArg<AdInsightsQuery, AdKpiResponse>, Rejection>(
  "adInsights/reqToGetAdKpis",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const result = (await Axios.get(apiRoutes.adKpis, { params: paramsFor(data) })).data.data as AdKpiResponse;
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't load your campaign figures"));
    }
  },
);

export const reqToGetAdPerformanceChart = createAsyncThunk<
  AdPerformanceResponse,
  ThunkArg<AdInsightsQuery, AdPerformanceResponse>,
  Rejection
>("adInsights/reqToGetAdPerformanceChart", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.get(apiRoutes.adChartPerformance, { params: paramsFor(data) })).data.data as AdPerformanceResponse;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the performance chart"));
  }
});

export const reqToGetAdChannelMix = createAsyncThunk<
  AdChannelMixResponse,
  ThunkArg<AdInsightsQuery, AdChannelMixResponse>,
  Rejection
>("adInsights/reqToGetAdChannelMix", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.get(apiRoutes.adChartChannelMix, { params: paramsFor(data) })).data.data as AdChannelMixResponse;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load the channel mix chart"));
  }
});

const adInsightsSlice = createSlice({
  name: "adInsights",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(reqToGetAdKpis.pending, (state) => {
      state.kpisLoading = true;
      state.kpisError = null;
    });
    builder.addCase(reqToGetAdKpis.fulfilled, (state, action) => {
      state.kpisLoading = false;
      state.kpisError = null;
      state.kpis = action.payload;
    });
    builder.addCase(reqToGetAdKpis.rejected, (state, action) => {
      state.kpisLoading = false;
      state.kpisError = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetAdPerformanceChart.pending, (state) => {
      state.performanceLoading = true;
      state.performanceError = null;
    });
    builder.addCase(reqToGetAdPerformanceChart.fulfilled, (state, action) => {
      state.performanceLoading = false;
      state.performanceError = null;
      state.performance = action.payload;
    });
    builder.addCase(reqToGetAdPerformanceChart.rejected, (state, action) => {
      state.performanceLoading = false;
      state.performanceError = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetAdChannelMix.pending, (state) => {
      state.channelMixLoading = true;
      state.channelMixError = null;
    });
    builder.addCase(reqToGetAdChannelMix.fulfilled, (state, action) => {
      state.channelMixLoading = false;
      state.channelMixError = null;
      state.channelMix = action.payload;
    });
    builder.addCase(reqToGetAdChannelMix.rejected, (state, action) => {
      state.channelMixLoading = false;
      state.channelMixError = action.payload?.message || "An error occurred";
    });
  },
});

export default adInsightsSlice.reducer;
