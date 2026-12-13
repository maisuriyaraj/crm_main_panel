// When a recurring arrangement will next bill, worked out in the panel so the form can
// show it while somebody is still typing.
//
// **This is a mirror of the server's own calculator, and it has to stay one.** The server
// decides the real date; this only previews it. A panel that computed a different answer
// would show a tenant a date their client is not going to be billed on, and nothing in
// the UI would reveal the disagreement — so every rule below is the server's rule, in the
// same order, with the same bounds.
//
// The month-end clamp is the whole reason this file is not three lines of date arithmetic:
//
//   Monthly on the 31st, in February, has three possible answers and two are wrong.
//   Skipping February loses a month's revenue. Rolling into March bills twice in three
//   days and then drifts a day earlier for ever. Clamping to the 28th and KEEPING the
//   anchor is the only one a tenant would recognise as what they asked for.
//
// Which is why the anchor is tracked apart from the next date. If the next date were the
// only record, March would be computed from February's 28th and the arrangement would
// have quietly moved to the 28th permanently.

import { addDays } from "@/lib/invoices/calc";
import type { ScheduleFrequency } from "./types";

const DAYS_PER_WEEK = 7;

// How many months one cycle advances. Weekly is absent on purpose: it is counted in days,
// because every week has seven of them and there is nothing to clamp.
const MONTHS_PER_CYCLE: Record<Exclude<ScheduleFrequency, "weekly">, number> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
};

export const dayText = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const text = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
};

interface DateParts {
  year: number;
  month: number;
  date: number;
}

const partsOf = (value: string | null | undefined): DateParts | null => {
  const text = dayText(value);
  if (!text) return null;
  const [year, month, date] = text.split("-").map(Number);
  return { year, month, date };
};

