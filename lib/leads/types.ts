// Frontend shapes for the Leads module. These stay camelCase and flat;
// `lib/leads/mappers.ts` converts the backend's snake_case wire format into
// these on the way in, so no component needs to know about the API shape.

export type LeadPriority = "low" | "medium" | "high" | "urgent";
export type LeadTemperature = "cold" | "warm" | "hot";
export type LeadActivityType = "call" | "email" | "meeting" | "note" | "whatsapp" | "sms" | "demo";

// Active / Closed / Dead. The API works this out from the stage the lead is on
// rather than storing it, so nothing here ever sets it.
export type LeadLifecycle = "active" | "closed" | "dead";

export const LIFECYCLE_LABEL: Record<LeadLifecycle, string> = {
  active: "Active",
  closed: "Closed",
  dead: "Dead",
};

// How the last call went. Set only by logging a call with its outcome.
export type LeadCallStatus = "none" | "not_answered" | "answered" | "follow_up";

export const CALL_STATUS_LABEL: Record<LeadCallStatus, string> = {
  none: "Never called",
  not_answered: "Not answered",
  answered: "Answered",
  follow_up: "Follow-up agreed",
};

// One entry of a tenant-owned picklist: a lead source or a lead channel. Source
// is where the lead came from; channel is how contact with it happens.
export interface LeadPicklistEntry {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

// Who a new lead with no owner goes to. A rule either names the source it
// matches or matches every lead, and hands the lead to one person, a team, or
// everyone, in turn or always to the same person.
export type AssignmentTargetType = "user" | "team" | "all_members";
export type AssignmentMode = "round_robin" | "fixed";

export interface LeadAssignmentRule {
  id: string;
  name: string;
  // Null means a catch-all: it matches a lead of any source.
  sourceId: string | null;
  source: { id: string; name: string; isActive: boolean } | null;
  targetType: AssignmentTargetType;
  targetUserId: string | null;
  targetUser: { id: string; fullName: string; email: string; status: string } | null;
  targetTeamId: string | null;
  targetTeam: { id: string; name: string; memberCount: number } | null;
  mode: AssignmentMode;
  priority: number;
  isActive: boolean;
}

export const ASSIGNMENT_TARGET_LABEL: Record<AssignmentTargetType, string> = {
  user: "One person",
  team: "A team",
  all_members: "Everyone who can see leads",
};

export const ASSIGNMENT_MODE_LABEL: Record<AssignmentMode, string> = {
  round_robin: "In turn (round-robin)",
  fixed: "Always the same person",
};

export type LeadCustomFieldType = "text" | "number" | "date" | "picklist" | "checkbox";

export const CUSTOM_FIELD_TYPE_LABEL: Record<LeadCustomFieldType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  picklist: "Choice list",
  checkbox: "Yes / no",
};

// A field this organization added to its own leads.
export interface LeadCustomFieldDefinition {
  id: string;
  key: string;
  label: string;
  fieldType: LeadCustomFieldType;
  // Only a choice list has these.
  options: string[];
  isRequired: boolean;
  sortOrder: number;
  active: boolean;
}

// What a lead holds for its organization's own fields, keyed by the field's key.
export type LeadCustomFieldValues = Record<string, string | number | boolean | null>;

// The campaign a lead came from. Read-only in this panel: a lead that arrived
// through a Meta or Google lead form has it filled in by the platform's own
// reference to the campaign, so nobody types it.
export interface LeadCampaignRef {
  id: string;
  name?: string;
  provider?: string;
}

// One lead the duplicate check matched, and which of its fields matched.
export interface DuplicateLeadMatch {
  id: string;
  fullName?: string;
  email?: string;
  mobile?: string;
  companyName?: string;
  stageName?: string;
  ownerName?: string;
  matchedOn: ("email" | "mobile")[];
}

export interface DuplicateLeadResult {
  isDuplicate: boolean;
  matches: DuplicateLeadMatch[];
  // True when a match exists that this member's role does not let them see. The
  // API deliberately says only that it exists, never which lead it is.
  hasHiddenMatches: boolean;
  total: number;
}

