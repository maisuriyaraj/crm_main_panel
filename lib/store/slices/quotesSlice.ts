import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import { mapPaginationFromApi, type ListPagination } from "@/lib/lists/types";
import {
  mapQuoteConversionFromApi,
  mapQuoteDetailFromApi,
  mapQuoteRowFromApi,
} from "@/lib/quotes/mappers";
import {
  quoteErrorMessage,
  type AcceptQuoteInput,
  type ConvertQuoteInput,
  type QuoteConversion,
  type QuoteDetail,
  type QuoteInput,
  type QuoteRow,
  type QuoteStatusFilter,
  type RejectQuoteInput,
  type SendQuoteInput,
} from "@/lib/quotes/types";
import type { ThunkArg } from "./leadAttachmentsSlice";

// SRS 7.5 (BI-X5): the quotes an organization sends its own clients.
//
// Its own slice rather than part of `invoicesSlice`, because a quote is its own document
// with its own list, its own QTE number series and its own screen. Most quotes never
// become invoices, so a quote is not a stage of one.
//
// **The one thing to be careful about here is convert.** It answers two documents at
// once — the quote, now converted, and the brand-new invoice — plus a non-blocking note
// about the total having moved. They are kept in separate fields all the way through
// (see `mapQuoteConversionFromApi`), because a screen that read the quote's total where
// it meant the invoice's would show a stale figure and nobody would see the difference.

const path = (id: string) => `${apiRoutes.quotes}/${id}`;

interface QuotesState {
  quotes: QuoteRow[];
  pagination: ListPagination | null;
  // The statuses the server accepts, read from the list response so a status added on the
  // server reaches the filter without a panel change.
  statuses: string[];
  activeQuote: QuoteDetail | null;
  // What the last convert answered, kept so the screen can show the invoice it made and
  // the figures that moved after the dialog has closed.
  lastConversion: QuoteConversion | null;
  isLoading: boolean;
  isLoadingOne: boolean;
  isSaving: boolean;
  // Separate from `isSaving`: sending, accepting and converting are their own buttons and
  // a save must not grey them.
  isActing: boolean;
  isConverting: boolean;
  error: string | null;
}

const initialState: QuotesState = {
  quotes: [],
  pagination: null,
  statuses: [],
  activeQuote: null,
  lastConversion: null,
  isLoading: false,
  isLoadingOne: false,
  isSaving: false,
  isActing: false,
  isConverting: false,
  error: null,
};

export interface QuoteListQuery {
  page?: number;
  limit?: number;
  status?: QuoteStatusFilter;
  client_id?: string | number;
  issue_from?: string;
  issue_to?: string;
  // The server works expiry out on read by comparing `valid_until` with the
  // organization's own today, so this is a string on the wire, not a boolean.
  expired?: "true" | "false";
}

interface QuoteListResult {
  quotes: QuoteRow[];
  pagination: ListPagination | null;
  statuses: string[];
}

export const reqToGetQuotes = createAsyncThunk<
  QuoteListResult,
  Partial<ThunkArg<QuoteListQuery, QuoteListResult>>,
  { rejectValue: { message: string } }
>("quotes/list", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.quotes, { params: data ?? {} });
    const body = response.data ?? {};
    const result: QuoteListResult = {
      quotes: ((body.data ?? []) as any[]).map(mapQuoteRowFromApi),
      pagination: mapPaginationFromApi(body.pagination),
      statuses: Array.isArray(body.meta?.statuses) ? (body.meta.statuses as string[]) : [],
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: quoteErrorMessage(error, "Couldn't load your quotes") });
  }
});

export const reqToGetQuote = createAsyncThunk<
  QuoteDetail,
  Partial<ThunkArg<{ id: string }, QuoteDetail>>,
  { rejectValue: { message: string } }
>("quotes/get", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(path(String(data?.id)));
    const result = mapQuoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: quoteErrorMessage(error, "Couldn't load that quote") });
  }
});

export const reqToCreateQuote = createAsyncThunk<
  QuoteDetail,
  Partial<ThunkArg<QuoteInput, QuoteDetail>>,
  { rejectValue: { message: string } }
>("quotes/create", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.quotes, data ?? {});
    const result = mapQuoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: quoteErrorMessage(error, "Couldn't save that quote") });
  }
});

