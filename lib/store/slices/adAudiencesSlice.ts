import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type {
  AdAudience,
  AdAudienceStatus,
  AdAudienceType,
  AdAudienceTypeOption,
  AdAudienceUploadPreview,
  AdCrmAudiencePreview,
  AdTrackingCheckResult,
  AdTrackingProvider,
  AdTrackingSource,
} from "@/lib/ads/audiences";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import type { AdSetTargeting } from "@/lib/ads/ad-sets";

// Saved audiences and tracking sources (SRS 6.8).
//
// Everything here but the tracking-source check reaches no ad platform in the
// request: creating an audience queues the building, which is why the list comes
// back with the audience marked Building rather than with a size.

type ThunkArg<D, R> = { data: D; onSuccess?: (result: R) => void; onFailure?: (error: unknown) => void };
type Rejection = { rejectValue: { message: string } };

const rejectMessage = (error: unknown, fallback: string) => ({
  message: (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback,
});

export interface AdAudienceListPage {
  items: AdAudience[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
  types: AdAudienceTypeOption[];
  privacyNote: string | null;
}

// One body for all five kinds, with only the fields that kind needs filled in.
// The API refuses a kind without its own field, so a half-filled form cannot
// create a half-built audience.
export interface AdAudienceCreateBody {
  name: string;
  type: AdAudienceType;
  provider: AdProvider;
  targeting?: AdSetTargeting;
  source?: { saved_view_id?: string; filters?: Record<string, string> };
  upload_id?: string;
  source_audience_id?: string;
  retargeting?: { event: string; window_days: number; tracking_source_id?: string };
}

export const reqToGetAdAudiences = createAsyncThunk<
  AdAudienceListPage,
  ThunkArg<
    { type?: AdAudienceType; status?: AdAudienceStatus; provider?: AdProvider; page?: number; limit?: number },
    AdAudienceListPage
  >,
  Rejection
>("adAudiences/reqToGetAdAudiences", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adAudiences, {
        params: {
          ...(data.type ? { type: data.type } : {}),
          ...(data.status ? { status: data.status } : {}),
          ...(data.provider ? { provider: data.provider } : {}),
          ...(data.page ? { page: data.page } : {}),
          limit: data.limit ?? 25,
        },
      })
    ).data;
    const result: AdAudienceListPage = {
      items: (body.data ?? []) as AdAudience[],
      pagination: body.pagination ?? { total: 0, page: 1, limit: data.limit ?? 25, totalPages: 1 },
      types: (body.types ?? []) as AdAudienceTypeOption[],
      privacyNote: body.privacy_note ?? null,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load your audiences"));
  }
});

export const reqToCreateAdAudience = createAsyncThunk<
  AdAudience,
  ThunkArg<AdAudienceCreateBody, AdAudience>,
  Rejection
>("adAudiences/reqToCreateAdAudience", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.post(apiRoutes.adAudiences, data)).data.data as AdAudience;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't save the audience"));
  }
});

export const reqToDeleteAdAudience = createAsyncThunk<
  { id: string; message: string },
  ThunkArg<{ id: string }, { id: string; message: string }>,
  Rejection
>("adAudiences/reqToDeleteAdAudience", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (await Axios.delete(`${apiRoutes.adAudiences}/${data.id}`)).data;
    // The API says whether the audience was left at the platform, which is the
    // part a person needs to hear, so its own sentence is passed through.
    const result = { id: data.id, message: body.message ?? "Audience removed" };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't remove the audience"));
  }
});

export const reqToResyncAdAudience = createAsyncThunk<AdAudience, ThunkArg<{ id: string }, AdAudience>, Rejection>(
  "adAudiences/reqToResyncAdAudience",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const result = (await Axios.post(`${apiRoutes.adAudiences}/${data.id}/resync`)).data.data as AdAudience;
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue(rejectMessage(error, "Couldn't sync the audience"));
    }
  },
);

