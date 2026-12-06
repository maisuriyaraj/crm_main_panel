// Converts the backend Leads API's snake_case response shape (see
// backend/specs/leads/leads-api.md) into this app's camelCase Lead/LeadStage/
// LeadActivity/LeadNote types, and the reverse for outgoing write bodies.
// Every id is coerced to a string here since the backend uses numeric
// (BIGINT) primary keys but every existing Leads component treats ids as
// strings (Set<string> selection, string equality checks, etc).

import type {
  AssignmentMode,
  AssignmentTargetType,
  DuplicateLeadMatch,
  DuplicateLeadResult,
  LeadAssignmentRule,
  Lead,
  LeadActivity,
  LeadActivityType,
  LeadBoard,
  LeadBoardColumn,
  LeadCalendar,
  LeadCalendarBasis,
  LeadCalendarDay,
  LeadCallStatus,
  LeadCustomFieldDefinition,
  LeadCustomFieldType,
  LeadCustomFieldValues,
  LeadLifecycle,
  LeadNote,
  LeadPicklistEntry,
  LeadPriority,
  LeadStage,
  LeadTemperature,
  Pipeline,
} from "@/lib/leads/types";

const toStringId = (value: unknown): string | undefined =>
  value === null || value === undefined ? undefined : String(value);

const toNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const toText = (value: unknown): string | undefined =>
  value === null || value === undefined || value === "" ? undefined : String(value);

export const mapLeadFromApi = (raw: any): Lead => ({
  id: String(raw.id),
  // A lead may genuinely have no name; `leadDisplayName` decides what to show.
  fullName: toText(raw.full_name),
  firstName: raw.first_name ?? undefined,
  lastName: raw.last_name ?? undefined,
  email: raw.email ?? undefined,
  mobile: raw.mobile ?? undefined,
  alternateMobile: raw.alternate_mobile ?? undefined,
  companyName: raw.company_name ?? undefined,
  designation: raw.designation ?? undefined,
  website: raw.website ?? undefined,
  priority: raw.priority as LeadPriority,
  temperature: raw.temperature as LeadTemperature,
  leadScore: toNumber(raw.lead_score) ?? 0,
  value: toNumber(raw.value),
  expectedBudget: toNumber(raw.expected_budget),
  probability: toNumber(raw.probability),
  description: raw.description ?? undefined,
  statusId: toStringId(raw.status_id) ?? "",
  pipelineId: toStringId(raw.pipeline_id) ?? "",
  assignedTo: toStringId(raw.assigned_to),
  sourceId: toStringId(raw.source_id),
  sourceName: raw.source?.name ?? undefined,
  channelId: toStringId(raw.channel_id),
  channelName: raw.channel?.name ?? undefined,
  lifecycle: (raw.lifecycle as LeadLifecycle) ?? undefined,
  address: toText(raw.address),
  city: toText(raw.city),
  state: toText(raw.state),
  country: toText(raw.country),
  pincode: toText(raw.pincode),
  expectedCloseDate: toText(raw.expected_close_date),
  nextFollowupAt: toText(raw.next_followup_at),
  lastCallStatus: (raw.last_call_status as LeadCallStatus) ?? "none",
  adCampaignId: toStringId(raw.ad_campaign_id),
  adCampaign: raw.ad_campaign
    ? {
        id: String(raw.ad_campaign.id),
        name: toText(raw.ad_campaign.name),
        provider: toText(raw.ad_campaign.provider),
      }
    : undefined,
  // Only a single-lead read carries these; a list row leaves them undefined,
  // which is different from a lead that has none.
  customFields: raw.custom_fields ? (raw.custom_fields as LeadCustomFieldValues) : undefined,
  tags: Array.isArray(raw.tags) ? raw.tags.map((tag: any) => tag.name) : [],
  convertedContactId: toStringId(raw.converted_contact_id),
  // Absent unless the lead became a billing client and the organization has
  // Billing, so the detail shows no invoices section at all rather than an
  // empty one.
  billing: raw.billing?.client
    ? {
        client: {
          id: String(raw.billing.client.id),
          companyName: raw.billing.client.company_name ?? "",
          status: toText(raw.billing.client.status),
          paymentTerms: toText(raw.billing.client.payment_terms),
        },
        invoices: (raw.billing.invoices ?? []).map((invoice: any) => ({
          id: String(invoice.id),
          number: toText(invoice.number),
          status: toText(invoice.status),
          totalMinor: toNumber(invoice.total_minor),
          currency: toText(invoice.currency),
          issueDate: toText(invoice.issue_date),
          dueDate: toText(invoice.due_date),
          // Added once payments existed: a row showing a total with no balance
          // makes a part-paid invoice look unpaid.
          amountPaidMinor: toNumber(invoice.amount_paid_minor),
          balanceMinor: toNumber(invoice.balance_minor),
        })),
        totals: {
          invoiceCount: toNumber(raw.billing.totals?.invoice_count) ?? 0,
          outstandingMinor: toNumber(raw.billing.totals?.outstanding_minor),
          currency: toText(raw.billing.totals?.currency),
        },
        invoicesAvailable: raw.billing.invoices_available === true,
        // Payments across a client's invoices are a later feature, so an empty
        // payments list is not read as "never paid".
        paymentsAvailable: raw.billing.payments_available === true,
        messages: Array.isArray(raw.billing.messages) ? raw.billing.messages.map(String) : [],
      }
    : undefined,
  createdAt: raw.created_at,
  updatedAt: raw.updated_at,
  restoreDeadline: toText(raw.restore_deadline),
  canRestore: raw.can_restore === undefined ? undefined : raw.can_restore === true,
});

