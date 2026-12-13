import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import { mapPaginationFromApi, type ListPagination } from "@/lib/lists/types";
import {
  mapScheduleDetailFromApi,
  mapScheduleRefreshFromApi,
  mapScheduleRowFromApi,
  mapScheduleRunHistoryFromApi,
} from "@/lib/invoice-schedules/mappers";
import {
  scheduleErrorMessage,
  type CancelScheduleInput,
  type InvoiceScheduleDetail,
  type InvoiceScheduleInput,
  type InvoiceScheduleRow,
  type ScheduleLinesRefresh,
  type ScheduleRunHistory,
  type ScheduleStatusFilter,
} from "@/lib/invoice-schedules/types";
import type { ThunkArg } from "./leadAttachmentsSlice";

// SRS 7.6 (BI-X1): the recurring billing arrangements an organization sets up against its
// own clients.
//
// Its own slice rather than part of `invoicesSlice`, because an arrangement is not an
// invoice or a stage of one: it exists before any invoice it raises, outlives each of
// them, and has its own list and screen.
//
// **The one thing to be careful about here is refresh-lines.** It answers two things at
// once — the arrangement as it now stands, and line by line what moved — and they are kept
// in separate fields all the way through. A screen that showed the new lines without the
// before/after would be hiding the fact that agreed prices had just been replaced, which
// is the whole reason the server bothers to send the comparison.

const path = (id: string) => `${apiRoutes.invoiceSchedules}/${id}`;

interface InvoiceSchedulesState {
  schedules: InvoiceScheduleRow[];
  pagination: ListPagination | null;
  // The statuses and frequencies the server accepts, read from the list response so one
  // added on the server reaches the filters without a panel change.
  statuses: string[];
  frequencies: string[];
  activeSchedule: InvoiceScheduleDetail | null;
  // What the last refresh answered, kept so the screen can show what moved after the
  // dialog has closed.
  lastRefresh: ScheduleLinesRefresh | null;
  // Cycle-by-cycle history for the schedule currently open. Separate from
  // `activeSchedule` because it is paged on its own and read on its own.
  runHistory: ScheduleRunHistory | null;
  runPagination: ListPagination | null;
  isLoadingRuns: boolean;
  isLoading: boolean;
  isLoadingOne: boolean;
  isSaving: boolean;
  // Separate from `isSaving`: pausing, resuming and cancelling are their own buttons and a
  // save must not grey them.
  isActing: boolean;
  isRefreshing: boolean;
  error: string | null;
}

const initialState: InvoiceSchedulesState = {
  schedules: [],
  pagination: null,
  statuses: [],
  frequencies: [],
  activeSchedule: null,
  lastRefresh: null,
  runHistory: null,
  runPagination: null,
  isLoadingRuns: false,
  isLoading: false,
  isLoadingOne: false,
  isSaving: false,
  isActing: false,
  isRefreshing: false,
  error: null,
};

export interface InvoiceScheduleListQuery {
  page?: number;
  limit?: number;
  status?: ScheduleStatusFilter;
  client_id?: string | number;
  frequency?: string;
}

interface ScheduleListResult {
  schedules: InvoiceScheduleRow[];
  pagination: ListPagination | null;
  statuses: string[];
  frequencies: string[];
}

export const reqToGetInvoiceSchedules = createAsyncThunk<
  ScheduleListResult,
  Partial<ThunkArg<InvoiceScheduleListQuery, ScheduleListResult>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/list", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.invoiceSchedules, { params: data ?? {} });
    const body = response.data ?? {};
    const result: ScheduleListResult = {
      schedules: ((body.data ?? []) as any[]).map(mapScheduleRowFromApi),
      pagination: mapPaginationFromApi(body.pagination),
      statuses: Array.isArray(body.meta?.statuses) ? (body.meta.statuses as string[]) : [],
      frequencies: Array.isArray(body.meta?.frequencies)
        ? (body.meta.frequencies as string[])
        : [],
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't load your recurring schedules"),
    });
  }
});

export const reqToGetInvoiceSchedule = createAsyncThunk<
  InvoiceScheduleDetail,
  Partial<ThunkArg<{ id: string }, InvoiceScheduleDetail>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/get", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(path(String(data?.id)));
    const result = mapScheduleDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't load that recurring schedule"),
    });
  }
});

export const reqToCreateInvoiceSchedule = createAsyncThunk<
  InvoiceScheduleDetail,
  Partial<ThunkArg<InvoiceScheduleInput, InvoiceScheduleDetail>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/create", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.invoiceSchedules, data ?? {});
    const result = mapScheduleDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't save that recurring schedule"),
    });
  }
});