export const reqToUpdateQuote = createAsyncThunk<
  QuoteDetail,
  Partial<ThunkArg<{ id: string; values: QuoteInput }, QuoteDetail>>,
  { rejectValue: { message: string } }
>("quotes/update", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.patch(path(String(data?.id)), data?.values ?? {});
    const result = mapQuoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: quoteErrorMessage(error, "Couldn't save that quote") });
  }
});

export const reqToDeleteQuote = createAsyncThunk<
  { id: string },
  Partial<ThunkArg<{ id: string }, { id: string }>>,
  { rejectValue: { message: string } }
>("quotes/delete", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    await Axios.delete(path(String(data?.id)));
    const result = { id: String(data?.id) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: quoteErrorMessage(error, "Couldn't delete that quote") });
  }
});

// The offer goes out. Also how a quote is re-sent: sending again is the same act, so
// there is no separate resend thunk.
export const reqToSendQuote = createAsyncThunk<
  QuoteDetail,
  Partial<ThunkArg<{ id: string; values?: SendQuoteInput }, QuoteDetail>>,
  { rejectValue: { message: string } }
>("quotes/send", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/send`, data?.values ?? {});
    const result = mapQuoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: quoteErrorMessage(error, "Couldn't send that quote") });
  }
});

// What the client said. Recorded by staff, because the client has no login here.
export const reqToAcceptQuote = createAsyncThunk<
  QuoteDetail,
  Partial<ThunkArg<{ id: string; values?: AcceptQuoteInput }, QuoteDetail>>,
  { rejectValue: { message: string } }
>("quotes/accept", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/accept`, data?.values ?? {});
    const result = mapQuoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: quoteErrorMessage(error, "Couldn't record that the client accepted"),
    });
  }
});

export const reqToRejectQuote = createAsyncThunk<
  QuoteDetail,
  Partial<ThunkArg<{ id: string; values?: RejectQuoteInput }, QuoteDetail>>,
  { rejectValue: { message: string } }
>("quotes/reject", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/reject`, data?.values ?? {});
    const result = mapQuoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: quoteErrorMessage(error, "Couldn't record that the client said no"),
    });
  }
});

// The one step that creates money owed. It answers the converted quote AND the new
// invoice, so the whole body is mapped rather than just `data` — the total-change note
// rides in `meta`, outside either document.
export const reqToConvertQuote = createAsyncThunk<
  QuoteConversion,
  Partial<ThunkArg<{ id: string; values?: ConvertQuoteInput }, QuoteConversion>>,
  { rejectValue: { message: string } }
>("quotes/convert", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/convert`, data?.values ?? {});
    const result = mapQuoteConversionFromApi(response.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: quoteErrorMessage(error, "Couldn't turn that quote into an invoice"),
    });
  }
});

