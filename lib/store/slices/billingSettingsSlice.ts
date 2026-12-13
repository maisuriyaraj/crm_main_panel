import axios from "axios";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import type { ThunkArg } from "./leadAttachmentsSlice";

// How this organization invoices its own clients: its billing identity, invoice
// numbering, tax rates, invoice email wording and payment gateway keys.
//
// Not the same thing as `billingSlice`, which is what OrbitOps charges this
// organization. Nothing here creates or sends an invoice: the invoice screens do not
// exist yet, so this is configuration held ready for them.

export interface BankDetails {
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  ifsc: string | null;
  branch: string | null;
  upi_id: string | null;
  notes: string | null;
}

export interface BillingCompany {
  legalName: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postalCode: string | null;
  country: string | null;
  stateCode: string | null;
  stateName: string | null;
  taxId: string | null;
  defaultCurrency: string;
  defaultPaymentTermsDays: number;
  bankDetails: BankDetails | null;
  invoicePrefix: string;
  requireApproval: boolean;
  // What the invoice feature would still need before it could issue anything.
  missing: string[];
  ready: boolean;
  nextInvoiceNumber: string | null;
  currencies: string[];
  states: Array<{ code: string; name: string }>;
  notes: string[];
}

// What the company form sends. Text left out is cleared, as the API replaces the
// section as a whole.
export interface BillingCompanyInput {
  legal_name: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postal_code: string | null;
  country: string | null;
  state_code?: string | null;
  tax_id: string | null;
  default_currency?: string;
  default_payment_terms_days?: number;
  bank_details?: Partial<BankDetails> | null;
  invoice_prefix?: string;
  require_approval?: boolean;
}

export interface TaxRate {
  id: string;
  name: string;
  rateBp: number;
  ratePercent: number;
  isDefault: boolean;
  active: boolean;
}

export interface EmailTemplate {
  key: string;
  label: string;
  describes: string;
  subject: string;
  body: string;
  customised: boolean;
  defaultSubject: string;
  defaultBody: string;
}

export interface Placeholder {
  token: string;
  describes: string;
}

export interface PaymentGateway {
  provider: string;
  configured: boolean;
  keyIdMasked: string | null;
  hasSecret: boolean;
  // PayPal only, and undefined for the others. PayPal signs nothing, so it is verified
  // by posting each event back to PayPal with the endpoint id it issued — without that
  // id saved, a PayPal payment cannot be recorded by itself. The id is never read back,
  // only whether one is stored.
  hasWebhookId?: boolean;
  // Only one gateway collects at a time: switching one on switches the others off.
  active: boolean;
  // BI-P4. The address to paste into the gateway's own dashboard, and whether OrbitOps
  // can verify that gateway's webhooks on this deployment.
  webhookUrl: string | null;
  webhookReady: boolean;
  webhookBlockedReason: string | null;
}

// ─── BI-P5: the SMS account reminder texts are sent from ─────────────────────

export interface SmsSettings {
  provider: string;
  configured: boolean;
  accountSidMasked: string | null;
  hasAuthToken: boolean;
  // Shown in full, unlike the token: the organization needs to check which number its
  // clients see, and every client who gets a text sees it anyway.
  fromNumber: string | null;
  active: boolean;
  // Whether a text could actually be sent right now. False while anything is missing,
  // even with the switch on — which is what the reminders tab reads.
  ready: boolean;
  providers: string[];
  note: string | null;
  updatedAt: string | null;
}

// ─── BI-P5: when the organization chases an unpaid invoice ───────────────────

export type ReminderKind = "before_due" | "on_due" | "after_due";

export interface ReminderRule {
  id: string;
  kind: ReminderKind;
  offsetDays: number;
  channel: "email" | "sms";
  active: boolean;
  moment: string;
  description: string;
  // False for a text rule until this organization has saved its own SMS account: such a
  // rule is kept and skipped rather than silently dropped or reported as sent.
  deliverable: boolean;
  notDeliverableReason: string | null;
}

// ─── BI-P6: what the organization charges for paying late ────────────────────

export type LateFeeFrequency = "once" | "daily" | "monthly";

export interface LateFeeRule {
  enabled: boolean;
  mode: "flat" | "percent";
  amountMinor: number;
  // Basis points: 150 is 1.5%.
  percentBp: number;
  frequency: LateFeeFrequency;
  graceDays: number;
  // The ceiling on one invoice's fees, as a percentage of its total; 0 is no ceiling.
  maxPercentBp: number;
  effective: boolean;
  description: string;
  currency: string;
}

interface BillingSettingsState {
  company: BillingCompany | null;
  taxRates: TaxRate[];
  templates: EmailTemplate[];
  placeholders: Placeholder[];
  gateways: PaymentGateway[];
  // BI-P5. Empty until the tab loads them; the server seeds the SRS's three (3 days
  // before, on the due date, 7 days after) the first time an organization has none.
  reminderRules: ReminderRule[];
  // Whether this organization can deliver an SMS reminder: true once it has saved its
  // own SMS account. Said by the server rather than worked out here, so the reminders
  // tab and the job cannot disagree.
  smsSupported: boolean;
  // BI-P5. Null until the SMS tab loads it.
  smsSettings: SmsSettings | null;
  // BI-P6. Null until the tab loads it.
  lateFeeRule: LateFeeRule | null;
  accounting: AccountingConnection[];
  syncItems: AccountingSyncItem[];
  // GST e-invoicing (BI-X6): null until the tab has read it, so the tab can tell "not
  // loaded" from "set up but switched off".
  einvoicing: EinvoicingSettings | null;
  einvoices: EinvoiceRow[];
  // Empty until the invoice feature can produce a document to push, which is what the
  // tab uses to explain why nothing syncs.
  syncableEntities: string[];
  accountingNotes: string[];
  isLoaded: boolean;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
}