// A lead source or a lead channel: the two have the same shape on the wire.
export const mapLeadPicklistFromApi = (raw: any): LeadPicklistEntry => ({
  id: String(raw.id),
  name: raw.name,
  isActive: raw.is_active !== false,
  sortOrder: raw.sort_order ?? 0,
});

export const mapCustomFieldFromApi = (raw: any): LeadCustomFieldDefinition => ({
  id: String(raw.id),
  key: raw.key,
  label: raw.label,
  fieldType: raw.field_type as LeadCustomFieldType,
  options: Array.isArray(raw.options) ? raw.options.map((option: any) => String(option)) : [],
  isRequired: raw.is_required === true,
  sortOrder: raw.sort_order ?? 0,
  active: raw.active !== false,
});

// One auto-assignment rule. The API sends the source, the person and the team
// already resolved, so the screen can name them without three more requests.
export const mapAssignmentRuleFromApi = (raw: any): LeadAssignmentRule => ({
  id: String(raw.id),
  name: raw.name,
  sourceId: raw.source_id === null || raw.source_id === undefined ? null : String(raw.source_id),
  source: raw.source
    ? { id: String(raw.source.id), name: raw.source.name, isActive: raw.source.is_active !== false }
    : null,
  targetType: raw.target_type as AssignmentTargetType,
  targetUserId: raw.target_user_id === null || raw.target_user_id === undefined ? null : String(raw.target_user_id),
  targetUser: raw.target_user
    ? {
        id: String(raw.target_user.id),
        fullName: raw.target_user.full_name ?? "",
        email: raw.target_user.email ?? "",
        status: raw.target_user.status ?? "",
      }
    : null,
  targetTeamId: raw.target_team_id === null || raw.target_team_id === undefined ? null : String(raw.target_team_id),
  targetTeam: raw.target_team
    ? { id: String(raw.target_team.id), name: raw.target_team.name, memberCount: raw.target_team.member_count ?? 0 }
    : null,
  mode: (raw.assignment_mode ?? "round_robin") as AssignmentMode,
  priority: raw.priority ?? 0,
  isActive: raw.is_active !== false,
});