// How many of the member's own leads a CRM audience would hold, before anything
// is created. The API counts it under their record scope, so the number here is
// the number that would be sent.
export const reqToPreviewCrmAudience = createAsyncThunk<
  AdCrmAudiencePreview,
  ThunkArg<{ savedViewId?: string; filters?: Record<string, string> }, AdCrmAudiencePreview>,
  Rejection
>("adAudiences/reqToPreviewCrmAudience", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adAudienceCrmPreview, {
        params: {
          ...(data.savedViewId ? { saved_view_id: data.savedViewId } : {}),
          ...(data.filters ? { filters: JSON.stringify(data.filters) } : {}),
        },
      })
    ).data.data as AdCrmAudiencePreview;
    onSuccess?.(body);
    return body;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't work out how many leads that would be"));
  }
});

// Step one of the upload wizard. The file goes up once; the API reads it, hashes
// it in memory and throws the file away before answering, so what comes back is
// a row count and the columns it found — never the contents.
export const reqToPreviewAudienceUpload = createAsyncThunk<
  AdAudienceUploadPreview,
  ThunkArg<{ file: File }, AdAudienceUploadPreview>,
  Rejection
>("adAudiences/reqToPreviewAudienceUpload", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const form = new FormData();
    form.append("file", data.file);
    const body = (await Axios.post(apiRoutes.adAudienceUploadPreview, form)).data.data as AdAudienceUploadPreview;
    onSuccess?.(body);
    return body;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't read that file"));
  }
});

// ─── Tracking sources (AD-AU3) ──────────────────────────────────────────────

export interface AdTrackingSourceList {
  items: AdTrackingSource[];
  providers: { value: AdTrackingProvider; label: string; can_check: boolean }[];
  note: string | null;
}

export const reqToGetAdTrackingSources = createAsyncThunk<
  AdTrackingSourceList,
  ThunkArg<null | { provider?: AdTrackingProvider }, AdTrackingSourceList>,
  Rejection
>("adAudiences/reqToGetAdTrackingSources", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const body = (
      await Axios.get(apiRoutes.adTrackingSources, {
        params: data?.provider ? { provider: data.provider } : {},
      })
    ).data;
    const result: AdTrackingSourceList = {
      items: (body.data ?? []) as AdTrackingSource[],
      providers: body.providers ?? [],
      note: body.note ?? null,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't load your tracking sources"));
  }
});

export const reqToAddAdTrackingSource = createAsyncThunk<
  AdTrackingSource,
  ThunkArg<{ provider: AdTrackingProvider; external_pixel_id: string; events_tracked?: string[] }, AdTrackingSource>,
  Rejection
>("adAudiences/reqToAddAdTrackingSource", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.post(apiRoutes.adTrackingSources, data)).data.data as AdTrackingSource;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't add that tracking source"));
  }
});

export const reqToDeleteAdTrackingSource = createAsyncThunk<
  { id: string },
  ThunkArg<{ id: string }, { id: string }>,
  Rejection
>("adAudiences/reqToDeleteAdTrackingSource", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    await Axios.delete(`${apiRoutes.adTrackingSources}/${data.id}`);
    onSuccess?.({ id: data.id });
    return { id: data.id };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't remove that tracking source"));
  }
});

// The one tracking call that reaches a platform. A platform that can't be asked
// is part of the answer, not a failure: `checked` is false and the API says why,
// and the stored status is deliberately left as it was.
export const reqToCheckAdTrackingSource = createAsyncThunk<
  AdTrackingCheckResult,
  ThunkArg<{ id: string }, AdTrackingCheckResult>,
  Rejection
>("adAudiences/reqToCheckAdTrackingSource", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const result = (await Axios.post(`${apiRoutes.adTrackingSources}/${data.id}/check`)).data
      .data as AdTrackingCheckResult;
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue(rejectMessage(error, "Couldn't check that tracking source"));
  }
});