const initialState: BillingSettingsState = {
  company: null,
  taxRates: [],
  templates: [],
  placeholders: [],
  gateways: [],
  reminderRules: [],
  smsSupported: false,
  smsSettings: null,
  lateFeeRule: null,
  accounting: [],
  syncItems: [],
  einvoicing: null,
  einvoices: [],
  syncableEntities: [],
  accountingNotes: [],
  isLoaded: false,
  isLoading: false,
  isSaving: false,
  error: null,
};

type Row = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" && value.length > 0 ? value : null);
const num = (value: unknown) => Number(value ?? 0);

const messageOf = (error: unknown, fallback: string) =>
  (axios.isAxiosError(error) && (error.response?.data as { message?: string } | undefined)?.message) || fallback;

const mapCompany = (row: Row): BillingCompany => ({
  legalName: text(row.legal_name),
  addressLine1: text(row.address_line1),
  addressLine2: text(row.address_line2),
  city: text(row.city),
  postalCode: text(row.postal_code),
  country: text(row.country),
  stateCode: text(row.state_code),
  stateName: text(row.state_name),
  taxId: text(row.tax_id),
  defaultCurrency: (row.default_currency as string) ?? "INR",
  defaultPaymentTermsDays: num(row.default_payment_terms_days),
  bankDetails: (row.bank_details as BankDetails) ?? null,
  invoicePrefix: (row.invoice_prefix as string) ?? "INV",
  requireApproval: row.require_approval === true,
  missing: (row.missing as string[]) ?? [],
  ready: row.ready === true,
  nextInvoiceNumber: text((row.next_invoice_number as Row | undefined)?.number),
  currencies: ((row.options as Row | undefined)?.currencies as string[]) ?? [],
  states: ((row.options as Row | undefined)?.states as Array<{ code: string; name: string }>) ?? [],
  notes: (row.notes as string[]) ?? [],
});

const mapTaxRate = (row: Row): TaxRate => ({
  id: String(row.id),
  name: (row.name as string) ?? "",
  rateBp: num(row.rate_bp),
  ratePercent: num(row.rate_percent),
  isDefault: row.is_default === true,
  active: row.active === true,
});

const mapTemplate = (row: Row): EmailTemplate => ({
  key: (row.key as string) ?? "",
  label: (row.label as string) ?? "",
  describes: (row.describes as string) ?? "",
  subject: (row.subject as string) ?? "",
  body: (row.body as string) ?? "",
  customised: row.customised === true,
  defaultSubject: (row.default_subject as string) ?? "",
  defaultBody: (row.default_body as string) ?? "",
});

const mapGateway = (row: Row): PaymentGateway => ({
  provider: (row.provider as string) ?? "",
  configured: row.configured === true,
  keyIdMasked: text(row.key_id_masked),
  hasSecret: row.has_secret === true,
  // Sent for PayPal only, so it is left undefined rather than false for the others:
  // "this gateway has no webhook id" and "this gateway needs none" are different things.
  ...(row.has_webhook_id === undefined ? {} : { hasWebhookId: row.has_webhook_id === true }),
  active: row.active === true,
  // BI-P4. Where this gateway's webhook has to be pointed, and whether this deployment
  // can verify it at all. Without a working webhook a client pays and the invoice is
  // never marked paid, so the tab has to be able to say so.
  webhookUrl: text(row.webhook_url),
  webhookReady: row.webhook_ready === true,
  webhookBlockedReason: text(row.webhook_blocked_reason),
});

const mapSmsSettings = (row: Row): SmsSettings => ({
  provider: (row.provider as string) ?? "twilio",
  configured: row.configured === true,
  accountSidMasked: text(row.account_sid_masked),
  hasAuthToken: row.has_auth_token === true,
  fromNumber: text(row.from_number),
  active: row.active === true,
  ready: row.ready === true,
  providers: Array.isArray((row.options as Row)?.providers) ? ((row.options as Row).providers as string[]) : [],
  note: text(row.note),
  updatedAt: text(row.updated_at),
});

// ─── BI-P5: the reminder schedule ────────────────────────────────────────────

const mapReminderRule = (row: Row): ReminderRule => ({
  id: String(row.id ?? ""),
  kind: (row.kind ?? "before_due") as ReminderKind,
  offsetDays: Number(row.offset_days ?? 0) || 0,
  channel: (row.channel ?? "email") as "email" | "sms",
  active: row.active === true,
  moment: (row.moment as string) ?? "",
  // In words, from the server, so every screen says the same thing about a moment.
  description: (row.description as string) ?? "",
  deliverable: row.deliverable === true,
  notDeliverableReason: text(row.not_deliverable_reason),
});

// ─── BI-P6: the late fee rule ────────────────────────────────────────────────

