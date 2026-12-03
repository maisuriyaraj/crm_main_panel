import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import {
  mapEmptyStateFromApi,
  mapPaginationFromApi,
  type ListEmptyState,
  type ListPagination,
} from "@/lib/lists/types";
import {
  mapInvoiceAttachmentFromApi,
  mapInvoiceDetailFromApi,
  mapInvoiceRowFromApi,
  mapInvoiceSummaryFromApi,
} from "@/lib/invoices/mappers";
import {
  invoiceErrorMessage,
  type InvoiceAttachment,
  type InvoiceDetail,
  type InvoiceInput,
  type InvoicePaymentMethod,
  type InvoiceRow,
  type InvoiceStatusFilter,
  type InvoiceSummary,
} from "@/lib/invoices/types";
import type { ThunkArg } from "./leadAttachmentsSlice";

// The invoices this organization sends its own clients (SRS 7.3). Not
// `billingSlice`, which is what OrbitOps charges the organization: two different
// documents, which is why the paths differ too.
//
// Invoices are not on the shared list contract (an invoice has no owner, so no
// record scope, no column chooser and no saved views), but the API answers the
// same pager and the same empty state, so both are mapped through
// `lib/lists/types` like the clients and products lists.

const path = (id: string) => `${apiRoutes.invoices}/${id}`;

interface InvoicesState {
  invoices: InvoiceRow[];
  pagination: ListPagination | null;
  emptyState: ListEmptyState | null;
  hasAnyWithoutFilters: boolean;
  summary: InvoiceSummary | null;
  // The organization's business currency, which every amount here is in.
  currency: string;
  // The invoice whose page is open, with its lines, payments, files and history.
  activeInvoice: InvoiceDetail | null;
  isLoading: boolean;
  isLoadingOne: boolean;
  isSaving: boolean;
  // Separate from `isSaving`: submitting, approving, voiding and recording a
  // payment are their own buttons, and a form save must not grey them all.
  isActing: boolean;
  error: string | null;
}

const initialState: InvoicesState = {
  invoices: [],
  pagination: null,
  emptyState: null,
  hasAnyWithoutFilters: false,
  summary: null,
  currency: "INR",
  activeInvoice: null,
  isLoading: false,
  isLoadingOne: false,
  isSaving: false,
  isActing: false,
  error: null,
};

export interface InvoiceListQuery {
  search?: string;
  status?: InvoiceStatusFilter;
  client_id?: string;
  issue_from?: string;
  issue_to?: string;
  due_from?: string;
  due_to?: string;
  sort_by?: string;
  sort_dir?: "ASC" | "DESC";
  page?: number;
  per_page?: number;
}

export interface InvoiceListResult {
  invoices: InvoiceRow[];
  pagination: ListPagination | null;
  emptyState: ListEmptyState | null;
  hasAnyWithoutFilters: boolean;
  summary: InvoiceSummary | null;
  currency: string;
}

export const reqToGetInvoices = createAsyncThunk<
  InvoiceListResult,
  Partial<ThunkArg<InvoiceListQuery, InvoiceListResult>>,
  { rejectValue: { message: string } }
>("invoices/list", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.invoices, { params: data ?? {} });
    const body = response.data ?? {};
    const meta = body.meta ?? {};
    const result: InvoiceListResult = {
      invoices: ((body.data ?? []) as any[]).map(mapInvoiceRowFromApi),
      pagination: mapPaginationFromApi(body.pagination),
      emptyState: mapEmptyStateFromApi(meta.empty_state),
      hasAnyWithoutFilters: meta.has_any_without_filters === true,
      summary: meta.summary ? mapInvoiceSummaryFromApi(meta.summary) : null,
      currency: meta.currency ?? "INR",
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't load your invoices") });
  }
});

export const reqToGetInvoice = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<{ id: string }, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/get", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(path(String(data?.id)));
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't load that invoice") });
  }
});

export const reqToCreateInvoice = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<InvoiceInput, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/create", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.invoices, data ?? {});
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't save that invoice") });
  }
});

export const reqToUpdateInvoice = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<{ id: string; values: InvoiceInput }, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/update", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.patch(path(String(data?.id)), data?.values ?? {});
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't save that invoice") });
  }
});

// BI-C2. Takes the next number for a draft that has none. A draft starts
// unnumbered on purpose, so an abandoned one leaves no gap in the series.
export const reqToAssignInvoiceNumber = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<{ id: string }, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/assignNumber", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/number`, {});
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't take an invoice number") });
  }
});

