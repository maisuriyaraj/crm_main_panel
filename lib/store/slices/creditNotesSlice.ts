import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import { mapPaginationFromApi, type ListPagination } from "@/lib/lists/types";
import {
  mapCreditNoteDetailFromApi,
  mapCreditNoteRowFromApi,
  mapCreditNoteSummariesFromApi,
} from "@/lib/credit-notes/mappers";
import {
  creditNoteErrorMessage,
  type CreditNoteDetail,
  type CreditNoteInput,
  type CreditNoteRow,
  type CreditNoteStatusFilter,
  type CreditNoteSummary,
} from "@/lib/credit-notes/types";
import type { ThunkArg } from "./leadAttachmentsSlice";

// SRS 7.6 (BI-X2): the credit notes an organization raises against its own invoices.
//
// Kept in its own slice rather than folded into `invoicesSlice`, because a credit note
// is its own document with its own list, its own number series and its own screen. The
// invoice page reads credit notes for one invoice through the same list thunk with an
// `invoiceId` filter, so there is one place that fetches them either way.

const path = (id: string) => `${apiRoutes.creditNotes}/${id}`;

interface CreditNotesState {
  creditNotes: CreditNoteRow[];
  pagination: ListPagination | null;
  // One row of figures per currency. There is deliberately no single total: adding a
  // dollar credit note to a rupee one would give a figure in no currency at all.
  summaries: CreditNoteSummary[];
  // The reasons the server accepts, read from the list response so a reason added on
  // the server reaches the dialog without a panel change.
  reasons: string[];
  statusFilters: string[];
  // The credit notes against the invoice whose page is open, kept apart from the main
  // list so opening an invoice does not wipe the list screen's rows.
  forInvoice: CreditNoteRow[];
  activeCreditNote: CreditNoteDetail | null;
  isLoading: boolean;
  isLoadingForInvoice: boolean;
  isLoadingOne: boolean;
  isSaving: boolean;
  // Separate from `isSaving`: issuing is its own button and a save must not grey it.
  isActing: boolean;
  error: string | null;
}

const initialState: CreditNotesState = {
  creditNotes: [],
  pagination: null,
  summaries: [],
  reasons: [],
  statusFilters: [],
  forInvoice: [],
  activeCreditNote: null,
  isLoading: false,
  isLoadingForInvoice: false,
  isLoadingOne: false,
  isSaving: false,
  isActing: false,
  error: null,
};

export interface CreditNoteListQuery {
  page?: number;
  limit?: number;
  status?: CreditNoteStatusFilter;
  invoice_id?: string | number;
  client_id?: string | number;
  issue_from?: string;
  issue_to?: string;
}

interface CreditNoteListResult {
  creditNotes: CreditNoteRow[];
  pagination: ListPagination | null;
  summaries: CreditNoteSummary[];
  reasons: string[];
  statusFilters: string[];
}

const listOnce = async (params: CreditNoteListQuery): Promise<CreditNoteListResult> => {
  const response = await Axios.get(apiRoutes.creditNotes, { params });
  const body = response.data ?? {};
  const meta = body.meta ?? {};
  return {
    creditNotes: ((body.data ?? []) as any[]).map(mapCreditNoteRowFromApi),
    pagination: mapPaginationFromApi(body.pagination),
    summaries: mapCreditNoteSummariesFromApi(meta.summary_by_currency),
    reasons: Array.isArray(meta.reasons) ? (meta.reasons as string[]) : [],
    statusFilters: Array.isArray(meta.status_filters) ? (meta.status_filters as string[]) : [],
  };
};

export const reqToGetCreditNotes = createAsyncThunk<
  CreditNoteListResult,
  Partial<ThunkArg<CreditNoteListQuery, CreditNoteListResult>>,
  { rejectValue: { message: string } }
>("creditNotes/list", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const result = await listOnce(data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: creditNoteErrorMessage(error, "Couldn't load your credit notes") });
  }
});

// The same endpoint, narrowed to one invoice. Its own thunk so the invoice page's
// fetch and the list screen's fetch keep separate loading flags and separate rows.
export const reqToGetCreditNotesForInvoice = createAsyncThunk<
  { creditNotes: CreditNoteRow[]; reasons: string[] },
  Partial<ThunkArg<{ invoiceId: string }, { creditNotes: CreditNoteRow[]; reasons: string[] }>>,
  { rejectValue: { message: string } }
