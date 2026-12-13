import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import {
  mapTemplateFromApi,
  mapTemplateListMetaFromApi,
  templateDesignToApi,
} from "@/lib/invoice-templates/mappers";
import {
  TEMPLATE_ERROR,
  templateErrorCode,
  templateErrorMessage,
  type InvoiceTemplate,
  type TemplateDesign,
  type TemplateInput,
  type TemplateListMeta,
} from "@/lib/invoice-templates/types";
import type { ThunkArg } from "./leadAttachmentsSlice";

// SRS 7.6 (BI-X3): the templates an organization draws its invoices with.
//
// Its own slice rather than part of `billingSettingsSlice`, because a template is a
// small collection a tenant keeps several of and picks between, not one settings record
// — and because the invoice form needs the list without pulling in the company details,
// tax rates, email templates and gateway keys that slice also holds.

const path = (id: string) => `${apiRoutes.invoiceTemplates}/${id}`;

interface InvoiceTemplatesState {
  templates: InvoiceTemplate[];
  meta: TemplateListMeta | null;
  // Set once the list has been read, so a screen can tell "none yet" from "not asked
  // yet" without a second flag per caller.
  isLoaded: boolean;
  isLoading: boolean;
  isSaving: boolean;
  // Apart from `isSaving`: making one the default is its own button and a save in the
  // dialog must not grey it, nor the other way round.
  isActing: boolean;
  isUploading: boolean;
  error: string | null;
}

const initialState: InvoiceTemplatesState = {
  templates: [],
  meta: null,
  isLoaded: false,
  isLoading: false,
  isSaving: false,
  isActing: false,
  isUploading: false,
  error: null,
};

interface TemplateListResult {
  templates: InvoiceTemplate[];
  meta: TemplateListMeta;
}

export const reqToGetInvoiceTemplates = createAsyncThunk<
  TemplateListResult,
  Partial<ThunkArg<null, TemplateListResult>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/list", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.invoiceTemplates);
    const body = response.data ?? {};
    const result: TemplateListResult = {
      templates: ((body.data ?? []) as any[]).map(mapTemplateFromApi),
      meta: mapTemplateListMetaFromApi(body.meta),
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: templateErrorMessage(error, "Couldn't load your invoice templates") });
  }
});

export const reqToCreateInvoiceTemplate = createAsyncThunk<
  InvoiceTemplate,
  Partial<ThunkArg<{ name: string; design: TemplateDesign; isDefault?: boolean }, InvoiceTemplate>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/create", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const body: TemplateInput = {
      name: (data?.name ?? "").trim(),
      design: data?.design ? templateDesignToApi(data.design) : undefined,
      ...(data?.isDefault ? { is_default: true } : {}),
    };
    const response = await Axios.post(apiRoutes.invoiceTemplates, body);
    const template = mapTemplateFromApi(response.data?.data);
    onSuccess?.(template);
    return template;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: templateErrorMessage(error, "Couldn't create that template") });
  }
});

export const reqToUpdateInvoiceTemplate = createAsyncThunk<
  InvoiceTemplate,
  Partial<ThunkArg<{ id: string; values: TemplateInput }, InvoiceTemplate>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/update", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.patch(path(String(data?.id)), data?.values ?? {});
    const template = mapTemplateFromApi(response.data?.data);
    onSuccess?.(template);
    return template;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: templateErrorMessage(error, "Couldn't save that template") });
  }
});

// Moving the default locks two rows in an order that two people pressing at once take
// differently, so the server breaks the tie and answers 409 DEFAULT_BUSY to the loser.
// That is contention, not a failure: the call is simply made again, briefly, rather
// than shown to anybody. Only a run of them is worth reporting.
const DEFAULT_BUSY_TRIES = 3;
const DEFAULT_BUSY_WAIT_MS = 250;

export const reqToSetDefaultInvoiceTemplate = createAsyncThunk<
  InvoiceTemplate,
  Partial<ThunkArg<{ id: string }, InvoiceTemplate>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/setDefault", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  const id = String(data?.id);
  let lastError: unknown = null;

  for (let attempt = 0; attempt < DEFAULT_BUSY_TRIES; attempt += 1) {
    try {
      const response = await Axios.patch(`${path(id)}/default`, {});
      const template = mapTemplateFromApi(response.data?.data);
      onSuccess?.(template);
      return template;
    } catch (error) {
      lastError = error;
      if (templateErrorCode(error) !== TEMPLATE_ERROR.defaultBusy) break;
      // A short pause, growing a little, so two screens retrying together do not keep
      // colliding on the same beat.
      if (attempt < DEFAULT_BUSY_TRIES - 1) {
        await new Promise((resolve) => setTimeout(resolve, DEFAULT_BUSY_WAIT_MS * (attempt + 1)));
      }
    }
  }

  onFailure?.(lastError);
  // After several tries it is worth saying something. A still-contended default has its
  // own "please try again" wording, which `templateErrorMessage` supplies from the code.
  return rejectWithValue({
    message: templateErrorMessage(lastError, "Couldn't make that the default template"),
  });
});

