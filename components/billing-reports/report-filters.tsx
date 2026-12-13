"use client";

import { CalendarDays } from "lucide-react";

import {
  GRANULARITY_LABEL,
  type BillingReportGranularity,
} from "@/lib/billing-reports/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// The period every report on the screen is drawn for, and how finely the revenue and
// payments series are bucketed.
//
// One period for all seven reports on purpose: they are read together and compared with
// each other, and a screen where revenue showed March while the collection rate showed
// the quarter would be a screen nobody could trust. The one report this does not govern
// is Aging, which is always a statement about today — an invoice from two years ago that
// is still unpaid is exactly the row it exists to show — and that report says so itself.
//
// The presets are what an accountant actually asks for. "This month" is the default
// because it is the period the screen opens on, and it matches what the server does when
// no dates are sent.

export interface ReportPeriod {
  from: string;
  to: string;
}

interface ReportFiltersProps {
  period: ReportPeriod;
  onPeriodChange: (period: ReportPeriod) => void;
  granularity: BillingReportGranularity | null;
  onGranularityChange: (granularity: BillingReportGranularity | null) => void;
  // What the server actually used, which is what the buckets on screen are. Shown as the
  // placeholder when nothing has been chosen, so "Automatic" is never a mystery.
  resolvedGranularity: BillingReportGranularity | null;
  disabled?: boolean;
}

// A day in the browser's own timezone, as YYYY-MM-DD. The server resolves "today" in the
// organization's timezone; this is only what a date input needs as a bound.
const dayText = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

// The presets, each as the two days it means. Built from "now" each time they are
// offered, so a screen left open overnight does not hand back yesterday's month.
const presetsFor = (now: Date): Array<{ key: string; label: string; period: ReportPeriod }> => {
  const today = dayText(now);
  const thisMonth = startOfMonth(now);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
  // The Indian financial year, which is what a GST return is filed against: 1 April to
  // 31 March. Before April, the current year started last April.
  const fyStart = new Date(now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1, 3, 1);

  return [
    { key: "this_month", label: "This month", period: { from: dayText(thisMonth), to: today } },
    { key: "last_month", label: "Last month", period: { from: dayText(lastMonthStart), to: dayText(lastMonthEnd) } },
    { key: "this_quarter", label: "This quarter", period: { from: dayText(quarterStart), to: today } },
    { key: "this_fy", label: "This financial year", period: { from: dayText(fyStart), to: today } },
  ];
};

export function ReportFilters({
  period,
  onPeriodChange,
  granularity,
  onGranularityChange,
  resolvedGranularity,
  disabled = false,
}: ReportFiltersProps) {
  const now = new Date();
  const presets = presetsFor(now);
  const today = dayText(now);

  const active = presets.find((preset) => preset.period.from === period.from && preset.period.to === period.to);

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        {presets.map((preset) => (
          <Button
            key={preset.key}
            type="button"
            size="sm"
            variant={active?.key === preset.key ? "default" : "outline"}
            disabled={disabled}
            onClick={() => onPeriodChange(preset.period)}
          >
            {preset.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="report-from" className="text-xs text-muted-foreground">
            From
          </Label>
          <Input
            id="report-from"
            type="date"
            className="w-40"
            value={period.from}
            max={period.to || today}
            disabled={disabled}
            onChange={(event) => onPeriodChange({ ...period, from: event.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="report-to" className="text-xs text-muted-foreground">
            To
          </Label>
          <Input
            id="report-to"
            type="date"
            className="w-40"
            value={period.to}
            min={period.from || undefined}
            disabled={disabled}
            onChange={(event) => onPeriodChange({ ...period, to: event.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Group by</Label>
          {/* "Automatic" is a real choice, not an empty one: the server picks the bucket
              size from how long the range is, so a year never arrives as 366 points and
              a week never as a single bar. */}
          <Select
            value={granularity ?? "auto"}
            disabled={disabled}
            onValueChange={(value) =>
              onGranularityChange(value === "auto" ? null : (value as BillingReportGranularity))
            }
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">
                Automatic
                {resolvedGranularity ? ` (${GRANULARITY_LABEL[resolvedGranularity].toLowerCase()})` : ""}
              </SelectItem>
              {(Object.keys(GRANULARITY_LABEL) as BillingReportGranularity[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {GRANULARITY_LABEL[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        A report can cover up to 366 days. Aging always shows what is owed today, whatever
        dates you choose here.
      </p>
    </div>
  );
}