const mapDuplicateMatchFromApi = (raw: any): DuplicateLeadMatch => ({
  id: String(raw.id),
  fullName: toText(raw.full_name),
  email: toText(raw.email),
  mobile: toText(raw.mobile),
  companyName: toText(raw.company_name),
  stageName: raw.status?.name ?? undefined,
  ownerName: raw.assignee?.full_name ?? undefined,
  matchedOn: Array.isArray(raw.matched_on) ? raw.matched_on : [],
});

// Used both for the check the form runs and for the 409 body a refused create
// sends back, which carry the same two keys.
export const mapDuplicateResultFromApi = (raw: any): DuplicateLeadResult => {
  const matches = Array.isArray(raw?.matches) ? raw.matches.map(mapDuplicateMatchFromApi) : [];
  return {
    matches,
    hasHiddenMatches: raw?.has_hidden_matches === true,
    total: toNumber(raw?.total) ?? matches.length,
    isDuplicate: raw?.is_duplicate === true || matches.length > 0 || raw?.has_hidden_matches === true,
  };
};

export const mapLeadStatusFromApi = (raw: any): LeadStage => ({
  id: String(raw.id),
  name: raw.name,
  color: raw.color ?? "var(--muted-foreground)",
  sortOrder: raw.sort_order ?? 0,
  isWon: !!raw.is_won,
  isLost: !!raw.is_lost,
  requiresReason: !!raw.requires_reason,
});

export const mapPipelineFromApi = (raw: any): Pipeline => ({
  id: String(raw.id),
  name: raw.name,
  isDefault: !!raw.is_default,
  sortOrder: raw.sort_order ?? 0,
});

export const mapLeadActivityFromApi = (raw: any): LeadActivity => ({
  id: String(raw.id),
  leadId: String(raw.lead_id),
  activityType: raw.activity_type as LeadActivityType,
  subject: raw.subject,
  description: raw.description ?? undefined,
  createdBy: toStringId(raw.created_by) ?? "",
  createdAt: raw.created_at,
});

export const mapLeadNoteFromApi = (raw: any): LeadNote => ({
  id: String(raw.id),
  leadId: String(raw.lead_id),
  note: raw.note,
  createdBy: toStringId(raw.uploaded_by) ?? "",
  createdAt: raw.created_at,
  updatedAt: raw.updated_at,
});

// Input shape matches `LeadFormValues` (components/leads/lead-form-dialog.tsx)
// field-for-field, kept structural here to avoid a circular import.
interface LeadFormPayload {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  email?: string;
  mobile?: string;
  alternateMobile?: string;
  designation?: string;
  website?: string;
  priority: LeadPriority;
  temperature: LeadTemperature;
  statusId: string;
  // Which board the lead goes on. The screen supplies the pipeline it is
  // showing; the API falls back to the organization's default without it.
  pipelineId?: string;
  assignedTo?: string;
  sourceId?: string;
  channelId?: string;
  value?: string;
  probability?: string;
  leadScore?: string;
  expectedCloseDate?: string;
  // From a datetime-local input, so it has no time zone of its own.
  nextFollowupAt?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  description?: string;
  tags: string[];
  customFields?: Record<string, string | number | boolean | null>;
}

// A `datetime-local` value is wall-clock time with no zone. The API wants an
// offset, so the browser's own zone is what the person meant.
const toIsoMoment = (value?: string): string | undefined => {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
};

// An empty string clears a field, so it is sent as null rather than dropped:
// `undefined` would leave the stored value untouched on a PATCH.
const orNull = (value?: string) => (value && value.trim() !== "" ? value.trim() : null);

