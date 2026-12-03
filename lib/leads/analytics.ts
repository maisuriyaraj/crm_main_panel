// The Leads Analytics tab, as the API describes it (SRS 5.8, LD-R1).
//
// Four things about this contract shape the screen that reads it:
//
// 1. **Every figure is the API's, counted over every matching lead.** The tab used to
//    work its charts out in the browser from the page of leads it happened to have, so
//    each number was really "of the first page or two". Nothing here recomputes a count.
// 2. **Every figure covers only what the member is allowed to see.** `scope` says which
//    (`own` / `team` / `all`), so the screen can say whose leads these are rather than
//    letting someone on Own scope read their own numbers as the company's.
// 3. **The funnel is not history.** `stage_conversion.basis` is
//    `currently_at_or_past_stage`: it counts where leads are now, not where they have
//    been, because the stage-change log keeps stage names in a sentence rather than ids.
//    `note` says so in the API's own words and the screen shows it.
// 4. **A missing number is said, not shown as zero.** `win_rate.percent` is null until
//    something has actually been won or lost, and a share of an empty total is null too.
//
// The API's own snake_case is kept, as the Ad Manager's contract does: these objects are
// read straight onto charts and never written back, so renaming every key would only add
// a layer to keep in step.
import axios from "axios";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";

// The same range keys the Ad Manager and the Master Admin dashboard use, because one
// piece of shared server code works out all three.
export type LeadAnalyticsRange = "today" | "7d" | "30d" | "custom";

export const LEAD_RANGE_LABELS: Record<LeadAnalyticsRange, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  custom: "Custom",
};

export interface LeadAnalyticsQuery {
  pipeline_id?: string;
  range: LeadAnalyticsRange;
  from?: string;
  to?: string;
}

// The shared comparison shape: `comparable` false means there was no earlier figure to
// compare with, and `change_pct` null from a previous value of 0 means "new", not
// infinity.
export interface LeadChange {
  value: number | null;
  previous: number | null;
  change_abs: number | null;
  change_pct: number | null;
  direction: "up" | "down" | "flat" | null;
  comparable: boolean;
}

export interface LeadStageCount {
  status_id: string | number | null;
  name: string;
  color: string | null;
  sort_order: number;
  is_won: boolean;
  is_lost: boolean;
  count: number;
  percent: number | null;
}

// One slice of the source or owner chart. `is_empty` marks the bucket for leads with no
// source or no owner; `is_other` marks the folded tail the API adds past 20 groups. A
// source or member whose row has gone altogether comes back named ("Removed source",
// "Deactivated user") rather than missing, so a slice never has an empty label.
export interface LeadGroupCount {
  id: string | number | null;
  name: string;
  count: number;
  percent: number | null;
  is_other: boolean;
  is_empty: boolean;
  groups?: number;
  // Owners only: false for a member who has been deactivated or removed. Null for the
  // "Unassigned" and "Other" rows, which are not people.
  is_active?: boolean | null;
}

export interface LeadConversionStep {
  status_id: string | number | null;
  name: string;
  color: string | null;
  sort_order: number;
  is_won: boolean;
  is_lost: boolean;
  at_stage: number;
  reached: number;
  percent_of_first: number | null;
  previous_reached: number | null;
  percent_of_previous: number | null;
}

export interface LeadFollowUpSummary {
  // Kept in the shape so the screen has one thing to switch on. The API answers true
  // today; it would be false if follow-up tasks had not shipped.
  available: boolean;
  reason?: string;
  timezone?: string;
  today?: string;
  due_today?: number;
  overdue?: number;
  total?: number;
  soonest?: {
    id: string | number;
    lead: { id: string | number; public_id?: string; name: string; company_name: string | null } | null;
    followup_date: string;
    followup_type: string | null;
    remarks: string | null;
    assignee: { id: string | number; public_id?: string; full_name: string } | null;
    is_overdue: boolean;
  }[];
}

export interface LeadAnalyticsResponse {
  pipeline: { id: string | number; name: string };
  range: {
    key: LeadAnalyticsRange;
    from: string;
    to: string;
    days: number;
    previous: { from: string; to: string };
    ends_today: boolean;
  };
  generated_at: string;
  scope: "own" | "team" | "all";
  total_leads: number;
  by_stage: { total: number; stages: LeadStageCount[] };
  by_source: { total: number; sources: LeadGroupCount[] };
  by_owner: { total: number; owners: LeadGroupCount[] };
  new_leads_over_time: { points: { day: string; count: number }[]; total: LeadChange };
  stage_conversion: {
    basis: string;
    note: string;
    placed: number;
    steps: LeadConversionStep[];
    win_rate: { won: number; lost: number; finished: number; percent: number | null };
  };
  follow_ups: LeadFollowUpSummary;
  notes: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const toDayString = (date: Date) => date.toISOString().slice(0, 10);

// What a preset covers, for the two date inputs to show when someone switches to
// Custom. The API works the presets out itself, so this is only ever a starting point
// for the custom boxes — the preset is still sent by name.
export const daysForRange = (range: Exclude<LeadAnalyticsRange, "custom">, now = new Date()) => {
  const to = toDayString(now);
  const days = range === "today" ? 1 : range === "7d" ? 7 : 30;
  return { from: toDayString(new Date(now.getTime() - (days - 1) * DAY_MS)), to };
};

export const analyticsParams = (query: LeadAnalyticsQuery) => ({
  ...(query.pipeline_id ? { pipeline_id: query.pipeline_id } : {}),
  range: query.range,
  ...(query.range === "custom" && query.from ? { from: query.from } : {}),
  ...(query.range === "custom" && query.to ? { to: query.to } : {}),
});

export const fetchLeadAnalytics = async (query: LeadAnalyticsQuery) =>
  (await Axios.get(apiRoutes.leadAnalytics, { params: analyticsParams(query) })).data.data as LeadAnalyticsResponse;

export const analyticsErrorMessage = (error: unknown, fallback: string) =>
  (axios.isAxiosError(error) && (error.response?.data as { message?: string } | undefined)?.message) || fallback;

// A count, in the Indian grouping the rest of the product uses.
export const formatLeadCount = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : Number(value).toLocaleString("en-IN");

// A share or a rate. Null is "—", never 0%: no result yet is not a result of nothing.
export const formatLeadPercent = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${Number(value).toFixed(1)}%`;

export const formatLeadDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });

export const formatFollowupMoment = (value: string) =>
  new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

// Whose figures these are, in a sentence a member can act on.
export const SCOPE_WORDS: Record<LeadAnalyticsResponse["scope"], string | null> = {
  own: "These figures cover your own leads only.",
  team: "These figures cover your team's leads only.",
  all: null,
};