// Only an unnumbered draft can be deleted. Anything else is voided, so the
// record stays and the numbering keeps its shape.
export const reqToDeleteInvoice = createAsyncThunk<
  { id: string },
  Partial<ThunkArg<{ id: string }, { id: string }>>,
  { rejectValue: { message: string } }
>("invoices/delete", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    await Axios.delete(path(String(data?.id)));
    const result = { id: String(data?.id) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't delete that draft") });
  }
});

// BI-C8's "Save & Send". Whether this sends the invoice or queues it for
// approval is the organization's own setting, which the detail read answers as
// `requiresApproval` — the screen is told, so it never has to guess.
//
// `confirm_over_limit` is the second half of BI-CL3's warning: the first call is
// refused with the figures, and the same call with this flag goes ahead.
export const reqToSubmitInvoice = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<{ id: string; confirmOverLimit?: boolean }, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/submit", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const body = data?.confirmOverLimit ? { confirm_over_limit: true } : {};
    const response = await Axios.post(`${path(String(data?.id))}/submit`, body);
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't send that invoice") });
  }
});

// Needs `invoices.approve`, which sending does not: the two are different
// decisions, which is the whole point of the approval step.
export const reqToApproveInvoice = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<{ id: string; confirmOverLimit?: boolean }, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/approve", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const body = data?.confirmOverLimit ? { confirm_over_limit: true } : {};
    const response = await Axios.post(`${path(String(data?.id))}/approve`, body);
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't approve that invoice") });
  }
});

// Withdrawing an invoice. It has to say why: the reason is what somebody reads a
// year later. There is no delete for an issued invoice.
export const reqToVoidInvoice = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<{ id: string; reason: string }, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/void", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/void`, { reason: data?.reason });
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't void that invoice") });
  }
});

export interface RecordPaymentInput {
  amount_minor: number;
  method?: InvoicePaymentMethod;
  paid_on?: string;
  reference?: string | null;
  note?: string | null;
}

// Manual recording only: there is no payment gateway (SRS BI-P4) and no
// reversal. Partial amounts are allowed — part paid is a balance, not a status.
export const reqToRecordInvoicePayment = createAsyncThunk<
  InvoiceDetail,
  Partial<ThunkArg<{ id: string; values: RecordPaymentInput }, InvoiceDetail>>,
  { rejectValue: { message: string } }