const mapLateFeeRule = (row: Row): LateFeeRule => ({
  enabled: row.enabled === true,
  mode: (row.mode ?? "percent") as "flat" | "percent",
  amountMinor: Number(row.amount_minor ?? 0) || 0,
  percentBp: Number(row.percent_bp ?? 0) || 0,
  frequency: (row.frequency ?? "once") as LateFeeFrequency,
  graceDays: Number(row.grace_days ?? 0) || 0,
  maxPercentBp: Number(row.max_percent_bp ?? 0) || 0,
  // Whether the rule as saved would actually charge anything: switched on but set to
  // zero charges nobody, and the tab says so rather than letting a tenant believe fees
  // are being applied.
  effective: row.effective === true,
  description: (row.description as string) ?? "",
  currency: (row.currency as string) ?? "INR",
});

// ─── Company ─────────────────────────────────────────────────────────────────

export const reqToGetBillingCompany = createAsyncThunk<
  BillingCompany,
  Partial<ThunkArg<null, BillingCompany>>,
  { rejectValue: { message: string } }
>("billingSettings/getCompany", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsCompany);
    const result = mapCompany(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your billing settings") });
  }
});

export const reqToSaveBillingCompany = createAsyncThunk<
  BillingCompany,
  Partial<ThunkArg<BillingCompanyInput, BillingCompany>>,
  { rejectValue: { message: string } }
>("billingSettings/saveCompany", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.put(apiRoutes.billingSettingsCompany, data ?? {});
    const result = mapCompany(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save your billing settings") });
  }
});

// ─── Tax rates ───────────────────────────────────────────────────────────────

export const reqToGetTaxRates = createAsyncThunk<
  TaxRate[],
  Partial<ThunkArg<null, TaxRate[]>>,
  { rejectValue: { message: string } }
>("billingSettings/getTaxRates", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsTaxRates);
    const result = ((response.data?.data ?? []) as Row[]).map(mapTaxRate);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your tax rates") });
  }
});

export interface TaxRateInput {
  name?: string;
  rate_bp?: number;
  is_default?: boolean;
  active?: boolean;
}

export const reqToCreateTaxRate = createAsyncThunk<
  TaxRate,
  Partial<ThunkArg<TaxRateInput, TaxRate>>,
  { rejectValue: { message: string } }
>("billingSettings/createTaxRate", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.billingSettingsTaxRates, data ?? {});
    const result = mapTaxRate(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't add that tax rate") });
  }
});

export const reqToUpdateTaxRate = createAsyncThunk<
  TaxRate,
  Partial<ThunkArg<{ id: string; values: TaxRateInput }, TaxRate>>,
  { rejectValue: { message: string } }
>("billingSettings/updateTaxRate", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.patch(`${apiRoutes.billingSettingsTaxRates}/${data?.id}`, data?.values ?? {});
    const result = mapTaxRate(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save that tax rate") });
  }
});

export const reqToDeleteTaxRate = createAsyncThunk<
  { id: string },
  Partial<ThunkArg<{ id: string }, { id: string }>>,
  { rejectValue: { message: string } }
>("billingSettings/deleteTaxRate", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    await Axios.delete(`${apiRoutes.billingSettingsTaxRates}/${data?.id}`);
    const result = { id: String(data?.id) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't remove that tax rate") });
  }
});

// ─── Email templates ─────────────────────────────────────────────────────────

type TemplatesResult = { templates: EmailTemplate[]; placeholders: Placeholder[] };

export const reqToGetEmailTemplates = createAsyncThunk<
  TemplatesResult,
  Partial<ThunkArg<null, TemplatesResult>>,
  { rejectValue: { message: string } }
>("billingSettings/getEmailTemplates", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsEmailTemplates);
    const body = (response.data?.data ?? {}) as Row;
    const result: TemplatesResult = {
      templates: ((body.templates ?? []) as Row[]).map(mapTemplate),
      placeholders: (body.placeholders as Placeholder[]) ?? [],
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your invoice emails") });
  }
});

export const reqToSaveEmailTemplate = createAsyncThunk<
  EmailTemplate,
  Partial<ThunkArg<{ key: string; subject: string; body: string }, EmailTemplate>>,
  { rejectValue: { message: string } }
>("billingSettings/saveEmailTemplate", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.put(`${apiRoutes.billingSettingsEmailTemplates}/${data?.key}`, {
      subject: data?.subject,
      body: data?.body,
    });
    const result = mapTemplate(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save that email") });
  }
});

// Goes back to the built-in wording by removing this organization's own copy.
export const reqToResetEmailTemplate = createAsyncThunk<
  EmailTemplate,
  Partial<ThunkArg<{ key: string }, EmailTemplate>>,
  { rejectValue: { message: string } }
>("billingSettings/resetEmailTemplate", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.delete(`${apiRoutes.billingSettingsEmailTemplates}/${data?.key}`);
    const result = mapTemplate(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't reset that email") });
  }
});

// ─── Payment gateways ────────────────────────────────────────────────────────

export const reqToGetPaymentGateways = createAsyncThunk<
  PaymentGateway[],
  Partial<ThunkArg<null, PaymentGateway[]>>,
  { rejectValue: { message: string } }
>("billingSettings/getPaymentGateways", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsPaymentGateways);
    const body = (response.data?.data ?? {}) as Row;
    const result = ((body.gateways ?? []) as Row[]).map(mapGateway);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your payment gateways") });
  }
});

// The secret is write-only: it is sent, never read back, so it is left out of a save
// that only changes the key id or the switch.
export const reqToSavePaymentGateway = createAsyncThunk<
  PaymentGateway,
  Partial<ThunkArg<{ provider: string; key_id?: string | null; key_secret?: string; active?: boolean }, PaymentGateway>>,
  { rejectValue: { message: string } }