interface AdAudiencesState {
  items: AdAudience[];
  pagination: AdAudienceListPage["pagination"];
  types: AdAudienceTypeOption[];
  privacyNote: string | null;
  isLoading: boolean;
  error: string | null;
  isSaving: boolean;
  // Which audience is busy right now, so only that row's buttons wait.
  deletingId: string | null;
  resyncingId: string | null;
  // The CRM count beside the saved-view picker.
  crmPreview: AdCrmAudiencePreview | null;
  crmPreviewLoading: boolean;
  crmPreviewError: string | null;
  // The upload wizard's one piece of state between its two steps.
  upload: AdAudienceUploadPreview | null;
  uploadLoading: boolean;
  uploadError: string | null;
  // Tracking sources.
  trackingSources: AdTrackingSource[];
  trackingProviders: AdTrackingSourceList["providers"];
  trackingNote: string | null;
  trackingLoading: boolean;
  trackingError: string | null;
  trackingSaving: boolean;
  trackingCheckingId: string | null;
  trackingDeletingId: string | null;
}

const initialState: AdAudiencesState = {
  items: [],
  pagination: { total: 0, page: 1, limit: 25, totalPages: 1 },
  types: [],
  privacyNote: null,
  isLoading: false,
  error: null,
  isSaving: false,
  deletingId: null,
  resyncingId: null,
  crmPreview: null,
  crmPreviewLoading: false,
  crmPreviewError: null,
  upload: null,
  uploadLoading: false,
  uploadError: null,
  trackingSources: [],
  trackingProviders: [],
  trackingNote: null,
  trackingLoading: false,
  trackingError: null,
  trackingSaving: false,
  trackingCheckingId: null,
  trackingDeletingId: null,
};