const quotesSlice = createSlice({
  name: "quotes",
  initialState,
  reducers: {
    clearActiveQuote: (state) => {
      state.activeQuote = null;
    },
    // Called when the convert result has been shown and acknowledged, so the next quote's
    // screen does not open still showing the last conversion's figures.
    clearLastConversion: (state) => {
      state.lastConversion = null;
    },
  },
  extraReducers: (builder) => {
    // Every action that answers the whole quote replaces it the same way: the detail
    // becomes the active quote, and the row in the list is replaced in place so the list
    // is not left stale until the next fetch. One helper, so no action can update one of
    // the two and forget the other.
    const applyDetail = (state: QuotesState, quote: QuoteDetail) => {
      state.activeQuote = quote;
      state.quotes = state.quotes.map((row) => {
        if (row.id !== quote.id) return row;
        // The line items are deliberately dropped: a row does not hold them, and letting
        // them through would leave the list holding two different shapes depending on
        // which rows an action happened to touch.
        const { lineItems: _lines, ...rest } = quote;
        return { ...row, ...rest };
      });
    };

    builder
      .addCase(reqToGetQuotes.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(reqToGetQuotes.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        state.quotes = action.payload.quotes;
        state.pagination = action.payload.pagination;
        state.statuses = action.payload.statuses;
      })
      .addCase(reqToGetQuotes.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToGetQuote.pending, (state) => {
        state.isLoadingOne = true;
        state.error = null;
      })
      .addCase(reqToGetQuote.fulfilled, (state, action) => {
        state.isLoadingOne = false;
        state.error = null;
        state.activeQuote = action.payload;
      })
      .addCase(reqToGetQuote.rejected, (state, action) => {
        state.isLoadingOne = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToCreateQuote.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(reqToCreateQuote.fulfilled, (state, action) => {
        state.isSaving = false;
        state.error = null;
        state.activeQuote = action.payload;
      })
      .addCase(reqToCreateQuote.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToUpdateQuote.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(reqToUpdateQuote.fulfilled, (state, action) => {
        state.isSaving = false;
        state.error = null;
        applyDetail(state, action.payload);
      })
      .addCase(reqToUpdateQuote.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToDeleteQuote.pending, (state) => {
        state.isActing = true;
        state.error = null;
      })
      .addCase(reqToDeleteQuote.fulfilled, (state, action) => {
        state.isActing = false;
        state.error = null;
        state.quotes = state.quotes.filter((row) => row.id !== action.payload.id);
        if (state.activeQuote?.id === action.payload.id) state.activeQuote = null;
      })
      .addCase(reqToDeleteQuote.rejected, (state, action) => {
        state.isActing = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToSendQuote.pending, (state) => {
        state.isActing = true;
        state.error = null;
      })
      .addCase(reqToSendQuote.fulfilled, (state, action) => {
        state.isActing = false;
        state.error = null;
        applyDetail(state, action.payload);
      })
      .addCase(reqToSendQuote.rejected, (state, action) => {
        state.isActing = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToAcceptQuote.pending, (state) => {
        state.isActing = true;
        state.error = null;
      })
      .addCase(reqToAcceptQuote.fulfilled, (state, action) => {
        state.isActing = false;
        state.error = null;
        applyDetail(state, action.payload);
      })
      .addCase(reqToAcceptQuote.rejected, (state, action) => {
        state.isActing = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToRejectQuote.pending, (state) => {
        state.isActing = true;
        state.error = null;
      })
      .addCase(reqToRejectQuote.fulfilled, (state, action) => {
        state.isActing = false;
        state.error = null;
        applyDetail(state, action.payload);
      })
      .addCase(reqToRejectQuote.rejected, (state, action) => {
        state.isActing = false;
        state.error = action.payload?.message ?? null;
      })

      // Its own flag, not `isActing`: converting takes longer than the other actions
      // because it creates a whole invoice, and its button says so while it runs.
      .addCase(reqToConvertQuote.pending, (state) => {
        state.isConverting = true;
        state.error = null;
      })
      .addCase(reqToConvertQuote.fulfilled, (state, action) => {
        state.isConverting = false;
        state.error = null;
        // The QUOTE updates the quote state. The invoice is deliberately NOT written into
        // any quote field — it is a different document and lives on the conversion
        // record, which the screen reads to show what was billed and by how much it moved.
        applyDetail(state, action.payload.quote);
        state.lastConversion = action.payload;
      })
      .addCase(reqToConvertQuote.rejected, (state, action) => {
        state.isConverting = false;
        state.error = action.payload?.message ?? null;
      });
  },
});

export const { clearActiveQuote, clearLastConversion } = quotesSlice.actions;
export default quotesSlice.reducer;

// ─── The document ────────────────────────────────────────────────────────────

// A failed request on a blob route answers the usual JSON envelope, but axios has already
// read it as a Blob, so the message would otherwise be lost and the caller would say
// "something went wrong" for a refusal that said exactly why.
const rethrowBlobError = async (error: any): Promise<never> => {
  const body = error?.response?.data;
  if (body instanceof Blob && body.type.includes("json")) {
    try {
      error.response.data = JSON.parse(await body.text());
    } catch {
      // Not JSON after all; leave the original error alone.
    }
  }
  throw error;
};

// Like a credit note's and unlike an invoice's, a quote PDF is drawn per request and the
// bytes come back on the response — there is no signed link to follow. So it is turned
// into a blob URL and handed to the browser. Not a thunk, because nothing about a
// download belongs in the store.
export const openQuotePdf = async (
  quoteId: string,
  open: (url: string) => void = (url) => window.open(url, "_blank", "noopener,noreferrer"),
) => {
  const response = await Axios.get(`${path(quoteId)}/pdf`, { responseType: "blob" }).catch(
    rethrowBlobError,
  );
  const url = URL.createObjectURL(response.data as Blob);
  open(url);
  // The tab has the bytes once it has loaded them; holding the URL longer would pin the
  // whole PDF in memory for as long as the page lives.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