>("billingSettings/savePaymentGateway", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const { provider, ...values } = data ?? { provider: "" };
    const response = await Axios.put(`${apiRoutes.billingSettingsPaymentGateways}/${provider}`, values);
    const result = mapGateway(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save those gateway keys") });
  }
});

export const reqToDeletePaymentGateway = createAsyncThunk<
  PaymentGateway,
  Partial<ThunkArg<{ provider: string }, PaymentGateway>>,
  { rejectValue: { message: string } }
>("billingSettings/deletePaymentGateway", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.delete(`${apiRoutes.billingSettingsPaymentGateways}/${data?.provider}`);
    const result = mapGateway(response.data?.data ?? { provider: data?.provider });
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't remove those gateway keys") });
  }
});

// ─── Invoice reminders (SRS 7.5, BI-P5) ──────────────────────────────────────

// The organization's own schedule for chasing unpaid invoices. The server seeds the
// SRS's three moments the first time there are none, so a tab that has never been
// opened still shows a sensible schedule rather than an empty list.
export const reqToGetReminderRules = createAsyncThunk<
  { rules: ReminderRule[]; smsSupported: boolean },
  Partial<ThunkArg<void, { rules: ReminderRule[]; smsSupported: boolean }>>,
  { rejectValue: { message: string } }
>("billingSettings/getReminderRules", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsReminders);
    const body = (response.data?.data ?? {}) as Row;
    const result = {
      rules: Array.isArray(body.rules) ? (body.rules as Row[]).map(mapReminderRule) : [],
      smsSupported: body.sms_supported === true,
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your reminders") });
  }
});

export const reqToCreateReminderRule = createAsyncThunk<
  ReminderRule,
  Partial<ThunkArg<{ kind: ReminderKind; offset_days?: number; channel?: string; active?: boolean }, ReminderRule>>,
  { rejectValue: { message: string } }
>("billingSettings/createReminderRule", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.billingSettingsReminders, data ?? {});
    const result = mapReminderRule(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't add that reminder") });
  }
});

export const reqToUpdateReminderRule = createAsyncThunk<
  ReminderRule,
  Partial<ThunkArg<{ id: string; kind?: ReminderKind; offset_days?: number; channel?: string; active?: boolean }, ReminderRule>>,
  { rejectValue: { message: string } }
>("billingSettings/updateReminderRule", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const { id, ...values } = data ?? { id: "" };
    const response = await Axios.patch(`${apiRoutes.billingSettingsReminders}/${id}`, values);
    const result = mapReminderRule(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't change that reminder") });
  }
});

// The rule goes; what it already sent stays on each invoice's record. Answers the id so
// the reducer can drop the row without reloading the list.
export const reqToDeleteReminderRule = createAsyncThunk<
  { id: string },
  Partial<ThunkArg<{ id: string }, { id: string }>>,
  { rejectValue: { message: string } }
>("billingSettings/deleteReminderRule", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    await Axios.delete(`${apiRoutes.billingSettingsReminders}/${data?.id}`);
    const result = { id: String(data?.id ?? "") };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't remove that reminder") });
  }
});

// ─── Late fees (SRS 7.5, BI-P6) ──────────────────────────────────────────────

export const reqToGetLateFeeRule = createAsyncThunk<
  LateFeeRule,
  Partial<ThunkArg<void, LateFeeRule>>,
  { rejectValue: { message: string } }
>("billingSettings/getLateFeeRule", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsLateFee);
    const result = mapLateFeeRule(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your late fee rule") });
  }
});

// Switching this on starts charging clients money unattended, which is why the tab
// confirms it rather than saving on a toggle.
export const reqToSaveLateFeeRule = createAsyncThunk<
  LateFeeRule,
  Partial<ThunkArg<{
    late_fee_enabled?: boolean;
    late_fee_mode?: string;
    late_fee_amount_minor?: number;
    late_fee_percent_bp?: number;
    late_fee_frequency?: string;
    late_fee_grace_days?: number;
    late_fee_max_percent_bp?: number;
  }, LateFeeRule>>,
  { rejectValue: { message: string } }
>("billingSettings/saveLateFeeRule", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.put(apiRoutes.billingSettingsLateFee, data ?? {});
    const result = mapLateFeeRule(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save your late fee rule") });
  }
});

// ─── BI-P5: the SMS account ──────────────────────────────────────────────────
// The auth token is written only, never read back, so a save sends it only when it was
// typed — the same rule the payment gateway keys follow.

export const reqToGetSmsSettings = createAsyncThunk<
  SmsSettings,
  Partial<ThunkArg<void, SmsSettings>>,
  { rejectValue: { message: string } }
>("billingSettings/getSmsSettings", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsSms);
    const result = mapSmsSettings(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your SMS settings") });
  }
});

export const reqToSaveSmsSettings = createAsyncThunk<
  SmsSettings,
  Partial<ThunkArg<{
    provider?: string;
    account_sid?: string;
    auth_token?: string;
    from_number?: string;
    active?: boolean;
  }, SmsSettings>>,
  { rejectValue: { message: string } }
>("billingSettings/saveSmsSettings", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.put(apiRoutes.billingSettingsSms, data ?? {});
    const result = mapSmsSettings(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save your SMS settings") });
  }
});

export const reqToDeleteSmsSettings = createAsyncThunk<
  SmsSettings,
  Partial<ThunkArg<void, SmsSettings>>,
  { rejectValue: { message: string } }
