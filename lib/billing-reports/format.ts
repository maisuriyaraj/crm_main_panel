// How a report's figures read on screen.
//
// Money formatting is NOT reimplemented here: `formatMinor` and `formatMinorShort`
// already exist and already know that Indian money is grouped in lakh and crore, so they
// are re-exported rather than copied. What this file adds is the two things only a report
// needs — a percentage out of basis points, and a bucket key read as a date range label.

export { formatMinor, formatMinorShort } from "@/lib/clients/types";

import type { BillingReportGranularity } from "./types";

// Basis points to a percentage. Null is a real answer — a period in which nothing was
// billed has no collection rate — and it reads as an em dash rather than 0%, which would
// say that nobody paid.
export const formatPercentBp = (bp: number | null | undefined, places = 1): string => {
  if (bp === null || bp === undefined) return "—";
  return `${(bp / 100).toFixed(places)}%`;
};

// A bucket key as a short axis or table label. The keys are built to sort as text, which
// is why they are not already readable:
//   2026-03-09  → 9 Mar       (a day, or the Monday a week starts on)
//   2026-03     → Mar 2026
//   2026-Q1     → Q1 2026
export const formatPeriod = (period: string, granularity: BillingReportGranularity): string => {
  if (!period) return "";

  if (granularity === "quarter") {
    const [year, quarter] = period.split("-");
    return quarter ? `${quarter} ${year}` : period;
  }

  if (granularity === "month") {
    const date = new Date(`${period}-01T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return period;
    return date.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
  }

  const date = new Date(`${period}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return period;
  const short = date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  // A week is named by the day it starts on, and saying so stops "9 Mar" being read as
  // the revenue of one Monday.
  return granularity === "week" ? `w/c ${short}` : short;
};

// A date as it is shown in a heading or a cell. The server sends plain days (YYYY-MM-DD),
// never moments, so they are read as UTC to stop a timezone shifting a date by one.
export const formatDay = (day: string | null | undefined): string => {
  if (!day) return "—";
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

// The period a report covers, for the line under its heading.
export const formatRange = (from: string | null | undefined, to: string | null | undefined): string => {
  if (!from && !to) return "—";
  return `${formatDay(from)} – ${formatDay(to)}`;
};

// Recharts works in plain numbers, so money is handed to it in whole major units. Every
// label and tooltip still goes back through `formatMinor`, so the currency is never
// dropped — the same rule the ad performance chart follows.
export const toMajor = (minor: number): number => minor / 100;
