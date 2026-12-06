import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
} from "date-fns";

import type { LeadCalendarSpan } from "@/lib/leads/types";

// The window the calendar asks the API for. The API takes a from/to range and
// knows nothing about day, week or month: the screen turns whichever is on
// screen into a range, which is why there is no span-shaped filter anywhere.
//
// Weeks start on Monday, which is how a sales week reads in this product.
const WEEK_OPTIONS = { weekStartsOn: 1 } as const;

// `YYYY-MM-DD`. The API accepts this and day-first both; this is the
// unambiguous one, so it is what gets sent.
export const toApiDay = (date: Date) => format(date, "yyyy-MM-dd");

// A day string from the API (or from a cell) back to a Date at local midnight.
// Parsed by parts rather than through `new Date(text)`, which would read a bare
// `YYYY-MM-DD` as UTC and land on the previous day west of Greenwich.
export const fromApiDay = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, date ?? 1);
};

// The range one span covers around the date being looked at. Month asks for
// whole weeks, so the grid it fills has no half-empty first and last row — and
// the API's own 92-day cap comfortably covers the six weeks that takes.
export const rangeFor = (span: LeadCalendarSpan, anchor: Date): { from: Date; to: Date } => {
  if (span === "day") return { from: anchor, to: anchor };
  if (span === "week") {
    return { from: startOfWeek(anchor, WEEK_OPTIONS), to: endOfWeek(anchor, WEEK_OPTIONS) };
  }
  return {
    from: startOfWeek(startOfMonth(anchor), WEEK_OPTIONS),
    to: endOfWeek(endOfMonth(anchor), WEEK_OPTIONS),
  };
};

// One step back or forward, in whatever the span is.
export const shift = (span: LeadCalendarSpan, anchor: Date, by: number): Date => {
  if (span === "day") return addDays(anchor, by);
  if (span === "week") return addWeeks(anchor, by);
  return addMonths(anchor, by);
};

// What the header says the member is looking at.
export const spanLabel = (span: LeadCalendarSpan, anchor: Date): string => {
  if (span === "day") return format(anchor, "EEEE d MMMM yyyy");
  if (span === "week") {
    const { from, to } = rangeFor("week", anchor);
    // A week that runs across a month, or across a year, says both.
    const sameMonth = from.getMonth() === to.getMonth() && from.getFullYear() === to.getFullYear();
    const left = sameMonth ? format(from, "d") : format(from, "d MMM");
    return `${left} – ${format(to, "d MMM yyyy")}`;
  }
  return format(anchor, "MMMM yyyy");
};

// A rescheduled lead keeps its time of day: dropping a card on another day
// moves the date and nothing else, because somebody who set a follow-up for
// 10:30 still means 10:30. A lead with no follow-up yet gets 9am, the start of
// a working day, rather than midnight.
const DEFAULT_HOUR = 9;

// The moment to send for a card dropped on `day`. An offset is required by the
// API, and `toISOString` gives it in UTC, which is the same moment whatever the
// reader's zone — so two members dragging the same card agree.
export const momentOnDay = (day: string, keepTimeFrom?: string): string => {
  const target = fromApiDay(day);
  const source = keepTimeFrom ? new Date(keepTimeFrom) : null;

  if (source && !Number.isNaN(source.getTime())) {
    target.setHours(source.getHours(), source.getMinutes(), 0, 0);
  } else {
    target.setHours(DEFAULT_HOUR, 0, 0, 0);
  }

  return target.toISOString();
};

// The weekday names across the top of a month or week grid, Monday first.
export const weekdayNames = (): string[] => {
  const start = startOfWeek(new Date(), WEEK_OPTIONS);
  return Array.from({ length: 7 }, (_, index) => format(addDays(start, index), "EEE"));
};
