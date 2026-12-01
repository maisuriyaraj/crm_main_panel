import axios from "axios";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  createCreative,
  deleteCreative,
  fetchCreatives,
  fetchCreativeSpecs,
  updateCreative,
  type AdCreative,
  type AdCreativeListResult,
  type AdCreativePlatform,
  type AdCreativeSpecs,
  type AdCreativeType,
  type CreativeCopyFields,
} from "@/lib/ads/creatives";

// Preview links are deliberately not kept here: they expire in minutes, so they
// are asked for when a card is on screen and held in component state only. See
// fetchPreviewUrl in lib/ads/creatives.
interface AdCreativesState {
  items: AdCreative[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
  ctrNote: string;
  isLoading: boolean;
  error: string | null;

  specs: AdCreativeSpecs | null;
  specsLoading: boolean;
  specsError: string | null;

  isSaving: boolean;
  saveError: string | null;
}

const initialState: AdCreativesState = {
  items: [],
  pagination: { total: 0, page: 1, limit: 25, totalPages: 1 },
  ctrNote: "",
  isLoading: false,
  error: null,

  specs: null,
  specsLoading: false,
  specsError: null,

  isSaving: false,
  saveError: null,
};

// The one argument every thunk here takes (see .claude/rules/state-management.md).
export interface ThunkArg<D, R> {
  data: D;
  onSuccess?: (result: R) => void;
  onFailure?: (error: unknown) => void;
}

const messageOf = (error: unknown, fallback: string) =>
  (axios.isAxiosError(error) && (error.response?.data as { message?: string } | undefined)?.message) || fallback;

export const reqToGetAdCreatives = createAsyncThunk<
  AdCreativeListResult,
  Partial<ThunkArg<{ type?: AdCreativeType; page?: number; limit?: number }, AdCreativeListResult>>,
  { rejectValue: { message: string } }
>(
  "adCreatives/reqToGetAdCreatives",
  async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
    try {
      const result = await fetchCreatives(data ?? {});
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: messageOf(error, "Failed to load creatives") });
    }
  }
);

// The platform limits a file is pre-checked against. Loaded once per visit: they
// are a code constant on the API, not tenant data.
export const reqToGetAdCreativeSpecs = createAsyncThunk<
  AdCreativeSpecs,
  Partial<ThunkArg<null, AdCreativeSpecs>>,
  { rejectValue: { message: string } }
>(
  "adCreatives/reqToGetAdCreativeSpecs",
  async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
    try {
      const specs = await fetchCreativeSpecs();
      onSuccess?.(specs);
      return specs;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: messageOf(error, "Failed to load the ad platforms' requirements") });
    }
  }
);

// `data.onProgress(percent)` follows the upload; it is UI state, kept by the caller.
export const reqToCreateAdCreative = createAsyncThunk<
  AdCreative,
  ThunkArg<
    {
      type: AdCreativeType;
      platformTargets: AdCreativePlatform[];
      files: File[];
      copy: CreativeCopyFields;
      onProgress?: (percent: number) => void;
    },
    AdCreative
  >,
  { rejectValue: { message: string } }
>(
  "adCreatives/reqToCreateAdCreative",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const creative = await createCreative(data, data.onProgress);
      onSuccess?.(creative);
      return creative;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: messageOf(error, "Failed to upload the creative") });
    }
  }
);

export const reqToUpdateAdCreative = createAsyncThunk<
  AdCreative,
  ThunkArg<{ id: string; body: CreativeCopyFields }, AdCreative>,
  { rejectValue: { message: string } }
>(
  "adCreatives/reqToUpdateAdCreative",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const creative = await updateCreative(data.id, data.body);
      onSuccess?.(creative);
      return creative;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: messageOf(error, "Failed to save the creative") });
    }
  }
);

export const reqToDeleteAdCreative = createAsyncThunk<
  { id: string },
  ThunkArg<{ id: string }, void>,
  { rejectValue: { message: string } }
>(
  "adCreatives/reqToDeleteAdCreative",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      await deleteCreative(data.id);
      onSuccess?.();
      return { id: data.id };
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: messageOf(error, "Failed to delete the creative") });
    }
  }
);

const adCreativesSlice = createSlice({
  name: "adCreatives",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(reqToGetAdCreatives.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(reqToGetAdCreatives.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        state.items = action.payload.items;
        state.pagination = action.payload.pagination;
        state.ctrNote = action.payload.ctrNote;
      })
      .addCase(reqToGetAdCreatives.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message ?? "Failed to load creatives";
      })
      .addCase(reqToGetAdCreativeSpecs.pending, (state) => {
        state.specsLoading = true;
        state.specsError = null;
      })
      .addCase(reqToGetAdCreativeSpecs.fulfilled, (state, action) => {
        state.specsLoading = false;
        state.specsError = null;
        state.specs = action.payload;
      })
      .addCase(reqToGetAdCreativeSpecs.rejected, (state, action) => {
        state.specsLoading = false;
        state.specsError = action.payload?.message ?? "Failed to load the ad platforms' requirements";
      })
      .addCase(reqToCreateAdCreative.pending, (state) => {
        state.isSaving = true;
        state.saveError = null;
      })
      .addCase(reqToCreateAdCreative.fulfilled, (state, action) => {
        state.isSaving = false;
        state.saveError = null;
        // Newest first, which is how the list is ordered.
        state.items = [action.payload, ...state.items];
        state.pagination = { ...state.pagination, total: state.pagination.total + 1 };
      })
      .addCase(reqToCreateAdCreative.rejected, (state, action) => {
        state.isSaving = false;
        state.saveError = action.payload?.message ?? "Failed to upload the creative";
      })
      .addCase(reqToUpdateAdCreative.pending, (state) => {
        state.isSaving = true;
        state.saveError = null;
      })
      .addCase(reqToUpdateAdCreative.fulfilled, (state, action) => {
        state.isSaving = false;
        state.saveError = null;
        state.items = state.items.map((item) => (item.id === action.payload.id ? action.payload : item));
      })
      .addCase(reqToUpdateAdCreative.rejected, (state, action) => {
        state.isSaving = false;
        state.saveError = action.payload?.message ?? "Failed to save the creative";
      })
      .addCase(reqToDeleteAdCreative.pending, (state) => {
        state.isSaving = true;
        state.saveError = null;
      })
      .addCase(reqToDeleteAdCreative.fulfilled, (state, action) => {
        state.isSaving = false;
        state.saveError = null;
        state.items = state.items.filter((item) => item.id !== action.payload.id);
        state.pagination = { ...state.pagination, total: Math.max(state.pagination.total - 1, 0) };
      })
      .addCase(reqToDeleteAdCreative.rejected, (state, action) => {
        state.isSaving = false;
        state.saveError = action.payload?.message ?? "Failed to delete the creative";
      });
  },
});

export default adCreativesSlice.reducer;