export const reqToDeleteInvoiceTemplate = createAsyncThunk<
  { id: string },
  Partial<ThunkArg<{ id: string; replacementDefaultId?: string | null }, { id: string }>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/delete", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const id = String(data?.id);
    // The replacement default travels in the body, not the query string: naming which
    // template takes over is part of the decision, not a filter on it. Nothing is sent
    // when there is none — the server refuses a JSON content type with an empty body,
    // so an empty object would have to be spelled out rather than left implied.
    await Axios.delete(
      path(id),
      data?.replacementDefaultId
        ? { data: { replacement_default_id: Number(data.replacementDefaultId) } }
        : undefined,
    );
    const result = { id };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: templateErrorMessage(error, "Couldn't delete that template") });
  }
});

export const reqToUploadInvoiceTemplateLogo = createAsyncThunk<
  InvoiceTemplate,
  Partial<ThunkArg<{ id: string; file: File }, InvoiceTemplate>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/uploadLogo", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const body = new FormData();
    if (data?.file) body.append("file", data.file, data.file.name);
    // No Content-Type is set by hand: the browser has to add the multipart boundary,
    // and naming the type without it makes the request unreadable to the server.
    const response = await Axios.post(`${path(String(data?.id))}/logo`, body);
    const template = mapTemplateFromApi(response.data?.data);
    onSuccess?.(template);
    return template;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: templateErrorMessage(error, "Couldn't upload that logo") });
  }
});

export const reqToDeleteInvoiceTemplateLogo = createAsyncThunk<
  InvoiceTemplate,
  Partial<ThunkArg<{ id: string }, InvoiceTemplate>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/deleteLogo", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.delete(`${path(String(data?.id))}/logo`);
    const template = mapTemplateFromApi(response.data?.data);
    onSuccess?.(template);
    return template;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: templateErrorMessage(error, "Couldn't remove that logo") });
  }
});

// A short-lived signed link to the stored logo. Never kept in state: it expires, and a
// stale one in a re-render would show a broken image.
export const reqToGetInvoiceTemplateLogoLink = createAsyncThunk<
  { url: string; expiresAt: string | null },
  Partial<ThunkArg<{ id: string }, { url: string; expiresAt: string | null }>>,
  { rejectValue: { message: string } }
>("invoiceTemplates/logoLink", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(`${path(String(data?.id))}/logo`);
    const body = response.data?.data ?? {};
    const result = { url: String(body.url ?? ""), expiresAt: body.expires_at ?? null };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: templateErrorMessage(error, "Couldn't open that logo") });
  }
});

// Setting one template as the default clears the flag on whichever held it, so a row
// coming back as the default is applied to every other row too. Without this the list
// would briefly show two defaults until the next fetch.
const applyTemplate = (state: InvoiceTemplatesState, template: InvoiceTemplate) => {
  const index = state.templates.findIndex((row) => row.id === template.id);
  if (index === -1) {
    state.templates.push(template);
  } else {
    state.templates[index] = template;
  }
  if (template.isDefault) {
    state.templates = state.templates.map((row) =>
      row.id === template.id ? row : { ...row, isDefault: false },
    );
  }
};

const saving = [reqToCreateInvoiceTemplate, reqToUpdateInvoiceTemplate];
const acting = [reqToSetDefaultInvoiceTemplate, reqToDeleteInvoiceTemplate];
const uploading = [reqToUploadInvoiceTemplateLogo, reqToDeleteInvoiceTemplateLogo];

const invoiceTemplatesSlice = createSlice({
  name: "invoiceTemplates",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(reqToGetInvoiceTemplates.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetInvoiceTemplates.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.isLoaded = true;
      state.templates = action.payload.templates;
      state.meta = action.payload.meta;
    });
    builder.addCase(reqToGetInvoiceTemplates.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    // Create and update both answer with the whole template, so the row is put in
    // place rather than left stale until the next fetch.
    saving.forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.error = null;
        applyTemplate(state, action.payload as InvoiceTemplate);
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });

    acting.forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isActing = true;
        state.error = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isActing = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });
    builder.addCase(reqToSetDefaultInvoiceTemplate.fulfilled, (state, action) => {
      state.isActing = false;
      state.error = null;
      applyTemplate(state, action.payload);
    });
    builder.addCase(reqToDeleteInvoiceTemplate.fulfilled, (state, action) => {
      state.isActing = false;
      state.error = null;
      state.templates = state.templates.filter((row) => row.id !== action.payload.id);
      // Deleting the default promotes the replacement on the server. Which row that is
      // isn't in this response, so the list is re-read by the screen rather than
      // guessed at here.
    });

    uploading.forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isUploading = true;
        state.error = null;
      });
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isUploading = false;
        state.error = null;
        applyTemplate(state, action.payload as InvoiceTemplate);
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isUploading = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });
  },
});

export default invoiceTemplatesSlice.reducer;