>("billingSettings/deleteSmsSettings", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.delete(apiRoutes.billingSettingsSms);
    const result = mapSmsSettings(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't remove your SMS settings") });
  }
});

// ─── Accounting sync (BI-S4) ─────────────────────────────────────────────────
// The tenant's own Zoho Books, QuickBooks or Tally. Credentials belong to the tenant
// and are never read back: a connection only says which fields are filled in.

export interface AccountingConnection {
  provider: string;
  label: string;
  // "api" talks to the provider; "file" (Tally) means OrbitOps builds a voucher file
  // the tenant imports itself, so there is nothing to push or test.
  kind: "api" | "file";
  connected: boolean;
  status: string;
  externalOrgId: string | null;
  externalOrgIdLabel: string | null;
  needsExternalOrgId: boolean;
  credentialFields: string[];
  credentials: Record<string, "set" | "missing">;
  settings: Record<string, string | number | boolean | null>;
  settingFields: string[];
  missingSettings: string[];
  autoSync: boolean;
  connectedAt: string | null;
  lastCheckedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  counts: Record<string, number>;
}

export interface AccountingSyncItem {
  id: string;
  provider: string;
  entity: string;
  entityId: string;
  status: string;
  attempts: number;
  externalId: string | null;
  externalNumber: string | null;
  lastError: string | null;
  lastErrorCode: string | null;
  syncedAt: string | null;
}

const mapConnection = (row: Row): AccountingConnection => ({
  provider: (row.provider as string) ?? "",
  label: (row.label as string) ?? "",
  kind: (row.kind as "api" | "file") ?? "api",
  connected: row.connected === true,
  status: (row.status as string) ?? "disconnected",
  externalOrgId: text(row.external_org_id),
  externalOrgIdLabel: text(row.external_org_id_label),
  needsExternalOrgId: row.needs_external_org_id === true,
  credentialFields: (row.credential_fields as string[]) ?? [],
  credentials: (row.credentials as Record<string, "set" | "missing">) ?? {},
  settings: (row.settings as Record<string, string | number | boolean | null>) ?? {},
  settingFields: (row.setting_fields as string[]) ?? [],
  missingSettings: (row.missing_settings as string[]) ?? [],
  autoSync: row.auto_sync === true,
  connectedAt: text(row.connected_at),
  lastCheckedAt: text(row.last_checked_at),
  lastSyncedAt: text(row.last_synced_at),
  lastError: text(row.last_error),
  counts: (row.counts as Record<string, number>) ?? {},
});

const mapSyncItem = (row: Row): AccountingSyncItem => ({
  id: String(row.id),
  provider: (row.provider as string) ?? "",
  entity: (row.entity as string) ?? "",
  entityId: String(row.entity_id ?? ""),
  status: (row.status as string) ?? "pending",
  attempts: num(row.attempts),
  externalId: text(row.external_id),
  externalNumber: text(row.external_number),
  lastError: text(row.last_error),
  lastErrorCode: text(row.last_error_code),
  syncedAt: text(row.synced_at),
});

type AccountingResult = {
  connections: AccountingConnection[];
  syncableEntities: string[];
  readyToSync: boolean;
  notes: string[];
};

export const reqToGetAccounting = createAsyncThunk<
  AccountingResult,
  Partial<ThunkArg<null, AccountingResult>>,
  { rejectValue: { message: string } }
>("billingSettings/getAccounting", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsAccounting);
    const body = (response.data?.data ?? {}) as Row;
    const result: AccountingResult = {
      connections: ((body.connections ?? []) as Row[]).map(mapConnection),
      syncableEntities: (body.syncable_entities as string[]) ?? [],
      readyToSync: body.ready_to_sync === true,
      notes: (body.notes as string[]) ?? [],
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your accounting connections") });
  }
});

export interface ConnectAccountingInput {
  provider: string;
  credentials?: Record<string, string>;
  external_org_id?: string | null;
  settings?: Record<string, string | number | boolean | null>;
  auto_sync?: boolean;
}

export const reqToConnectAccounting = createAsyncThunk<
  AccountingConnection,
  Partial<ThunkArg<ConnectAccountingInput, AccountingConnection>>,
  { rejectValue: { message: string } }
>("billingSettings/connectAccounting", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const { provider, ...values } = data ?? { provider: "" };
    const response = await Axios.put(`${apiRoutes.billingSettingsAccounting}/${provider}`, values);
    const result = mapConnection(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't connect that accounting software") });
  }
});

export const reqToUpdateAccountingSettings = createAsyncThunk<
  AccountingConnection,
  Partial<ThunkArg<{ provider: string; settings?: Record<string, string | number | boolean | null>; auto_sync?: boolean }, AccountingConnection>>,
  { rejectValue: { message: string } }
>("billingSettings/updateAccountingSettings", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const { provider, ...values } = data ?? { provider: "" };
    const response = await Axios.patch(`${apiRoutes.billingSettingsAccounting}/${provider}`, values);
    const result = mapConnection(response.data?.data ?? {});
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save those accounting settings") });
  }
});

// Read-only at the provider: it confirms the credentials and changes nothing in the
// tenant's books.
export const reqToTestAccounting = createAsyncThunk<
  { provider: string; ok: boolean; message: string },
  Partial<ThunkArg<{ provider: string }, { provider: string; ok: boolean; message: string }>>,
  { rejectValue: { message: string } }