>("creditNotes/forInvoice", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const result = await listOnce({ invoice_id: String(data?.invoiceId), limit: 100 });
    const payload = { creditNotes: result.creditNotes, reasons: result.reasons };
    onSuccess?.(payload);
    return payload;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({
      message: creditNoteErrorMessage(error, "Couldn't load the credit notes for this invoice"),
    });
  }
});

export const reqToGetCreditNote = createAsyncThunk<
  CreditNoteDetail,
  Partial<ThunkArg<{ id: string }, CreditNoteDetail>>,
  { rejectValue: { message: string } }
>("creditNotes/get", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(path(String(data?.id)));
    const result = mapCreditNoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: creditNoteErrorMessage(error, "Couldn't load that credit note") });
  }
});

export const reqToCreateCreditNote = createAsyncThunk<
  CreditNoteDetail,
  Partial<ThunkArg<CreditNoteInput, CreditNoteDetail>>,
  { rejectValue: { message: string } }
>("creditNotes/create", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.creditNotes, data ?? {});
    const result = mapCreditNoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: creditNoteErrorMessage(error, "Couldn't save that credit note") });
  }
});

export const reqToUpdateCreditNote = createAsyncThunk<
  CreditNoteDetail,
  Partial<ThunkArg<{ id: string; values: CreditNoteInput }, CreditNoteDetail>>,
  { rejectValue: { message: string } }
>("creditNotes/update", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.patch(path(String(data?.id)), data?.values ?? {});
    const result = mapCreditNoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: creditNoteErrorMessage(error, "Couldn't save that credit note") });
  }
});

// The one step that changes what a client owes: it takes the number out of the
// organization's gapless series and the credit starts reducing the invoice.
export const reqToIssueCreditNote = createAsyncThunk<
  CreditNoteDetail,
  Partial<ThunkArg<{ id: string }, CreditNoteDetail>>,
  { rejectValue: { message: string } }