>("invoices/recordPayment", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.id))}/payments`, data?.values ?? {});
    const result = mapInvoiceDetailFromApi(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't record that payment") });
  }
});

// ─── BI-C7's attachments ─────────────────────────────────────────────────────

// The lead-attachment thunks, scoped to an invoice: same upload, list, download
// and delete, and the same plan storage limit, so a tenant's storage can never
// be counted two different ways.
export const reqToGetInvoiceAttachments = createAsyncThunk<
  { id: string; items: InvoiceAttachment[] },
  Partial<ThunkArg<{ id: string }, InvoiceAttachment[]>>,
  { rejectValue: { message: string } }
>("invoices/attachments/list", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(`${path(String(data?.id))}/attachments`);
    const items = ((response.data?.data ?? []) as any[]).map(mapInvoiceAttachmentFromApi);
    onSuccess?.(items);
    return { id: String(data?.id), items };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't load the files on this invoice") });
  }
});

export const reqToUploadInvoiceAttachment = createAsyncThunk<
  { id: string; attachment: InvoiceAttachment },
  Partial<ThunkArg<{ id: string; file: File; onProgress?: (percent: number) => void }, InvoiceAttachment>>,
  { rejectValue: { message: string } }
>("invoices/attachments/upload", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const form = new FormData();
    form.append("file", data!.file);
    const response = await Axios.post(`${path(String(data?.id))}/attachments`, form, {
      onUploadProgress: (event) => {
        if (data?.onProgress && event.total) data.onProgress(Math.round((event.loaded / event.total) * 100));
      },
    });
    const attachment = mapInvoiceAttachmentFromApi(response.data?.data ?? {});
    onSuccess?.(attachment);
    return { id: String(data?.id), attachment };
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't attach that file") });
  }
});

export const reqToDeleteInvoiceAttachment = createAsyncThunk<
  { id: string; attachmentId: string },
  Partial<ThunkArg<{ id: string; attachmentId: string }, { id: string; attachmentId: string }>>,
  { rejectValue: { message: string } }
>("invoices/attachments/delete", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    await Axios.delete(`${path(String(data?.id))}/attachments/${data?.attachmentId}`);
    const result = { id: String(data?.id), attachmentId: String(data?.attachmentId) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: invoiceErrorMessage(error, "Couldn't remove that file") });
  }
});

// ─── Downloads ───────────────────────────────────────────────────────────────

// A signed link works for minutes and lets anyone holding it open the file, so
// it is asked for on every click and handed straight to the browser: never
// returned into state, kept in storage, or written into the page. Not thunks,
// because nothing about them belongs in the store.
export const openInvoicePdf = async (
  invoiceId: string,
  open: (url: string) => void = (url) => window.location.assign(url),
) => {
  const response = await Axios.get(`${path(invoiceId)}/pdf`);
  open(response.data.data.url);
};

export const openInvoiceAttachment = async (
  invoiceId: string,
  attachmentId: string,
  open: (url: string) => void = (url) => window.location.assign(url),
) => {
  const response = await Axios.get(`${path(invoiceId)}/attachments/${attachmentId}/download`);
  open(response.data.data.url);
};

// ─── The slice ───────────────────────────────────────────────────────────────

const invoicesSlice = createSlice({
  name: "invoices",
  initialState,
  reducers: {
    // Leaving the detail page drops the invoice, so the next one never opens
    // showing the previous invoice's figures for a frame.
    clearActiveInvoice: (state) => {
      state.activeInvoice = null;
      state.isLoadingOne = false;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(reqToGetInvoices.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetInvoices.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.invoices = action.payload.invoices;
      state.pagination = action.payload.pagination;
      state.emptyState = action.payload.emptyState;
      state.hasAnyWithoutFilters = action.payload.hasAnyWithoutFilters;
      state.summary = action.payload.summary;
      state.currency = action.payload.currency;
    });
    builder.addCase(reqToGetInvoices.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetInvoice.pending, (state) => {
      state.isLoadingOne = true;
      state.error = null;
    });
    builder.addCase(reqToGetInvoice.fulfilled, (state, action) => {
      state.isLoadingOne = false;
      state.error = null;
      state.activeInvoice = action.payload;
      state.currency = action.payload.currency;
    });
    builder.addCase(reqToGetInvoice.rejected, (state, action) => {
      state.isLoadingOne = false;
      state.error = action.payload?.message || "An error occurred";
    });

    // Saving the form. Both answer the whole invoice, so the open detail and the
    // row in the list are patched together.
    [reqToCreateInvoice, reqToUpdateInvoice, reqToAssignInvoiceNumber].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isSaving = false;
        const saved = action.payload as InvoiceDetail;
        state.invoices = state.invoices.map((row) => (row.id === saved.id ? { ...row, ...saved } : row));
        if (state.activeInvoice?.id === saved.id) state.activeInvoice = saved;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });

    // The lifecycle buttons. `isActing` is kept apart from `isSaving` so sending
    // an invoice does not grey the form's own save button and the other way round.
    [reqToSubmitInvoice, reqToApproveInvoice, reqToVoidInvoice, reqToRecordInvoicePayment].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isActing = true;
        state.error = null;
      });
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isActing = false;
        const saved = action.payload as InvoiceDetail;
        state.invoices = state.invoices.map((row) => (row.id === saved.id ? { ...row, ...saved } : row));
        if (state.activeInvoice?.id === saved.id) state.activeInvoice = saved;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isActing = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });

    builder.addCase(reqToDeleteInvoice.fulfilled, (state, action) => {
      state.invoices = state.invoices.filter((row) => row.id !== action.payload.id);
      if (state.activeInvoice?.id === action.payload.id) state.activeInvoice = null;
    });

    // The files live on the open invoice, so each change patches it in place
    // rather than making the page read the whole invoice again.
    builder.addCase(reqToGetInvoiceAttachments.fulfilled, (state, action) => {
      if (state.activeInvoice?.id === action.payload.id) state.activeInvoice.attachments = action.payload.items;
    });
    builder.addCase(reqToUploadInvoiceAttachment.fulfilled, (state, action) => {
      if (state.activeInvoice?.id === action.payload.id) {
        state.activeInvoice.attachments = [action.payload.attachment, ...state.activeInvoice.attachments];
      }
    });
    builder.addCase(reqToDeleteInvoiceAttachment.fulfilled, (state, action) => {
      if (state.activeInvoice?.id === action.payload.id) {
        state.activeInvoice.attachments = state.activeInvoice.attachments.filter(
          (file) => file.id !== action.payload.attachmentId,
        );
      }
    });
  },
});

export const { clearActiveInvoice } = invoicesSlice.actions;
export default invoicesSlice.reducer;
