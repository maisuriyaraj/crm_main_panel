// Follow-up tasks on one lead: the due moment, what kind of contact it is, a
// remark, who has to do it, and whether it is still open.
//
// Two things on a lead look alike and are not. `lead.nextFollowupAt` is a single
// moment the list, board and calendar sort on; the API keeps it as the earliest
// still-pending task in this list, so changing a task here changes that field
// too. The bell's reminder reads the tasks, not that field, which is why
// completing or rescheduling one changes what gets reminded about.
import axios from "axios";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";

export type FollowupType = "call" | "meeting" | "email" | "whatsapp" | "demo";
export type FollowupStatus = "pending" | "completed" | "cancelled";

export const FOLLOWUP_TYPES: FollowupType[] = ["call", "meeting", "email", "whatsapp", "demo"];

export const FOLLOWUP_TYPE_LABEL: Record<FollowupType, string> = {
  call: "Call",
  meeting: "Meeting",
  email: "Email",
  whatsapp: "WhatsApp",
  demo: "Demo",
};

export const FOLLOWUP_STATUS_LABEL: Record<FollowupStatus, string> = {
  pending: "To do",
  completed: "Done",
  cancelled: "Cancelled",
};

export interface LeadFollowup {
  id: string;
  leadId: string;
  followupDate: string;
  followupType?: FollowupType;
  remarks?: string;
  status: FollowupStatus;
  completedAt?: string;
  assignedTo?: string;
  assigneeName?: string;
  createdBy?: string;
}

export interface LeadFollowupCounts {
  pending: number;
  completed: number;
  cancelled: number;
}

interface ApiFollowup {
  id: number | string;
  lead_id: number | string;
  followup_date: string;
  followup_type?: FollowupType | null;
  remarks?: string | null;
  status?: FollowupStatus | null;
  completed_at?: string | null;
  assigned_to?: number | string | null;
  created_by?: number | string | null;
  assignee?: { id: number | string; full_name?: string | null; email?: string | null } | null;
}

const toId = (value: number | string | null | undefined) => (value === null || value === undefined ? undefined : String(value));
const toText = (value: string | null | undefined) => (value === null || value === undefined || value === "" ? undefined : value);

export const mapFollowupFromApi = (raw: ApiFollowup): LeadFollowup => ({
  id: String(raw.id),
  leadId: String(raw.lead_id),
  followupDate: raw.followup_date,
  followupType: raw.followup_type ?? undefined,
  remarks: toText(raw.remarks),
  status: raw.status ?? "pending",
  completedAt: toText(raw.completed_at),
  assignedTo: toId(raw.assigned_to),
  // The API sends the assignee with the row, so a task shows a name even for a
  // member the owners list left out.
  assigneeName: toText(raw.assignee?.full_name) ?? toText(raw.assignee?.email),
  createdBy: toId(raw.created_by),
});

// A task is overdue once its moment has passed and nobody has closed it. Worked
// out here rather than stored, so a sheet left open does not go stale.
export const isOverdue = (followup: LeadFollowup, now: Date = new Date()) =>
  followup.status === "pending" && new Date(followup.followupDate).getTime() < now.getTime();

export const isDueToday = (followup: LeadFollowup, now: Date = new Date()) => {
  if (followup.status !== "pending") return false;
  const due = new Date(followup.followupDate);
  return due.toDateString() === now.toDateString();
};

// Open tasks first, soonest due at the top; closed ones after, most recently
// due first — what is still to be done matters more than what is finished.
export const sortFollowups = (rows: LeadFollowup[]): LeadFollowup[] =>
  [...rows].sort((a, b) => {
    const open = (row: LeadFollowup) => (row.status === "pending" ? 0 : 1);
    if (open(a) !== open(b)) return open(a) - open(b);
    const at = new Date(a.followupDate).getTime();
    const bt = new Date(b.followupDate).getTime();
    return a.status === "pending" ? at - bt : bt - at;
  });

export const countFollowups = (rows: LeadFollowup[]): LeadFollowupCounts =>
  rows.reduce<LeadFollowupCounts>(
    (counts, row) => ({ ...counts, [row.status]: counts[row.status] + 1 }),
    { pending: 0, completed: 0, cancelled: 0 },
  );

// `datetime-local` gives "2026-12-31T18:30" with no zone. The API insists on an
// offset so two members in different zones cannot disagree about when a task is
// due, so the browser's own zone is what the typed time means.
export const localInputToIso = (value: string): string | null => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
};

// The reverse, for filling the form when a task is being rescheduled.
export const isoToLocalInput = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// Plain words for whatever a task request can answer back.
export const describeFollowupError = (error: unknown, fallback: string) => {
  if (!axios.isAxiosError(error)) return fallback;
  if (!error.response) return "That did not reach the server. Check your connection and try again.";
  const { status } = error.response;
  const data = (error.response.data ?? {}) as { code?: string; message?: string; errors?: { message?: string }[] };
  if (data.code === "VALIDATION_FAILED") return data.errors?.[0]?.message || data.message || "Check the follow-up details and try again.";
  if (data.code === "FOLLOWUP_NOT_FOUND") return "That follow-up is no longer there. Reopen the lead to see the current list.";
  if (data.code === "FEATURE_DISABLED") return "The CRM is not available on your plan.";
  if (status === 403) return "You don't have permission to change this lead's follow-ups.";
  if (status === 404) return "That lead or follow-up is no longer there.";
  if (status >= 500) return "The server had a problem saving that. Please try again in a moment.";
  return data.message || fallback;
};

const followupsPath = (leadId: string) => `${apiRoutes.leads}/${leadId}/followups`;

export interface FollowupPayload {
  followup_date?: string;
  followup_type?: FollowupType | null;
  remarks?: string | null;
  status?: FollowupStatus;
  assigned_to?: string;
}

export const fetchFollowups = async (leadId: string): Promise<LeadFollowup[]> => {
  const response = await Axios.get(followupsPath(leadId));
  const rows = (response.data?.data ?? []) as ApiFollowup[];
  return rows.map(mapFollowupFromApi);
};

export const createFollowup = async (leadId: string, payload: FollowupPayload): Promise<LeadFollowup> => {
  const response = await Axios.post(followupsPath(leadId), payload);
  return mapFollowupFromApi(response.data?.data as ApiFollowup);
};

export const updateFollowup = async (leadId: string, followupId: string, payload: FollowupPayload): Promise<LeadFollowup> => {
  const response = await Axios.patch(`${followupsPath(leadId)}/${followupId}`, payload);
  return mapFollowupFromApi(response.data?.data as ApiFollowup);
};

export const deleteFollowup = async (leadId: string, followupId: string): Promise<void> => {
  await Axios.delete(`${followupsPath(leadId)}/${followupId}`);
};