export const reqToUpdateInvoiceSchedule = createAsyncThunk<
  InvoiceScheduleDetail,
  Partial<ThunkArg<{ id: string; values: InvoiceScheduleInput }, InvoiceScheduleDetail>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/update", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.patch(path(String(data?.id)), data?.values ?? {});
    const result = mapScheduleDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't save that recurring schedule"),
    });
  }
});

export const reqToDeleteInvoiceSchedule = createAsyncThunk<
  { id: string },
  Partial<ThunkArg<{ id: string }, { id: string }>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/delete", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    await Axios.delete(path(String(data?.id)));
    const result = { id: String(data?.id) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    // The server refuses one that has already billed and says to cancel instead. Its own
    // message carries the count, so it is shown rather than replaced.
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't delete that recurring schedule"),
    });
  }
});

// ─── Pause, resume, cancel ───────────────────────────────────────────────────

// All three answer the arrangement as it now stands. Resume is worth noting: the next run
// it comes back with is NOT the date it was paused on. The server recomputes from today,
// because a pause is not a decision to bill later for the months nobody wanted billed — so
// a screen must show what came back rather than restoring what it remembered.
export const reqToPauseInvoiceSchedule = createAsyncThunk<
  InvoiceScheduleDetail,
  Partial<ThunkArg<{ id: string }, InvoiceScheduleDetail>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/pause", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/pause`, {});
    const result = mapScheduleDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't pause that schedule"),
    });
  }
});

export const reqToResumeInvoiceSchedule = createAsyncThunk<
  InvoiceScheduleDetail,
  Partial<ThunkArg<{ id: string }, InvoiceScheduleDetail>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/resume", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/resume`, {});
    const result = mapScheduleDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't resume that schedule"),
    });
  }
});

export const reqToCancelInvoiceSchedule = createAsyncThunk<
  InvoiceScheduleDetail,
  Partial<ThunkArg<{ id: string; values: CancelScheduleInput }, InvoiceScheduleDetail>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/cancel", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/cancel`, data?.values ?? {});
    const result = mapScheduleDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't cancel that schedule"),
    });
  }
});

// ─── Take today's catalogue prices ──────────────────────────────────────────

// The one action in billing that deliberately replaces agreed prices, which is why the
// server answers what moved line by line and this keeps it.
export const reqToRefreshInvoiceScheduleLines = createAsyncThunk<
  ScheduleLinesRefresh,
  Partial<ThunkArg<{ id: string }, ScheduleLinesRefresh>>,
  { rejectValue: { message: string } }
>(
  "invoiceSchedules/refreshLines",
  async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
    try {
      const response = await Axios.post(`${path(String(data?.id))}/refresh-lines`, {});
      const result = mapScheduleRefreshFromApi(response.data ?? {});
      onSuccess?.(result);
      return result;
    } catch (error) {
      onFailure?.(error);
      return rejectWithValue({
        message: scheduleErrorMessage(error, "Couldn't update the prices on that schedule"),
      });
    }
  },
);

// One place that puts an updated arrangement back into the list, so an action taken from a
// row leaves the row showing what the server actually answered.
const replaceRow = (state: InvoiceSchedulesState, schedule: InvoiceScheduleDetail) => {
  state.schedules = state.schedules.map((row) => (row.id === schedule.id ? { ...row, ...schedule } : row));
  if (state.activeSchedule?.id === schedule.id) state.activeSchedule = schedule;
};

interface ScheduleRunsResult {
  history: ScheduleRunHistory;
  pagination: ListPagination | null;
}

// What the worker actually did, cycle by cycle. Read separately from the schedule itself:
// it is paged, and a tenant opening a paused arrangement needs the schedule on screen
// without waiting for its whole history.
export const reqToGetScheduleRuns = createAsyncThunk<
  ScheduleRunsResult,
  Partial<ThunkArg<{ id: string; page?: number; limit?: number }, ScheduleRunsResult>>,
  { rejectValue: { message: string } }
>("invoiceSchedules/runs", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(`${path(String(data?.id))}/runs`, {
      params: {
        ...(data?.page ? { page: data.page } : {}),
        ...(data?.limit ? { limit: data.limit } : {}),
      },
    });
    const body = response.data ?? {};
    const result: ScheduleRunsResult = {
      history: mapScheduleRunHistoryFromApi(body),
      pagination: mapPaginationFromApi(body.pagination),
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: scheduleErrorMessage(error, "Couldn't load this schedule's history"),
    });
  }
});