const textOf = ({ year, month, date }: DateParts): string =>
  `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;

// Day 0 of the next month is the last day of this one, which is how February's length is
// found without a leap-year rule of our own to get wrong.
export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

// The day of the week, 0 Sunday to 6 Saturday, in UTC so a time zone cannot shift it.
export const weekdayOf = (value: string): number =>
  new Date(`${dayText(value)}T00:00:00Z`).getUTCDay();

export const WEEKDAY_NAME = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// **The clamp.** A date in the given month on the anchor day, or on the last day the
// month has if the anchor is past its end.
//
// Deliberately not `addDays`-based arithmetic: adding 30 or 31 days drifts, and after a
// year of it a "monthly on the 15th" arrangement is billing on the 9th.
export const onAnchor = (year: number, month: number, anchorDay: number): string => {
  const rolled = {
    year: year + Math.floor((month - 1) / 12),
    month: ((month - 1) % 12) + 1,
  };
  const last = daysInMonth(rolled.year, rolled.month);
  return textOf({ ...rolled, date: Math.min(Number(anchorDay), last) });
};

// Which day an arrangement is anchored to, from the day it starts. Taken from the start
// date rather than asked for separately: a tenant who says "start on the 31st, monthly"
// has already said which day they mean, and a second field would only be a way for the
// two to disagree.
export const anchorDayFor = (
  frequency: ScheduleFrequency,
  startDate: string | null | undefined,
): number | null => {
  const text = dayText(startDate);
  if (!text) return null;
  if (frequency === "weekly") return weekdayOf(text);
  const parts = partsOf(text);
  return parts ? parts.date : 1;
};

// The first day an arrangement runs: the start date itself, not a cycle after it. A tenant
// who says "bill monthly from the 1st of April" means April, and making them wait until
// May would bill a month late for the whole life of the arrangement.
export const firstRunDate = (startDate: string | null | undefined): string | null =>
  dayText(startDate);

// The run after this one. `from` is the day that just ran (or is due to), and the result
// is one whole cycle later, re-anchored.
export const nextRunAfter = ({
  frequency,
  from,
  anchorDay,
}: {
  frequency: ScheduleFrequency;
  from: string | null | undefined;
  anchorDay: number;
}): string | null => {
  const day = dayText(from);
  if (!day) return null;
  if (frequency === "weekly") return addDays(day, DAYS_PER_WEEK);

  const months = MONTHS_PER_CYCLE[frequency as Exclude<ScheduleFrequency, "weekly">];
  if (!months) return null;

  const parts = partsOf(day);
  if (!parts) return null;

  // Counted from the month, not from the date, which is what keeps the anchor. A February
  // run on the 28th advances to March and asks for the 31st again, rather than advancing
  // 28 days and keeping the 28th.
  return onAnchor(parts.year, parts.month + months, anchorDay);
};

// The next run a schedule should have, given where it is now. Null means there is no next
// run: the arrangement has passed its own end date and is finished.
//
// `after` is the last run, or null for one that has never run — in which case the answer
// is its start date, or the first scheduled day on or after today if the start is in the
// past.
export const nextRunDateFor = ({
  frequency,
  startDate,
  endDate = null,
  anchorDay = null,
  after = null,
  today = null,
}: {
  frequency: ScheduleFrequency;
  startDate: string | null | undefined;
  endDate?: string | null;
  anchorDay?: number | null;
  after?: string | null;
  today?: string | null;
}): string | null => {
  const anchor =
    anchorDay === null || anchorDay === undefined
      ? anchorDayFor(frequency, startDate)
      : Number(anchorDay);
  if (anchor === null) return null;

  let candidate = after
    ? nextRunAfter({ frequency, from: after, anchorDay: anchor })
    : firstRunDate(startDate);
  if (!candidate) return null;

  // Walk forward to the first run that is not already behind us. Bounded on purpose: an
  // arrangement whose start is years in the past should not spin, and a frequency that
  // somehow advanced by nothing must not loop for ever. The same bound the server uses.
  const floor = dayText(today);
  if (floor) {
    let guard = 0;
    const LIMIT = 2000;
    while (candidate && candidate < floor && guard < LIMIT) {
      const moved = nextRunAfter({ frequency, from: candidate, anchorDay: anchor });
      if (!moved || moved <= candidate) break;
      candidate = moved;
      guard += 1;
    }
  }

  const end = dayText(endDate);
  if (end && candidate > end) return null;

  return candidate;
};

// ─── Saying the clamp in words ───────────────────────────────────────────────

// Whether the anchor is a day some months do not have. Only then is the clamp worth
// explaining: an arrangement on the 10th behaves exactly as anybody would expect, and a
// warning about it would be noise that teaches tenants to ignore the next one.
export const anchorNeedsExplaining = (
  frequency: ScheduleFrequency,
  anchorDay: number | null,
): boolean => {
  if (anchorDay === null || frequency === "weekly") return false;
  // 29, 30 and 31 are the days a month can be short of. February is short of the 29th in
  // three years out of four, which is why 29 counts.
  return anchorDay >= 29;
};

const ORDINAL = (day: number): string => {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  if (day % 10 === 1) return `${day}st`;
  if (day % 10 === 2) return `${day}nd`;
  if (day % 10 === 3) return `${day}rd`;
  return `${day}th`;
};

export const ordinalDay = ORDINAL;

// The clamp, in the words a tenant would use about their own billing. Null when there is
// nothing surprising to say.
//
// It names the behaviour AND the fact that the anchor is kept, because the second half is
// the part a tenant would otherwise worry about: having seen February bill on the 28th,
// the reasonable fear is that it has moved there for good.
export const anchorExplanation = (
  frequency: ScheduleFrequency,
  anchorDay: number | null,
): string | null => {
  if (!anchorNeedsExplaining(frequency, anchorDay)) return null;
  const day = ORDINAL(Number(anchorDay));

  if (anchorDay === 29) {
    return `Anchored on the ${day}. February bills on the 28th in most years, and on the 29th in a leap year. It always goes back to the ${day} in months that have one.`;
  }
  return `Anchored on the ${day}. Shorter months bill on their last day instead — February on the 28th, April on the 30th. It always goes back to the ${day} in months that have one.`;
};

// What a weekly arrangement is anchored to, said plainly. A weekly anchor is a weekday,
// not a date, and a screen that printed "anchored on the 4th" for a Thursday schedule
// would be stating something false.
export const weeklyAnchorExplanation = (anchorDay: number | null): string | null => {
  if (anchorDay === null || anchorDay < 0 || anchorDay > 6) return null;
  return `Bills every ${WEEKDAY_NAME[anchorDay]}.`;
};

// The next few dates an arrangement would bill on, for the form's preview. Shown rather
// than described because the clamp is far easier to believe when the dates are in front of
// you: a tenant can see February land on the 28th and March go back to the 31st.
export const upcomingRunDates = (
  {
    frequency,
    startDate,
    endDate = null,
    anchorDay = null,
    after = null,
    today = null,
  }: {
    frequency: ScheduleFrequency;
    startDate: string | null | undefined;
    endDate?: string | null;
    anchorDay?: number | null;
    after?: string | null;
    today?: string | null;
  },
  count = 4,
): string[] => {
  const anchor =
    anchorDay === null || anchorDay === undefined
      ? anchorDayFor(frequency, startDate)
      : Number(anchorDay);
  if (anchor === null) return [];

  const first = nextRunDateFor({ frequency, startDate, endDate, anchorDay: anchor, after, today });
  if (!first) return [];

  const dates = [first];
  const end = dayText(endDate);
  while (dates.length < count) {
    const moved = nextRunAfter({
      frequency,
      from: dates[dates.length - 1],
      anchorDay: anchor,
    });
    if (!moved || moved <= dates[dates.length - 1]) break;
    if (end && moved > end) break;
    dates.push(moved);
  }
  return dates;
};