>("billingSettings/testAccounting", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${apiRoutes.billingSettingsAccounting}/${data?.provider}/test`);
    const body = (response.data?.data ?? {}) as Row;
    const result = {
      provider: (body.provider as string) ?? String(data?.provider),
      ok: body.ok === true,
      message: (body.message as string) ?? "The connection works.",
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't reach that accounting software") });
  }
});

export const reqToDisconnectAccounting = createAsyncThunk<
  AccountingConnection,
  Partial<ThunkArg<{ provider: string }, AccountingConnection>>,
  { rejectValue: { message: string } }
>("billingSettings/disconnectAccounting", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.delete(`${apiRoutes.billingSettingsAccounting}/${data?.provider}`);
    const result = mapConnection(response.data?.data ?? { provider: data?.provider });
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't disconnect that accounting software") });
  }
});

export const reqToGetAccountingSyncItems = createAsyncThunk<
  AccountingSyncItem[],
  Partial<ThunkArg<{ provider?: string; status?: string } | null, AccountingSyncItem[]>>,
  { rejectValue: { message: string } }
>("billingSettings/getAccountingSyncItems", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const params: Record<string, string> = {};
    if (data?.provider) params.provider = data.provider;
    if (data?.status) params.status = data.status;
    const response = await Axios.get(apiRoutes.billingSettingsAccountingItems, { params });
    const result = ((response.data?.data ?? []) as Row[]).map(mapSyncItem);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load the sync history") });
  }
});

// Queues everything that failed for one provider again.
export const reqToRetryAccountingSync = createAsyncThunk<
  { queued: number },
  Partial<ThunkArg<{ provider: string }, { queued: number }>>,
  { rejectValue: { message: string } }
>("billingSettings/retryAccountingSync", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(`${apiRoutes.billingSettingsAccounting}/${data?.provider}/retry`);
    const result = { queued: num((response.data?.data ?? {}).queued) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't queue those records again") });
  }
});

// ─── GST e-invoicing (SRS 7.6, BI-X6) ───────────────────────────────────────
//
// The organization's own registration on the Indian GST portal. The IRP credentials are
// write-only here as well as on the server: each field says whether it is stored and
// stays blank, so saving a username alone cannot wipe the password.

export interface EinvoicingSettings {
  enabled: boolean;
  provider: string;
  gstin: string | null;
  gstinValid: boolean | null;
  // Per credential field: "set" or "missing". A value is never returned.
  credentials: Record<string, string>;
  credentialsComplete: boolean;
  credentialsMissing: string[];
  autoSubmit: boolean;
  minimumInvoiceTotalMinor: number | null;
  // Whether an invoice sent right now would actually be registered.
  ready: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
  lastErrorCode: string | null;
  counts: Record<string, number>;
  options: {
    providers: { value: string; label: string }[];
    credentialFields: string[];
    cancelReasons: { code: string; label: string }[];
    cancelWindowHours: number;
  };
  notes: string[];
}

export interface EinvoiceRow {
  status: string;
  irn: string | null;
  ackNo: string | null;
  ackDate: string | null;
  signedQrCode: string | null;
  attempts: number;
  lastError: string | null;
  lastErrorCode: string | null;
  portalErrors: { code: string | null; message: string }[] | null;
  registeredAt: string | null;
  cancelledAt: string | null;
  canCancel: boolean;
  invoice: {
    id: string;
    invoiceNumber: string | null;
    issueDate: string | null;
    totalMinor: number;
    currency: string;
    status: string;
  } | null;
}

const mapEinvoiceRecord = (row: Row) => ({
  status: (row.status as string) ?? "pending",
  irn: text(row.irn),
  ackNo: text(row.ack_no),
  ackDate: text(row.ack_date),
  signedQrCode: text(row.signed_qr_code),
  attempts: num(row.attempts),
  lastError: text(row.last_error),
  lastErrorCode: text(row.last_error_code),
  portalErrors: Array.isArray(row.portal_errors)
    ? (row.portal_errors as { code: string | null; message: string }[])
    : null,
  registeredAt: text(row.registered_at),
  cancelledAt: text(row.cancelled_at),
  canCancel: row.can_cancel === true,
});

const mapEinvoicing = (row: Row): EinvoicingSettings => {
  const options = (row.options ?? {}) as Row;
  return {
    enabled: row.enabled === true,
    provider: (row.provider as string) ?? "sandbox",
    gstin: text(row.gstin),
    gstinValid: typeof row.gstin_valid === "boolean" ? row.gstin_valid : null,
    credentials: (row.credentials as Record<string, string>) ?? {},
    credentialsComplete: row.credentials_complete === true,
    credentialsMissing: (row.credentials_missing as string[]) ?? [],
    autoSubmit: row.auto_submit === true,
    minimumInvoiceTotalMinor:
      row.minimum_invoice_total_minor === null || row.minimum_invoice_total_minor === undefined
        ? null
        : num(row.minimum_invoice_total_minor),
    ready: row.ready === true,
    lastCheckedAt: text(row.last_checked_at),
    lastError: text(row.last_error),
    lastErrorCode: text(row.last_error_code),
    counts: (row.counts as Record<string, number>) ?? {},
    options: {
      providers: (options.providers as { value: string; label: string }[]) ?? [],
      credentialFields: (options.credential_fields as string[]) ?? [],
      cancelReasons: (options.cancel_reasons as { code: string; label: string }[]) ?? [],
      cancelWindowHours: num(options.cancel_window_hours),
    },
    notes: (row.notes as string[]) ?? [],
  };
};

export const reqToGetEinvoicing = createAsyncThunk<
  EinvoicingSettings,
  Partial<ThunkArg<null, EinvoicingSettings>>,
  { rejectValue: { message: string } }
>("billingSettings/getEinvoicing", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.get(apiRoutes.billingSettingsEinvoicing);
    const result = mapEinvoicing((response.data?.data ?? {}) as Row);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your e-invoicing settings") });
  }
});

export const reqToUpdateEinvoicing = createAsyncThunk<
  EinvoicingSettings,
  Partial<ThunkArg<Record<string, unknown>, EinvoicingSettings>>,
  { rejectValue: { message: string } }
>("billingSettings/updateEinvoicing", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.put(apiRoutes.billingSettingsEinvoicing, data ?? {});
    const result = mapEinvoicing((response.data?.data ?? {}) as Row);
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't save your e-invoicing settings") });
  }
});

export const reqToTestEinvoicing = createAsyncThunk<
  { ok: boolean; message: string },
  Partial<ThunkArg<null, { ok: boolean; message: string }>>,
  { rejectValue: { message: string } }
>("billingSettings/testEinvoicing", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.billingSettingsEinvoicingTest);
    const body = (response.data?.data ?? {}) as Row;
    const result = {
      ok: body.ok === true,
      message: (body.message as string) ?? "The GST portal accepted those credentials.",
    };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "The GST portal refused the connection") });
  }
});

export const reqToGetEinvoices = createAsyncThunk<
  EinvoiceRow[],
  Partial<ThunkArg<{ status?: string } | null, EinvoiceRow[]>>,
  { rejectValue: { message: string } }
>("billingSettings/getEinvoices", async ({ data, onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const params: Record<string, string> = {};
    if (data?.status) params.status = data.status;
    const response = await Axios.get(apiRoutes.billingSettingsEinvoicingInvoices, { params });
    const result = ((response.data?.data ?? []) as Row[]).map((row) => {
      const invoice = (row.invoice ?? null) as Row | null;
      return {
        ...mapEinvoiceRecord(row),
        invoice: invoice
          ? {
              id: String(invoice.id ?? ""),
              invoiceNumber: text(invoice.invoice_number),
              issueDate: text(invoice.issue_date),
              totalMinor: num(invoice.total_minor),
              currency: (invoice.currency as string) ?? "INR",
              status: (invoice.status as string) ?? "",
            }
          : null,
      };
    });
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't load your registered invoices") });
  }
});

export const reqToRetryEinvoices = createAsyncThunk<
  { queued: number },
  Partial<ThunkArg<null, { queued: number }>>,
  { rejectValue: { message: string } }
>("billingSettings/retryEinvoices", async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
  try {
    const response = await Axios.post(apiRoutes.billingSettingsEinvoicingRetry);
    const result = { queued: num((response.data?.data as Row)?.queued) };
    onSuccess?.(result);
    return result;
  } catch (error) {
    onFailure?.(error);
    return rejectWithValue({ message: messageOf(error, "Couldn't send those invoices again") });
  }
});

const billingSettingsSlice = createSlice({
  name: "billingSettings",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(reqToGetBillingCompany.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetBillingCompany.fulfilled, (state, action) => {
      state.isLoading = false;
      state.isLoaded = true;
      state.error = null;
      state.company = action.payload;
    });
    builder.addCase(reqToGetBillingCompany.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToSaveBillingCompany.pending, (state) => {
      state.isSaving = true;
      state.error = null;
    });
    builder.addCase(reqToSaveBillingCompany.fulfilled, (state, action) => {
      state.isSaving = false;
      state.error = null;
      // The save answers with the saved company but without the option lists the
      // read carries, so those are kept.
      state.company = state.company
        ? { ...action.payload, currencies: state.company.currencies, states: state.company.states, notes: state.company.notes, nextInvoiceNumber: state.company.nextInvoiceNumber }
        : action.payload;
    });
    builder.addCase(reqToSaveBillingCompany.rejected, (state, action) => {
      state.isSaving = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetTaxRates.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetTaxRates.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.taxRates = action.payload;
    });
    builder.addCase(reqToGetTaxRates.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetEmailTemplates.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetEmailTemplates.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.templates = action.payload.templates;
      state.placeholders = action.payload.placeholders;
    });
    builder.addCase(reqToGetEmailTemplates.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetPaymentGateways.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetPaymentGateways.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.gateways = action.payload;
    });
    builder.addCase(reqToGetPaymentGateways.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    // Every write answers with the row it changed, so the list is patched in place
    // rather than reloaded: a saved default clears the others, so those tax-rate
    // writes reload instead (see the tab).
    [reqToCreateTaxRate, reqToUpdateTaxRate, reqToDeleteTaxRate, reqToSaveEmailTemplate, reqToResetEmailTemplate, reqToSavePaymentGateway, reqToDeletePaymentGateway].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });

    builder.addCase(reqToUpdateTaxRate.fulfilled, (state, action) => {
      state.isSaving = false;
      state.taxRates = state.taxRates.map((row) => (row.id === action.payload.id ? action.payload : row));
    });
    builder.addCase(reqToCreateTaxRate.fulfilled, (state, action) => {
      state.isSaving = false;
      state.taxRates = [...state.taxRates, action.payload];
    });
    builder.addCase(reqToDeleteTaxRate.fulfilled, (state, action) => {
      state.isSaving = false;
      state.taxRates = state.taxRates.filter((row) => row.id !== action.payload.id);
    });
    [reqToSaveEmailTemplate, reqToResetEmailTemplate].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isSaving = false;
        const saved = action.payload as EmailTemplate;
        state.templates = state.templates.map((row) => (row.key === saved.key ? saved : row));
      });
    });
    [reqToSavePaymentGateway, reqToDeletePaymentGateway].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isSaving = false;
        const saved = action.payload as PaymentGateway;
        state.gateways = state.gateways.map((row) => {
          if (row.provider === saved.provider) return saved;
          // Only one gateway collects at a time (BI-P4): the server switches the others
          // off as one is switched on, so they are switched off here too. Without this
          // the tab would show two gateways marked ready until the next reload — and
          // which one actually collects is not a thing to leave a tenant guessing about.
          return saved.active && row.active ? { ...row, active: false } : row;
        });
      });
    });

    // ─── BI-P5's reminder schedule ───────────────────────────────────────────
    builder.addCase(reqToGetReminderRules.fulfilled, (state, action) => {
      state.reminderRules = action.payload.rules;
      state.smsSupported = action.payload.smsSupported;
    });
    builder.addCase(reqToCreateReminderRule.fulfilled, (state, action) => {
      state.isSaving = false;
      state.reminderRules = [...state.reminderRules, action.payload];
    });
    builder.addCase(reqToUpdateReminderRule.fulfilled, (state, action) => {
      state.isSaving = false;
      const saved = action.payload;
      state.reminderRules = state.reminderRules.map((row) => (row.id === saved.id ? saved : row));
    });
    builder.addCase(reqToDeleteReminderRule.fulfilled, (state, action) => {
      state.isSaving = false;
      state.reminderRules = state.reminderRules.filter((row) => row.id !== action.payload.id);
    });

    // ─── BI-P6's late fee rule ───────────────────────────────────────────────
    builder.addCase(reqToGetLateFeeRule.fulfilled, (state, action) => {
      state.lateFeeRule = action.payload;
    });
    builder.addCase(reqToSaveLateFeeRule.fulfilled, (state, action) => {
      state.isSaving = false;
      state.lateFeeRule = action.payload;
    });

    // BI-P5. `smsSupported` is kept in step with the saved account, so switching SMS on
    // clears the reminders tab's "email only" notice without reloading that tab — the
    // two read the same thing and must not disagree.
    builder.addCase(reqToGetSmsSettings.fulfilled, (state, action) => {
      state.smsSettings = action.payload;
      state.smsSupported = action.payload.ready;
    });
    [reqToSaveSmsSettings, reqToDeleteSmsSettings].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.smsSettings = action.payload;
        state.smsSupported = action.payload.ready;
      });
    });

    // The pending/rejected halves of the writes above, so a failure clears the
    // spinner and shows its message like every other save on this screen.
    [
      reqToCreateReminderRule,
      reqToUpdateReminderRule,
      reqToDeleteReminderRule,
      reqToSaveLateFeeRule,
      reqToSaveSmsSettings,
      reqToDeleteSmsSettings,
    ].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });
    builder.addCase(reqToGetAccounting.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetAccounting.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.accounting = action.payload.connections;
      state.syncableEntities = action.payload.syncableEntities;
      state.accountingNotes = action.payload.notes;
    });
    builder.addCase(reqToGetAccounting.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetAccountingSyncItems.fulfilled, (state, action) => {
      state.syncItems = action.payload;
    });

    // Connecting, saving settings, testing, disconnecting and retrying all share the
    // saving flag; each one that answers with the connection patches that row.
    [reqToConnectAccounting, reqToUpdateAccountingSettings, reqToTestAccounting, reqToDisconnectAccounting, reqToRetryAccountingSync].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });
    [reqToTestAccounting, reqToRetryAccountingSync].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state) => {
        state.isSaving = false;
      });
    });
    [reqToConnectAccounting, reqToUpdateAccountingSettings, reqToDisconnectAccounting].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.isSaving = false;
        const saved = action.payload as AccountingConnection;
        state.accounting = state.accounting.map((row) => (row.provider === saved.provider ? { ...saved, counts: row.counts } : row));
      });
    });

    // GST e-invoicing (BI-X6). The read fills the tab; saving replaces the whole
    // settings object, because the server answers with the saved state and the
    // credential fields' "set"/"missing" flags move with it.
    builder.addCase(reqToGetEinvoicing.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetEinvoicing.fulfilled, (state, action) => {
      state.isLoading = false;
      state.einvoicing = action.payload;
    });
    builder.addCase(reqToGetEinvoicing.rejected, (state, action) => {
      state.isLoading = false;
      state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
    });

    builder.addCase(reqToGetEinvoices.fulfilled, (state, action) => {
      state.einvoices = action.payload;
    });

    [reqToUpdateEinvoicing, reqToTestEinvoicing, reqToRetryEinvoices].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = (action.payload as { message?: string } | undefined)?.message || "An error occurred";
      });
    });
    builder.addCase(reqToUpdateEinvoicing.fulfilled, (state, action) => {
      state.isSaving = false;
      state.einvoicing = action.payload;
    });
    [reqToTestEinvoicing, reqToRetryEinvoices].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state) => {
        state.isSaving = false;
      });
    });
  },
});

export default billingSettingsSlice.reducer;