>("creditNotes/issue", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/issue`, {});
    const result = mapCreditNoteDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: creditNoteErrorMessage(error, "Couldn't issue that credit note") });
  }
});

export const reqToDeleteCreditNote = createAsyncThunk<
  { id: string },
  Partial<ThunkArg<{ id: string }, { id: string }>>,
  { rejectValue: { message: string } }
>("creditNotes/delete", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    await Axios.delete(path(String(data?.id)));
    const result = { id: String(data?.id) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: creditNoteErrorMessage(error, "Couldn't delete that credit note") });
  }
});

const creditNotesSlice = createSlice({
  name: "creditNotes",
  initialState,
  reducers: {
    clearActiveCreditNote: (state) => {
      state.activeCreditNote = null;
    },
    // Called when an invoice page closes, so the next invoice does not show the
    // previous one's credit notes for a moment while its own are loading.
    clearCreditNotesForInvoice: (state) => {
      state.forInvoice = [];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(reqToGetCreditNotes.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(reqToGetCreditNotes.fulfilled, (state, action) => {
        state.isLoading = false;
        state.error = null;
        state.creditNotes = action.payload.creditNotes;
        state.pagination = action.payload.pagination;
        state.summaries = action.payload.summaries;
        state.reasons = action.payload.reasons;
        state.statusFilters = action.payload.statusFilters;
      })
      .addCase(reqToGetCreditNotes.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToGetCreditNotesForInvoice.pending, (state) => {
        state.isLoadingForInvoice = true;
        state.error = null;
      })
      .addCase(reqToGetCreditNotesForInvoice.fulfilled, (state, action) => {
        state.isLoadingForInvoice = false;
        state.error = null;
        state.forInvoice = action.payload.creditNotes;
        // The reasons ride along on this response, so a dialog opened from an invoice
        // has the server's own list without a second request.
        if (action.payload.reasons.length) state.reasons = action.payload.reasons;
      })
      .addCase(reqToGetCreditNotesForInvoice.rejected, (state, action) => {
        state.isLoadingForInvoice = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToGetCreditNote.pending, (state) => {
        state.isLoadingOne = true;
        state.error = null;
      })
      .addCase(reqToGetCreditNote.fulfilled, (state, action) => {
        state.isLoadingOne = false;
        state.error = null;
        state.activeCreditNote = action.payload;
      })
      .addCase(reqToGetCreditNote.rejected, (state, action) => {
        state.isLoadingOne = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToCreateCreditNote.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(reqToCreateCreditNote.fulfilled, (state, action) => {
        state.isSaving = false;
        state.error = null;
        state.activeCreditNote = action.payload;
        // Shown straight away on the invoice it credits, rather than only after the
        // next fetch: the dialog that made it is closing onto that very list.
        const { lineItems, createdBy, invoice, ...rest } = action.payload;
        if (!state.forInvoice.some((row) => row.id === rest.id)) {
          const row: CreditNoteRow = {
            ...rest,
            // The detail's client is not sent on a create, and the row's invoice is a
            // narrower shape than the detail's. Both are only used by the list screen,
            // which fetches its own rows; the invoice's own page already knows whose
            // invoice it is.
            client: null,
            invoice: invoice
              ? {
                  id: invoice.id,
                  invoiceNumber: invoice.invoiceNumber,
                  status: invoice.status,
                  totalMinor: invoice.totalMinor,
                }
              : null,
          };
          state.forInvoice = [row, ...state.forInvoice];
        }
      })
      .addCase(reqToCreateCreditNote.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToUpdateCreditNote.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(reqToUpdateCreditNote.fulfilled, (state, action) => {
        state.isSaving = false;
        state.error = null;
        state.activeCreditNote = action.payload;
      })
      .addCase(reqToUpdateCreditNote.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToIssueCreditNote.pending, (state) => {
        state.isActing = true;
        state.error = null;
      })
      .addCase(reqToIssueCreditNote.fulfilled, (state, action) => {
        state.isActing = false;
        state.error = null;
        state.activeCreditNote = action.payload;
        // The row the list is showing is now numbered and issued, so it is replaced
        // in place rather than left stale until the next fetch. Only the fields a row
        // actually holds are copied across: the detail carries its line items and a
        // richer invoice block, and letting those through would leave the list holding
        // two different shapes depending on which rows an action happened to touch.
        const {
          lineItems: _issuedLines,
          createdBy: _issuedBy,
          invoice: _issuedInvoice,
          client: _issuedClient,
          ...issued
        } = action.payload;
        const replace = (rows: CreditNoteRow[]) =>
          rows.map((row) => (row.id === issued.id ? { ...row, ...issued } : row));
        state.creditNotes = replace(state.creditNotes);
        state.forInvoice = replace(state.forInvoice);
      })
      .addCase(reqToIssueCreditNote.rejected, (state, action) => {
        state.isActing = false;
        state.error = action.payload?.message ?? null;
      })

      .addCase(reqToDeleteCreditNote.pending, (state) => {
        state.isActing = true;
        state.error = null;
      })
      .addCase(reqToDeleteCreditNote.fulfilled, (state, action) => {
        state.isActing = false;
        state.error = null;
        state.creditNotes = state.creditNotes.filter((row) => row.id !== action.payload.id);
        state.forInvoice = state.forInvoice.filter((row) => row.id !== action.payload.id);
        if (state.activeCreditNote?.id === action.payload.id) state.activeCreditNote = null;
      })
      .addCase(reqToDeleteCreditNote.rejected, (state, action) => {
        state.isActing = false;
        state.error = action.payload?.message ?? null;
      });
  },
});

export const { clearActiveCreditNote, clearCreditNotesForInvoice } = creditNotesSlice.actions;
export default creditNotesSlice.reducer;

// ─── The document ────────────────────────────────────────────────────────────

// A failed request on a blob route answers the usual JSON envelope, but axios has
// already read it as a Blob, so the message would otherwise be lost and the caller
// would say "something went wrong" for a refusal that said exactly why.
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

// Unlike an invoice PDF, a credit note's is not a stored file and has no signed link:
// the server draws it per request and answers the bytes. So this is the receipt's
// pattern, not the invoice PDF's — turned into a blob URL and handed to the browser.
// Not a thunk, because nothing about a download belongs in the store.
export const openCreditNotePdf = async (
  creditNoteId: string,
  open: (url: string) => void = (url) => window.open(url, "_blank", "noopener,noreferrer"),
) => {
  const response = await Axios.get(`${path(creditNoteId)}/pdf`, { responseType: "blob" }).catch(
    rethrowBlobError,
  );
  const url = URL.createObjectURL(response.data as Blob);
  open(url);
  // The tab has the bytes once it has loaded them; holding the URL longer would pin
  // the whole PDF in memory for as long as the page lives.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
