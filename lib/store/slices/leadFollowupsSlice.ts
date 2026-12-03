import axios from "axios";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  createFollowup,
  deleteFollowup,
  fetchFollowups,
  updateFollowup,
  type FollowupPayload,
  type LeadFollowup,
} from "@/lib/leads/followups";

// One lead's task list at a time, keyed by the lead it belongs to, so a late
// answer for a lead the member has already closed never shows under another.
interface LeadFollowupsState {
  leadId: string | null;
  items: LeadFollowup[];
  isLoading: boolean;
  error: string | null;
}

const initialState: LeadFollowupsState = {
  leadId: null,
  items: [],
  isLoading: false,
  error: null,
};

// The one argument every thunk here takes (see .claude/rules/state-management.md).
export interface ThunkArg<D, R> {
  data: D;
  onSuccess?: (result: R) => void;
  onFailure?: (error: unknown) => void;
}

const messageOf = (error: unknown, fallback: string) =>
  (axios.isAxiosError(error) && (error.response?.data as { message?: string } | undefined)?.message) || fallback;

export const reqToGetLeadFollowups = createAsyncThunk<
  { leadId: string; items: LeadFollowup[] },
  ThunkArg<{ leadId: string }, LeadFollowup[]>,
  { rejectValue: { message: string } }
>("leadFollowups/reqToGetLeadFollowups", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const items = await fetchFollowups(data.leadId);
    onSuccess?.(items);
    return { leadId: data.leadId, items };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Failed to load follow-ups") });
  }
});

export const reqToCreateLeadFollowup = createAsyncThunk<
  { leadId: string; followup: LeadFollowup },
  ThunkArg<{ leadId: string; payload: FollowupPayload }, LeadFollowup>,
  { rejectValue: { message: string } }
>("leadFollowups/reqToCreateLeadFollowup", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const followup = await createFollowup(data.leadId, data.payload);
    onSuccess?.(followup);
    return { leadId: data.leadId, followup };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Failed to add the follow-up") });
  }
});

export const reqToUpdateLeadFollowup = createAsyncThunk<
  { leadId: string; followup: LeadFollowup },
  ThunkArg<{ leadId: string; followupId: string; payload: FollowupPayload }, LeadFollowup>,
  { rejectValue: { message: string } }
>("leadFollowups/reqToUpdateLeadFollowup", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    const followup = await updateFollowup(data.leadId, data.followupId, data.payload);
    onSuccess?.(followup);
    return { leadId: data.leadId, followup };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Failed to update the follow-up") });
  }
});

export const reqToDeleteLeadFollowup = createAsyncThunk<
  { leadId: string; followupId: string },
  ThunkArg<{ leadId: string; followupId: string }, void>,
  { rejectValue: { message: string } }
>("leadFollowups/reqToDeleteLeadFollowup", async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
  try {
    await deleteFollowup(data.leadId, data.followupId);
    onSuccess?.();
    return { leadId: data.leadId, followupId: data.followupId };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Failed to delete the follow-up") });
  }
});

const leadFollowupsSlice = createSlice({
  name: "leadFollowups",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(reqToGetLeadFollowups.pending, (state, action) => {
        state.isLoading = true;
        state.error = null;
        // Another lead's tasks must not show while this one's load.
        if (state.leadId !== action.meta.arg.data.leadId) {
          state.leadId = action.meta.arg.data.leadId;
          state.items = [];
        }
      })
      .addCase(reqToGetLeadFollowups.fulfilled, (state, action) => {
        if (action.payload.leadId !== state.leadId) return;
        state.isLoading = false;
        state.error = null;
        state.items = action.payload.items;
      })
      .addCase(reqToGetLeadFollowups.rejected, (state, action) => {
        if (action.meta.arg.data.leadId !== state.leadId) return;
        state.isLoading = false;
        state.error = action.payload?.message ?? "Failed to load follow-ups";
      })
      .addCase(reqToCreateLeadFollowup.fulfilled, (state, action) => {
        if (action.payload.leadId !== state.leadId) return;
        state.items = [...state.items, action.payload.followup];
      })
      // The server's own row replaces the one on screen, so a remark it trimmed
      // or a state it refused to change is put right rather than left as the
      // screen guessed it.
      .addCase(reqToUpdateLeadFollowup.fulfilled, (state, action) => {
        if (action.payload.leadId !== state.leadId) return;
        state.items = state.items.map((item) =>
          item.id === action.payload.followup.id ? action.payload.followup : item,
        );
      })
      .addCase(reqToDeleteLeadFollowup.fulfilled, (state, action) => {
        if (action.payload.leadId !== state.leadId) return;
        state.items = state.items.filter((item) => item.id !== action.payload.followupId);
      });
  },
});

export default leadFollowupsSlice.reducer;
