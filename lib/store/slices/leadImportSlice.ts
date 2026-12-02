import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  fetchImportStatus,
  importErrorMessage,
  startImport,
  uploadImportFile,
  type ImportJob,
  type ImportPreview,
  type StartImportInput,
} from "@/lib/leads/import";

// The import wizard's three requests. The wizard itself keeps which step it is
// on and the mapping being edited — that is screen state, not shared state —
// while the preview and the running job live here, so reopening the dialog or
// moving away and back does not lose a job that is still running.
interface LeadImportState {
  preview: ImportPreview | null;
  isUploading: boolean;
  uploadError: string | null;

  job: ImportJob | null;
  isStarting: boolean;
  startError: string | null;

  isPolling: boolean;
  statusError: string | null;
}

const initialState: LeadImportState = {
  preview: null,
  isUploading: false,
  uploadError: null,

  job: null,
  isStarting: false,
  startError: null,

  isPolling: false,
  statusError: null,
};

// The one argument every thunk here takes (see .claude/rules/state-management.md).
interface ThunkArg<D, R> {
  data: D;
  onSuccess?: (result: R) => void;
  onFailure?: (error: unknown) => void;
}

export const reqToPreviewLeadImport = createAsyncThunk<
  ImportPreview,
  ThunkArg<{ file: File; onProgress?: (percent: number) => void }, ImportPreview>,
  { rejectValue: { message: string } }
>(
  "leadImport/reqToPreviewLeadImport",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const preview = await uploadImportFile(data.file, data.onProgress);
      onSuccess?.(preview);
      return preview;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: importErrorMessage(error, "That file couldn't be read. Please try again.") });
    }
  }
);

export const reqToStartLeadImport = createAsyncThunk<
  ImportJob,
  ThunkArg<StartImportInput, ImportJob>,
  { rejectValue: { message: string } }
>(
  "leadImport/reqToStartLeadImport",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const job = await startImport(data);
      onSuccess?.(job);
      return job;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: importErrorMessage(error, "The import couldn't be started. Please try again.") });
    }
  }
);

export const reqToGetLeadImportStatus = createAsyncThunk<
  ImportJob,
  ThunkArg<{ jobId: string }, ImportJob>,
  { rejectValue: { message: string } }
>(
  "leadImport/reqToGetLeadImportStatus",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const job = await fetchImportStatus(data.jobId);
      onSuccess?.(job);
      return job;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({ message: importErrorMessage(error, "Couldn't check how the import is going.") });
    }
  }
);

const leadImportSlice = createSlice({
  name: "leadImport",
  initialState,
  reducers: {
    // Starting over: the wizard was closed, or the member chose another file.
    leadImportReset: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(reqToPreviewLeadImport.pending, (state) => {
        state.isUploading = true;
        state.uploadError = null;
        state.preview = null;
        state.job = null;
      })
      .addCase(reqToPreviewLeadImport.fulfilled, (state, action) => {
        state.isUploading = false;
        state.uploadError = null;
        state.preview = action.payload;
      })
      .addCase(reqToPreviewLeadImport.rejected, (state, action) => {
        state.isUploading = false;
        state.uploadError = action.payload?.message ?? "That file couldn't be read.";
      })

      .addCase(reqToStartLeadImport.pending, (state) => {
        state.isStarting = true;
        state.startError = null;
      })
      .addCase(reqToStartLeadImport.fulfilled, (state, action) => {
        state.isStarting = false;
        state.startError = null;
        state.job = action.payload;
      })
      .addCase(reqToStartLeadImport.rejected, (state, action) => {
        state.isStarting = false;
        state.startError = action.payload?.message ?? "The import couldn't be started.";
      })

      .addCase(reqToGetLeadImportStatus.pending, (state) => {
        state.isPolling = true;
        state.statusError = null;
      })
      .addCase(reqToGetLeadImportStatus.fulfilled, (state, action) => {
        state.isPolling = false;
        state.statusError = null;
        state.job = action.payload;
      })
      .addCase(reqToGetLeadImportStatus.rejected, (state, action) => {
        state.isPolling = false;
        state.statusError = action.payload?.message ?? "Couldn't check how the import is going.";
      });
  },
});

export const { leadImportReset } = leadImportSlice.actions;

export default leadImportSlice.reducer;
