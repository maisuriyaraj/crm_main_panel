// One feed of everything that has happened to a lead, newest first.
//
// It merges three sources the API keeps apart: the activity rows, the notes, and
// the invoices raised against the client the lead became. Each entry carries a
// kind, which is what decides its icon.
//
// The API writes a stage change, an owner change and a follow-up task as an
// activity of type "note" with the account of it in the subject — the activity
// type list has no member for any of them, and changing it would break every
// client that switches on the type. So the kind of those three is read from the
// subject here. A subject that matches none of them is just a logged note, which
// is what it always was.
import type { Lead, LeadActivity, LeadActivityType, LeadNote } from "@/lib/leads/types";

export type TimelineKind =
  | "stage"
  | "owner"
  | "task"
  | "call"
  | "email"
  | "meeting"
  | "whatsapp"
  | "sms"
  | "demo"
  | "note"
  | "invoice";

export interface TimelineEntry {
  id: string;
  kind: TimelineKind;
  // What the entry says, in one line.
  title: string;
  detail?: string;
  at: string;
  // "Activity", "Note", "Invoice" — which of the three sources it came from, so
  // a reader can tell a logged call from a note somebody typed.
  source: "activity" | "note" | "invoice";
}

export const TIMELINE_KIND_LABEL: Record<TimelineKind, string> = {
  stage: "Stage",
  owner: "Owner",
  task: "Follow-up",
  call: "Call",
  email: "Email",
  meeting: "Meeting",
  whatsapp: "WhatsApp",
  sms: "SMS",
  demo: "Demo",
  note: "Note",
  invoice: "Invoice",
};

// The wordings the API writes for the three kinds it cannot name in the type.
// Matched on the start of the subject, case-insensitively, so a change of
// punctuation downstream does not silently drop an entry back to "note".
const STAGE_PREFIXES = ["stage changed", "lead closed as"];
const OWNER_PREFIXES = ["owner changed"];
const TASK_PATTERNS = [/\bscheduled for\b/i, /\bmoved to\b/i, /\bcompleted$/i, /\bcancelled$/i];

const kindOfActivity = (activityType: LeadActivityType, subject: string): TimelineKind => {
  const text = (subject ?? "").trim().toLowerCase();
  if (activityType === "note") {
    if (STAGE_PREFIXES.some((prefix) => text.startsWith(prefix))) return "stage";
    if (OWNER_PREFIXES.some((prefix) => text.startsWith(prefix))) return "owner";
    if (TASK_PATTERNS.some((pattern) => pattern.test(subject ?? ""))) return "task";
    return "note";
  }
  return activityType;
};

const invoiceTitle = (number?: string, status?: string) => {
  const name = number ? `Invoice ${number}` : "Invoice";
  return status ? `${name} — ${status}` : name;
};

export interface BuildTimelineInput {
  activities: LeadActivity[];
  notes: LeadNote[];
  // Only the invoices already raised; the section says so itself when invoicing
  // does not exist yet, so nothing is invented here.
  lead?: Lead | null;
}

export const buildTimeline = ({ activities, notes, lead }: BuildTimelineInput): TimelineEntry[] => {
  const entries: TimelineEntry[] = [];

  for (const activity of activities) {
    entries.push({
      id: `activity-${activity.id}`,
      kind: kindOfActivity(activity.activityType, activity.subject),
      title: activity.subject || TIMELINE_KIND_LABEL[kindOfActivity(activity.activityType, activity.subject)],
      detail: activity.description,
      at: activity.createdAt,
      source: "activity",
    });
  }

  for (const note of notes) {
    entries.push({
      id: `note-${note.id}`,
      kind: "note",
      title: note.note,
      at: note.createdAt,
      source: "note",
    });
  }

  for (const invoice of lead?.billing?.invoices ?? []) {
    entries.push({
      id: `invoice-${invoice.id}`,
      kind: "invoice",
      title: invoiceTitle(invoice.number, invoice.status),
      at: invoice.issueDate ?? lead?.updatedAt ?? new Date().toISOString(),
      source: "invoice",
    });
  }

  // Newest first. An entry with an unreadable date sinks to the bottom rather
  // than jumping to the top, which is what NaN would otherwise do.
  const time = (value: string) => {
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  };
  return entries.sort((a, b) => time(b.at) - time(a.at));
};