export interface LeadOwner {
  id: string;
  fullName: string;
}

// One board. An organization can run several; every lead sits on exactly one,
// and a lead's stage always belongs to its own pipeline.
export interface Pipeline {
  id: string;
  name: string;
  isDefault: boolean;
  sortOrder: number;
}

export interface LeadStage {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  isWon?: boolean;
  isLost?: boolean;
  // Moving a lead into this stage needs a reason, which only the dedicated
  // stage endpoint accepts — a plain field edit on the lead is refused.
  requiresReason?: boolean;
}

// What a stage does to a lead that enters it: nothing, or close it.
export type StageOutcome = "won" | "lost" | null;

export const stageOutcome = (stage?: LeadStage | null): StageOutcome => {
  if (!stage) return null;
  if (stage.isWon) return "won";
  if (stage.isLost) return "lost";
  return null;
};

export const OUTCOME_LABEL: Record<"won" | "lost", string> = {
  won: "Closed-Won",
  lost: "Closed-Lost",
};

// What a lead has been invoiced, reached through the client it was converted
// into. The API sends this only when Billing is on for the organization and the
// lead really was converted, so its absence means "there is nothing to show",
// never "none yet".
//
// `invoicesAvailable` has been true since the invoice feature shipped; it is
// still read rather than assumed, because the API decides and an empty list must
// never be read as "this client has never been invoiced".
export interface LeadBillingInvoice {
  id: string;
  number?: string;
  status?: string;
  totalMinor?: number;
  currency?: string;
  issueDate?: string;
  dueDate?: string;
  amountPaidMinor?: number;
  balanceMinor?: number;
}

export interface LeadBillingLink {
  client: {
    id: string;
    companyName: string;
    status?: string;
    paymentTerms?: string;
  };
  invoices: LeadBillingInvoice[];
  // What the client has been billed in total, which is more than the capped list
  // above shows.
  totals?: {
    invoiceCount: number;
    outstandingMinor?: number;
    currency?: string;
  };
  invoicesAvailable: boolean;
  // False: listing a client's payments across its invoices is a later feature.
  paymentsAvailable?: boolean;
  messages: string[];
}

// One field saved on its own from the lead detail. The keys are the API's, so
// the patch goes straight to it with nothing to translate; `null` clears a
// field, which is different from leaving it out.
export interface LeadInlinePatch {
  priority?: LeadPriority;
  temperature?: LeadTemperature;
  value?: number | null;
  probability?: number | null;
  tags?: string[];
}

export interface Lead {
  id: string;
  // A lead needs any one of a name, an email or a mobile, so this can be empty.
  // Use `leadDisplayName` wherever it is shown.
  fullName?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  mobile?: string;
  alternateMobile?: string;
  companyName?: string;
  designation?: string;
  website?: string;
  priority: LeadPriority;
  temperature: LeadTemperature;
  leadScore: number;
  value?: number;
  expectedBudget?: number;
  probability?: number;
  description?: string;
  statusId: string;
  pipelineId: string;
  assignedTo?: string;
  sourceId?: string;
  sourceName?: string;
  channelId?: string;
  channelName?: string;
  // Read-only here, and read from the stage rather than stored.
  lifecycle?: LeadLifecycle;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  // A plain day, as YYYY-MM-DD.
  expectedCloseDate?: string;
  // A moment, as an ISO string.
  nextFollowupAt?: string;
  lastCallStatus: LeadCallStatus;
  adCampaignId?: string;
  adCampaign?: LeadCampaignRef;
  // Only the single-lead read carries these; list rows do not.
  customFields?: LeadCustomFieldValues;
  tags: string[];
  // Set once this lead has been converted into a contact. Undefined means it has
  // not been; a lead can only be converted once.
  convertedContactId?: string;
  // Only the single-lead read carries this, and only for a converted lead in an
  // organization that has Billing.
  billing?: LeadBillingLink;
  createdAt: string;
  updatedAt: string;
  // Only on the Deleted leads view: until when this lead can be brought back.
  restoreDeadline?: string;
  canRestore?: boolean;
}