const invoiceSchedulesSlice = createSlice({
  name: "invoiceSchedules",
  initialState,
  reducers: {
    clearActiveSchedule: (state) => {
      state.runHistory = null;
      state.runPagination = null;
      state.activeSchedule = null;
    },
    // Dropped on purpose when a dialog closes: a stale "what moved last time" shown beside
    // this time's lines would be read as this time's answer.
    clearScheduleRefresh: (state) => {
      state.lastRefresh = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(reqToGetInvoiceSchedules.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(reqToGetInvoiceSchedules.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        state.schedules = action.payload.schedules;
        state.pagination = action.payload.pagination;
        if (action.payload.statuses.length) state.statuses = action.payload.statuses;
        if (action.payload.frequencies.length) state.frequencies = action.payload.frequencies;
      })
      .addCase(reqToGetInvoiceSchedules.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message ?? "Couldn't load your recurring schedules";
      })

      .addCase(reqToGetInvoiceSchedule.pending, (state) => {
        state.isLoadingOne = true;
        state.error = null;
      })
      .addCase(reqToGetInvoiceSchedule.fulfilled, (state, action) => {
        state.isLoadingOne = false;
        state.error = null;
        state.activeSchedule = action.payload;
      })
      .addCase(reqToGetInvoiceSchedule.rejected, (state, action) => {
        state.isLoadingOne = false;
        state.error = action.payload?.message ?? "Couldn't load that recurring schedule";
      })

      .addCase(reqToGetScheduleRuns.pending, (state) => {
        state.isLoadingRuns = true;
      })
      .addCase(reqToGetScheduleRuns.fulfilled, (state, action) => {
        state.isLoadingRuns = false;
        state.runHistory = action.payload.history;
        state.runPagination = action.payload.pagination;
      })
      .addCase(reqToGetScheduleRuns.rejected, (state, action) => {
        state.isLoadingRuns = false;
        // Kept out of the page-level `error`, which the schedule itself owns: a history
        // that would not load must not make the arrangement look unreadable.
        state.runHistory = null;
        state.runPagination = null;
        void action;
      })

      .addCase(reqToCreateInvoiceSchedule.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(reqToCreateInvoiceSchedule.fulfilled, (state, action) => {
        state.isSaving = false;
        state.error = null;
        state.activeSchedule = action.payload;
      })
      .addCase(reqToCreateInvoiceSchedule.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message ?? "Couldn't save that recurring schedule";
      })

      .addCase(reqToUpdateInvoiceSchedule.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(reqToUpdateInvoiceSchedule.fulfilled, (state, action) => {
        state.isSaving = false;
        state.error = null;
        replaceRow(state, action.payload);
        state.activeSchedule = action.payload;
      })
      .addCase(reqToUpdateInvoiceSchedule.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message ?? "Couldn't save that recurring schedule";
      })

      .addCase(reqToDeleteInvoiceSchedule.pending, (state) => {
        state.isActing = true;
        state.error = null;
      })
      .addCase(reqToDeleteInvoiceSchedule.fulfilled, (state, action) => {
        state.isActing = false;
        state.error = null;
        state.schedules = state.schedules.filter((row) => row.id !== action.payload.id);
        if (state.activeSchedule?.id === action.payload.id) state.activeSchedule = null;
      })
      .addCase(reqToDeleteInvoiceSchedule.rejected, (state, action) => {
        state.isActing = false;
        state.error = action.payload?.message ?? "Couldn't delete that recurring schedule";
      })

      .addCase(reqToRefreshInvoiceScheduleLines.pending, (state) => {
        state.isRefreshing = true;
        state.error = null;
      })
      .addCase(reqToRefreshInvoiceScheduleLines.fulfilled, (state, action) => {
        state.isRefreshing = false;
        state.error = null;
        state.lastRefresh = action.payload;
        replaceRow(state, action.payload.schedule);
      })
      .addCase(reqToRefreshInvoiceScheduleLines.rejected, (state, action) => {
        state.isRefreshing = false;
        state.error = action.payload?.message ?? "Couldn't update the prices on that schedule";
      });

    // Pause, resume and cancel share one shape: each answers the arrangement as it now
    // stands, and each puts that straight back into the list and the open detail. Written
    // as a loop so the three cannot drift into treating the same answer differently.
    [
      reqToPauseInvoiceSchedule,
      reqToResumeInvoiceSchedule,
      reqToCancelInvoiceSchedule,
    ].forEach((thunk) => {
      builder
        .addCase(thunk.pending, (state) => {
          state.isActing = true;
          state.error = null;
        })
        .addCase(thunk.fulfilled, (state, action) => {
          state.isActing = false;
          state.error = null;
          replaceRow(state, action.payload as InvoiceScheduleDetail);
        })
        .addCase(thunk.rejected, (state, action: any) => {
          state.isActing = false;
          state.error = action.payload?.message ?? "Couldn't change that schedule";
        });
    });
  },
});

export const { clearActiveSchedule, clearScheduleRefresh } = invoiceSchedulesSlice.actions;
export default invoiceSchedulesSlice.reducer;