const adAudiencesSlice = createSlice({
  name: "adAudiences",
  initialState,
  reducers: {
    // Closing the dialog drops the count and the upload parcel, so the next
    // audience never opens showing the last one's figures — and so a hashed
    // upload nobody confirmed is not kept in the page either.
    audienceDialogClosed: (state) => {
      state.crmPreview = null;
      state.crmPreviewError = null;
      state.upload = null;
      state.uploadError = null;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(reqToGetAdAudiences.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetAdAudiences.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.items = action.payload.items;
      state.pagination = action.payload.pagination;
      state.types = action.payload.types;
      state.privacyNote = action.payload.privacyNote;
    });
    builder.addCase(reqToGetAdAudiences.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message ?? null;
    });

    builder.addCase(reqToCreateAdAudience.pending, (state) => {
      state.isSaving = true;
      state.error = null;
    });
    builder.addCase(reqToCreateAdAudience.fulfilled, (state) => {
      state.isSaving = false;
      state.error = null;
      // The upload parcel has been used, so it is dropped here too.
      state.upload = null;
    });
    builder.addCase(reqToCreateAdAudience.rejected, (state, action) => {
      state.isSaving = false;
      state.error = action.payload?.message ?? null;
    });

    builder.addCase(reqToDeleteAdAudience.pending, (state, action) => {
      state.deletingId = action.meta.arg.data.id;
      state.error = null;
    });
    builder.addCase(reqToDeleteAdAudience.fulfilled, (state, action) => {
      state.deletingId = null;
      state.items = state.items.filter((item) => item.id !== action.payload.id);
    });
    builder.addCase(reqToDeleteAdAudience.rejected, (state, action) => {
      state.deletingId = null;
      state.error = action.payload?.message ?? null;
    });

    builder.addCase(reqToResyncAdAudience.pending, (state, action) => {
      state.resyncingId = action.meta.arg.data.id;
      state.error = null;
    });
    builder.addCase(reqToResyncAdAudience.fulfilled, (state, action) => {
      state.resyncingId = null;
      state.items = state.items.map((item) => (item.id === action.payload.id ? action.payload : item));
    });
    builder.addCase(reqToResyncAdAudience.rejected, (state, action) => {
      state.resyncingId = null;
      state.error = action.payload?.message ?? null;
    });

    builder.addCase(reqToPreviewCrmAudience.pending, (state) => {
      state.crmPreviewLoading = true;
      state.crmPreviewError = null;
    });
    builder.addCase(reqToPreviewCrmAudience.fulfilled, (state, action) => {
      state.crmPreviewLoading = false;
      state.crmPreviewError = null;
      state.crmPreview = action.payload;
    });
    builder.addCase(reqToPreviewCrmAudience.rejected, (state, action) => {
      state.crmPreviewLoading = false;
      state.crmPreview = null;
      state.crmPreviewError = action.payload?.message ?? null;
    });

    builder.addCase(reqToPreviewAudienceUpload.pending, (state) => {
      state.uploadLoading = true;
      state.uploadError = null;
    });
    builder.addCase(reqToPreviewAudienceUpload.fulfilled, (state, action) => {
      state.uploadLoading = false;
      state.uploadError = null;
      state.upload = action.payload;
    });
    builder.addCase(reqToPreviewAudienceUpload.rejected, (state, action) => {
      state.uploadLoading = false;
      state.upload = null;
      state.uploadError = action.payload?.message ?? null;
    });

    builder.addCase(reqToGetAdTrackingSources.pending, (state) => {
      state.trackingLoading = true;
      state.trackingError = null;
    });
    builder.addCase(reqToGetAdTrackingSources.fulfilled, (state, action) => {
      state.trackingLoading = false;
      state.trackingError = null;
      state.trackingSources = action.payload.items;
      state.trackingProviders = action.payload.providers;
      state.trackingNote = action.payload.note;
    });
    builder.addCase(reqToGetAdTrackingSources.rejected, (state, action) => {
      state.trackingLoading = false;
      state.trackingError = action.payload?.message ?? null;
    });

    builder.addCase(reqToAddAdTrackingSource.pending, (state) => {
      state.trackingSaving = true;
      state.trackingError = null;
    });
    builder.addCase(reqToAddAdTrackingSource.fulfilled, (state, action) => {
      state.trackingSaving = false;
      state.trackingSources = [action.payload, ...state.trackingSources];
    });
    builder.addCase(reqToAddAdTrackingSource.rejected, (state, action) => {
      state.trackingSaving = false;
      state.trackingError = action.payload?.message ?? null;
    });

    builder.addCase(reqToDeleteAdTrackingSource.pending, (state, action) => {
      state.trackingDeletingId = action.meta.arg.data.id;
      state.trackingError = null;
    });
    builder.addCase(reqToDeleteAdTrackingSource.fulfilled, (state, action) => {
      state.trackingDeletingId = null;
      state.trackingSources = state.trackingSources.filter((item) => item.id !== action.payload.id);
    });
    builder.addCase(reqToDeleteAdTrackingSource.rejected, (state, action) => {
      state.trackingDeletingId = null;
      state.trackingError = action.payload?.message ?? null;
    });

    builder.addCase(reqToCheckAdTrackingSource.pending, (state, action) => {
      state.trackingCheckingId = action.meta.arg.data.id;
      state.trackingError = null;
    });
    builder.addCase(reqToCheckAdTrackingSource.fulfilled, (state, action) => {
      state.trackingCheckingId = null;
      // The row is replaced either way: a check that couldn't be made still
      // answers with the source as it stands, so the screen stays in step.
      state.trackingSources = state.trackingSources.map((item) =>
        item.id === action.payload.tracking_source.id ? action.payload.tracking_source : item,
      );
    });
    builder.addCase(reqToCheckAdTrackingSource.rejected, (state, action) => {
      state.trackingCheckingId = null;
      state.trackingError = action.payload?.message ?? null;
    });
  },
});

export const { audienceDialogClosed } = adAudiencesSlice.actions;
export default adAudiencesSlice.reducer;
