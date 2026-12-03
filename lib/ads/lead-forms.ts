import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";

// Lead forms on Meta and Google feeding the CRM: the shapes the API answers, and the
// plain words this panel shows for each of them.
//
// A form collects nothing until its questions are mapped, because a submission names
// its questions by key and nothing says which key holds the email. So the screen's job
// is to make the difference between "watching", "mapped but paused" and "not mapped yet"
// impossible to miss.

// Where a form's answer may be put. `kind: "custom"` is one of the organization's own
// lead fields, and its key is prefixed `custom_fields.`.
export interface LeadFieldTarget {
  key: string;
  label: string;
  kind: "identity" | "contact" | "plain" | "custom";
  field_type?: string;
  // True for Email and Mobile: one of them has to be mapped before a form can be saved.
  required_one_of: boolean;
}

export interface LeadFormQuestion {
  key: string;
  label: string | null;
  type: string | null;
}

export interface LeadFormMapping {
  id: string;
  provider: AdProvider;
  external_form_id: string;
  external_form_name: string | null;
  external_page_id: string | null;
  external_page_name: string | null;
  external_account_id: string | null;
  field_mapping: Record<string, string>;
  questions: LeadFormQuestion[];
  active: boolean;
  last_lead_at: string | null;
  last_error: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export type LeadFormWatchState = "watching" | "paused" | "not_mapped";

export interface LeadForm {
  // Null on a row that is not a form at all, but a page or account that could not be
  // read. Those are listed rather than hidden, so a page with a permission problem
  // doesn't look as though it has no forms.
  external_form_id: string | null;
  external_form_name?: string | null;
  external_page_id?: string | null;
  external_page_name?: string | null;
  external_account_id?: string | null;
  external_account_name?: string | null;
  status?: string | null;
  locale?: string | null;
  questions?: LeadFormQuestion[];
  unavailable?: string;
  missing_at_provider?: boolean;
  watch_state: LeadFormWatchState;
  mapping: LeadFormMapping | null;
}

// Why a platform has no forms to show. Each of these is a state of the platform, not a
// failed request, so the screen says it in plain words beside the forms already mapped.
export type LeadFormsStatus =
  | "ok"
  | "not_enabled"
  | "not_configured"
  | "config_unreadable"
  | "not_connected"
  | "reconnect_required"
  | "unavailable";

export interface LeadFormsPage {
  provider: AdProvider;
  name: string;
  status: LeadFormsStatus;
  message: string | null;
  forms: LeadForm[];
  mapped: LeadFormMapping[];
  lead_fields: LeadFieldTarget[];
}

export const WATCH_LABEL: Record<LeadFormWatchState, string> = {
  watching: "Watching",
  paused: "Paused",
  not_mapped: "Not mapped yet",
};

export const WATCH_VARIANT: Record<LeadFormWatchState, "secondary" | "outline" | "destructive"> = {
  watching: "secondary",
  paused: "outline",
  not_mapped: "outline",
};

export const WATCH_HELP: Record<LeadFormWatchState, string> = {
  watching: "New leads from this form come straight into your CRM.",
  paused: "This form is mapped but switched off, so its leads aren't coming in. Nothing is lost by switching it back on.",
  not_mapped: "Match this form's questions to your lead fields to start collecting its leads.",
};

// The same three not-configured / not-connected states every other Ad Manager screen
// shows, said the same way, so a member sees one story across the area.
export const statusNote = (page: LeadFormsPage): string | null => {
  if (page.status === "ok") return null;
  if (page.message) return page.message;
  return `${page.name} lead forms can't be read right now.`;
};

// Whether the member still has to do something about this platform before any lead
// arrives, as opposed to it simply not being set up by OrbitOps.
export const statusIsTheirs = (status: LeadFormsStatus) =>
  status === "not_connected" || status === "reconnect_required";

const CUSTOM_PREFIX = "custom_fields.";

export const isCustomTarget = (key: string) => key.startsWith(CUSTOM_PREFIX);

// A question's own words where the platform gave any, and its key otherwise. Google
// answers with a field-type name rather than the advertiser's wording, so the two are
// often the same thing.
export const questionLabel = (question: LeadFormQuestion) => question.label || question.key;

// The one rule a mapping has to satisfy before it can be saved, checked here so the
// Save button can say why it is disabled instead of the API refusing it.
export const hasContactField = (mapping: Record<string, string>, fields: LeadFieldTarget[]) => {
  const contactKeys = new Set(fields.filter((field) => field.required_one_of).map((field) => field.key));
  return Object.values(mapping).some((target) => contactKeys.has(target));
};

// A lead field two questions both claim. The API refuses it, so it is caught here too
// and named, because "validation failed" would leave the member hunting for which pair.
export const duplicateTargets = (mapping: Record<string, string>) => {
  const seen = new Set<string>();
  const twice = new Set<string>();
  Object.values(mapping).forEach((target) => {
    if (seen.has(target)) twice.add(target);
    seen.add(target);
  });
  return [...twice];
};

// How many of a form's questions are being used. The screen leads with this, because
// "4 of 7 questions mapped" is what somebody actually wants to know at a glance.
export const mappedCount = (form: LeadForm) =>
  form.mapping ? Object.keys(form.mapping.field_mapping).length : 0;

// Which lead sources this product records a form lead under. The Leads screen reads
// these to mark a lead as having come from an ad platform's own form; they are the
// names the API writes, so they must stay in step with it.
export const LEAD_FORM_SOURCE_NAMES: Record<string, AdProvider> = {
  "Meta Lead Ads": "meta",
  "Google Lead Form": "google",
};

export const providerOfSourceName = (sourceName?: string | null): AdProvider | null =>
  (sourceName && LEAD_FORM_SOURCE_NAMES[sourceName]) || null;