export const mapLeadPayloadToApi = (values: LeadFormPayload) => ({
  // A lead needs any one of a name, an email or a mobile, so the name may be
  // cleared outright.
  full_name: orNull(values.fullName),
  // Sent even when empty, so clearing a first or last name really clears it.
  // The API only works a name out from these two when no `full_name` is sent,
  // and this always sends one, so nothing is derived behind the member's back.
  first_name: values.firstName === undefined ? undefined : values.firstName.trim(),
  last_name: values.lastName === undefined ? undefined : values.lastName.trim(),
  company_name: orNull(values.companyName),
  email: orNull(values.email),
  mobile: orNull(values.mobile),
  alternate_mobile: orNull(values.alternateMobile),
  designation: orNull(values.designation),
  website: orNull(values.website),
  priority: values.priority,
  temperature: values.temperature,
  status_id: values.statusId,
  pipeline_id: values.pipelineId || undefined,
  assigned_to: values.assignedTo || null,
  source_id: values.sourceId || null,
  channel_id: values.channelId || null,
  value: toNumber(values.value) ?? null,
  probability: toNumber(values.probability) ?? null,
  lead_score: toNumber(values.leadScore) ?? 0,
  expected_close_date: orNull(values.expectedCloseDate),
  next_followup_at: toIsoMoment(values.nextFollowupAt) ?? null,
  address: orNull(values.address),
  city: orNull(values.city),
  state: orNull(values.state),
  country: orNull(values.country),
  pincode: orNull(values.pincode),
  description: orNull(values.description),
  tags: values.tags,
  ...(values.customFields ? { custom_fields: values.customFields } : {}),
});

// The board as the API answers it. Each column carries its own page of cards and
// its own count, so the board can load one column further without touching the
// others.
export const mapLeadBoardColumnFromApi = (raw: any): LeadBoardColumn => ({
  statusId: raw.status_id === null || raw.status_id === undefined ? null : String(raw.status_id),
  name: raw.name,
  color: raw.color ?? undefined,
  sortOrder: raw.sort_order ?? 0,
  isWon: !!raw.is_won,
  isLost: !!raw.is_lost,
  requiresReason: !!raw.requires_reason,
  count: Number(raw.count ?? 0),
  leads: (raw.leads ?? []).map(mapLeadFromApi),
  page: Number(raw.pagination?.page ?? 1),
  hasMore: raw.has_more === true,
});

export const mapLeadBoardFromApi = (raw: any): LeadBoard => ({
  pipelineId: String(raw?.pipeline?.id ?? ""),
  pipelineName: raw?.pipeline?.name ?? "",
  stages: (raw?.stages ?? []).map(mapLeadStatusFromApi),
  columns: (raw?.columns ?? []).map(mapLeadBoardColumnFromApi),
  totalMatching: Number(raw?.total_matching ?? 0),
  perPage: Number(raw?.per_page ?? 10),
});

// The calendar as the API answers it: every day of the window, empty ones
// included, each with its own count and its own handful of cards. The days are
// already cut in the organization's time zone, so the date strings are used as
// they arrive and never re-parsed into a local Date for grouping.
export const mapLeadCalendarDayFromApi = (raw: any): LeadCalendarDay => ({
  date: String(raw?.date ?? ""),
  count: Number(raw?.count ?? 0),
  leads: (raw?.leads ?? []).map(mapLeadFromApi),
  hasMore: raw?.has_more === true,
});

export const mapLeadCalendarFromApi = (raw: any): LeadCalendar => ({
  by: (raw?.by === "created_at" ? "created_at" : "next_followup_at") as LeadCalendarBasis,
  from: String(raw?.from ?? ""),
  to: String(raw?.to ?? ""),
  totalMatching: Number(raw?.total_matching ?? 0),
  perDay: raw?.per_day === undefined ? undefined : Number(raw.per_day),
  countsComplete: raw?.counts_complete === undefined ? undefined : raw.counts_complete !== false,
  timeZone: raw?.time_zone ?? undefined,
  days: (raw?.days ?? []).map(mapLeadCalendarDayFromApi),
});