// What to call a lead on screen. A lead known only by a phone number has no
// name at all, and saying so is better than showing its number as its name.
export const NO_NAME = "No name";

export const leadDisplayName = (lead?: Pick<Lead, "fullName" | "firstName" | "lastName"> | null): string => {
  if (!lead) return NO_NAME;
  const joined = [lead.firstName, lead.lastName].filter(Boolean).join(" ").trim();
  return (lead.fullName ?? "").trim() || joined || NO_NAME;
};

// Whether a lead really has no name, so the screen can grey the label.
export const hasNoName = (lead?: Pick<Lead, "fullName" | "firstName" | "lastName"> | null): boolean =>
  leadDisplayName(lead) === NO_NAME;

export interface LeadActivity {
  id: string;
  leadId: string;
  activityType: LeadActivityType;
  subject: string;
  description?: string;
  createdBy: string;
  createdAt: string;
}

export interface LeadNote {
  id: string;
  leadId: string;
  note: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// `owners` lists active members only, so an id that doesn't resolve belongs to
// someone who was suspended or removed after the record was assigned.
export const resolveOwnerName = (owners: LeadOwner[], id?: string): string => {
  if (!id) return "Unknown";
  return owners.find((owner) => owner.id === id)?.fullName ?? "Inactive member";
};

// ─── The board (LD-V2, LD-V5) ────────────────────────────────────────────────

// One column of the Kanban board: a stage, how many leads match the current
// filters in it, and the cards loaded so far. The API answers one page of cards
// per column, so a column tracks its own paging and loads more as it is
// scrolled — every other column is left alone.
export interface LeadBoardColumn {
  // Null for the one column holding leads that have no stage yet.
  statusId: string | null;
  name: string;
  color?: string;
  sortOrder: number;
  isWon: boolean;
  isLost: boolean;
  requiresReason: boolean;
  count: number;
  leads: Lead[];
  page: number;
  hasMore: boolean;
}

export interface LeadBoard {
  pipelineId: string;
  pipelineName: string;
  stages: LeadStage[];
  columns: LeadBoardColumn[];
  // The count for the current filters across the whole board, so the board and
  // the table show the same number.
  totalMatching: number;
  perPage: number;
}

// ─── The calendar (LD-V4) ────────────────────────────────────────────────────

// Which date puts a lead on a day. The follow-up date is what a sales calendar
// is for; the created date is the other reading the SRS asks for. Dragging is
// only ever possible on the first: when a lead arrived cannot be changed.
export type LeadCalendarBasis = "next_followup_at" | "created_at";

export const CALENDAR_BASIS_LABEL: Record<LeadCalendarBasis, string> = {
  next_followup_at: "Next follow-up",
  created_at: "Created date",
};

// How wide a window is on screen. The API takes a from/to range and knows
// nothing about these three; the screen turns whichever is chosen into a range.
export type LeadCalendarSpan = "day" | "week" | "month";

export const CALENDAR_SPAN_LABEL: Record<LeadCalendarSpan, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
};

export interface LeadCalendarDay {
  // The day itself, as `YYYY-MM-DD` in the organization's own time zone — the
  // zone the API cut the days in, not the reader's browser.
  date: string;
  // Every lead of that day, which can be more than the cards sent.
  count: number;
  leads: Lead[];
  hasMore: boolean;
}

export interface LeadCalendar {
  by: LeadCalendarBasis;
  from: string;
  to: string;
  // The count for the window being read, the same field every other view shows.
  totalMatching: number;
  // Per day: how many cards the API will send, and whether its own day counts
  // are complete. Absent on an older answer.
  perDay?: number;
  countsComplete?: boolean;
  timeZone?: string;
  days: LeadCalendarDay[];
}
