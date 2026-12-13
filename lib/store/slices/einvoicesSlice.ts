import axios from "axios";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type { ThunkArg } from "./leadAttachmentsSlice";

// SRS 7.6 (BI-X6): one invoice's registration on the Indian GST portal, on that
// invoice's own page.
//
// Kept apart from `billingSettingsSlice`, which holds the organization's portal set-up:
// this is per invoice, read and acted on from the invoice screen, and the two have
// different lifetimes.

type Row = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" && value.length > 0 ? value : null);
const num = (value: unknown) => Number(value ?? 0);

const messageOf = (error: unknown, fallback: string) =>
  (axios.isAxiosError(error) && (error.response?.data as { message?: string } | undefined)?.message) || fallback;

export interface PortalReason {
  code: string | null;
  message: string;
}

export interface InvoiceEinvoice {
  status: string;
  irn: string | null;
  ackNo: string | null;
  ackDate: string | null;
  // The signed QR payload, which is what has to be printed on the invoice.
  signedQrCode: string | null;
  attempts: number;
  lastError: string | null;
  lastErrorCode: string | null;
  // The portal refuses a document with a list of reasons, not one.
  portalErrors: PortalReason[] | null;
  queuedAt: string | null;
  registeredAt: string | null;
  cancelledAt: string | null;
  cancelReasonCode: string | null;
  cancelRemarks: string | null;
  canCancel: boolean;
}

export interface InvoiceEinvoiceState {
  // Whether the organization has e-invoicing on at all.
  enabled: boolean;
  // Whether THIS invoice needs an IRN, by the organization's own threshold.
  required: boolean;
  einvoice: InvoiceEinvoice | null;
  // Why this invoice cannot be registered as it stands, each one a thing the tenant
  // can put right.
  refusals: PortalReason[];
  canSubmit: boolean;
}

const mapRecord = (row: Row | null): InvoiceEinvoice | null => {
  if (!row) return null;
  return {
    status: (row.status as string) ?? "pending",
    irn: text(row.irn),
    ackNo: text(row.ack_no),
    ackDate: text(row.ack_date),
    signedQrCode: text(row.signed_qr_code),
    attempts: num(row.attempts),
    lastError: text(row.last_error),
    lastErrorCode: text(row.last_error_code),
    portalErrors: Array.isArray(row.portal_errors) ? (row.portal_errors as PortalReason[]) : null,
    queuedAt: text(row.queued_at),
    registeredAt: text(row.registered_at),
    cancelledAt: text(row.cancelled_at),
    cancelReasonCode: text(row.cancel_reason_code),
    cancelRemarks: text(row.cancel_remarks),
    canCancel: row.can_cancel === true,
  };
};

const mapState = (body: Row): InvoiceEinvoiceState => ({
  enabled: body.enabled === true,
  required: body.required === true,
  einvoice: mapRecord((body.einvoice ?? null) as Row | null),
  refusals: Array.isArray(body.refusals) ? (body.refusals as PortalReason[]) : [],
  canSubmit: body.can_submit === true,
});

const path = (invoiceId: string) => `${apiRoutes.invoices}/${invoiceId}/einvoice`;

export const reqToGetInvoiceEinvoice = createAsyncThunk<
  InvoiceEinvoiceState,
  Partial<ThunkArg<{ invoiceId: string }, InvoiceEinvoiceState>>,
  { rejectValue: { message: string } }
>("einvoices/forInvoice", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(path(String(data?.invoiceId)));
    const result = mapState((response.data?.data ?? {}) as Row);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load this invoice's e-invoice status") });
  }
});

export const reqToSubmitEinvoice = createAsyncThunk<
  { status: string; message: string },
  Partial<ThunkArg<{ invoiceId: string }, { status: string; message: string }>>,
  { rejectValue: { message: string } }
>("einvoices/submit", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(path(String(data?.invoiceId)));
    const body = (response.data?.data ?? {}) as Row;
    const result = {
      status: (body.status as string) ?? "pending",
      message: (body.message as string) ?? "Sent to the GST portal.",
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't send this invoice to the GST portal") });
  }
});

export const reqToCancelEinvoice = createAsyncThunk<
  { status: string; irn: string | null },
  Partial<ThunkArg<{ invoiceId: string; reasonCode: string; remarks?: string }, { status: string; irn: string | null }>>,
  { rejectValue: { message: string } }
>("einvoices/cancel", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${path(String(data?.invoiceId))}/cancel`, {
      reason_code: data?.reasonCode,
      ...(data?.remarks ? { remarks: data.remarks } : {}),
    });
    const body = (response.data?.data ?? {}) as Row;
    const result = { status: (body.status as string) ?? "cancelled", irn: text(body.irn) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "The GST portal would not cancel that IRN") });
  }
});

interface EinvoicesState {
  current: InvoiceEinvoiceState | null;
  isLoading: boolean;
  isActing: boolean;
  error: string | null;
}

const initialState: EinvoicesState = {
  current: null,
  isLoading: false,
  isActing: false,
  error: null,
};

const einvoicesSlice = createSlice({
  name: "einvoices",
  initialState,
  reducers: {
    // Cleared when the invoice page unmounts, so another invoice never shows the
    // previous one's IRN for a moment.
    clearInvoiceEinvoice: (state) => {
      state.current = null;
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(reqToGetInvoiceEinvoice.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetInvoiceEinvoice.fulfilled, (state, action) => {
      state.isLoading = false;
      state.current = action.payload;
    });
    builder.addCase(reqToGetInvoiceEinvoice.rejected, (state, action) => {
      state.isLoading = false;
      state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
    });

    [reqToSubmitEinvoice, reqToCancelEinvoice].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isActing = true;
        state.error = null;
      });
      builder.addCase(thunk.fulfilled, (state) => {
        state.isActing = false;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isActing = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });
  },
});

export const { clearInvoiceEinvoice } = einvoicesSlice.actions;
export default einvoicesSlice.reducer;
