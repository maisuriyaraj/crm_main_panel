"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowDown, ArrowUp, CalendarClock, Minus } from "lucide-react";

import {
  LEAD_RANGE_LABELS,
  SCOPE_WORDS,
  daysForRange,
  formatFollowupMoment,
  formatLeadCount,
  formatLeadDay,
  formatLeadPercent,
  type LeadAnalyticsRange,
  type LeadAnalyticsResponse,
  type LeadChange,
  type LeadGroupCount,
} from "@/lib/leads/analytics";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { clearLeadAnalytics, reqToGetLeadAnalytics } from "@/lib/store/slices/leadAnalyticsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

// LD-R1's six widgets, every figure counted by the API over every matching lead and over
// the member's own record scope. This tab used to work its charts out here in the browser
// from the page of leads the list had loaded, so each number was really "of the first
// page or two" — the alert the screen had to show above it said as much. Nothing here
// counts leads any more; it draws what the API answers.
//
// One request feeds all six widgets, so there is one skeleton and one Retry: the widgets
// come from one set of counts, and showing half of them from an older answer would let
// two charts on the same screen disagree.

interface LeadAnalyticsProps {
  // The board the figures are about. Left out, the API answers the organization's
  // default board — the same rule the list, the kanban and the export follow.
  pipelineId?: string | null;
  // Opens a lead's detail, so a follow-up in the list is one click from the work.
  onOpenLead?: (leadId: string) => void;
}

const SLICE_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

const stageConfig: ChartConfig = { count: { label: "Leads", color: "var(--chart-1)" } };
const trendConfig: ChartConfig = { count: { label: "New leads", color: "var(--chart-2)" } };
const funnelConfig: ChartConfig = { reached: { label: "Reached", color: "var(--chart-3)" } };

export function LeadAnalytics({ pipelineId, onOpenLead }: LeadAnalyticsProps) {
  const dispatch = useAppDispatch();
  const { data, isLoading, error } = useAppSelector((state) => state.leadAnalytics);

  const [range, setRange] = useState<LeadAnalyticsRange>("30d");
  const [custom, setCustom] = useState(() => daysForRange("30d"));

  const load = useCallback(
    () =>
      dispatch(
        reqToGetLeadAnalytics({
          data: {
            pipeline_id: pipelineId ?? undefined,
            range,
            from: custom.from,
            to: custom.to,
          },
        }),
      ),
    [dispatch, pipelineId, range, custom.from, custom.to],
  );

  useEffect(() => {
    load();
  }, [load]);

  // A board or a period the figures on screen are not about must not stay under a new
  // heading while the next answer is on its way.
  useEffect(() => {
    dispatch(clearLeadAnalytics());
  }, [dispatch, pipelineId]);

  // Switching to Custom starts from what the chosen preset covered, so the two date
  // boxes open on a sensible period rather than empty.
  const changeRange = (next: LeadAnalyticsRange) => {
    if (next === "custom" && range !== "custom") {
      setCustom(daysForRange(range === "custom" ? "30d" : range));
    }
    setRange(next);
  };

  const setCustomDay = (which: "from" | "to", value: string) => {
    if (!value) return;
    setCustom((current) => ({ ...current, [which]: value }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-medium">Lead performance</p>
          <p className="text-xs text-muted-foreground">
            {data
              ? `${data.pipeline.name} · ${data.range.from} to ${data.range.to}`
              : "Counted across every matching lead, not just the page on screen."}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="lead-analytics-range">Date range</Label>
            <Select value={range} onValueChange={(value) => changeRange(value as LeadAnalyticsRange)}>
              <SelectTrigger id="lead-analytics-range" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(LEAD_RANGE_LABELS) as LeadAnalyticsRange[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {LEAD_RANGE_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {range === "custom" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="lead-analytics-from">From</Label>
                <Input
                  id="lead-analytics-from"
                  type="date"
                  className="w-40"
                  value={custom.from}
                  max={custom.to}
                  onChange={(event) => setCustomDay("from", event.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="lead-analytics-to">To</Label>
                <Input
                  id="lead-analytics-to"
                  type="date"
                  className="w-40"
                  value={custom.to}
                  min={custom.from}
                  onChange={(event) => setCustomDay("to", event.target.value)}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {error ? (
        <Failed message={error} onRetry={load} />
      ) : isLoading && !data ? (
        <LeadAnalyticsSkeleton />
      ) : data ? (
        <Widgets data={data} onOpenLead={onOpenLead} />
      ) : null}
    </div>
  );
}

function Widgets({ data, onOpenLead }: { data: LeadAnalyticsResponse; onOpenLead?: (leadId: string) => void }) {
  const scopeWord = SCOPE_WORDS[data.scope];

  return (
    <div className="space-y-4">
      {/* Someone on Own or Team scope must not read their own numbers as the
          company's. The API says which scope it answered for. */}
      {scopeWord && (
        <Alert role="status">
          <AlertDescription>{scopeWord}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Total leads" value={formatLeadCount(data.total_leads)} hint="On this board, as of now" />
        <Kpi
          label="New leads"
          value={formatLeadCount(data.new_leads_over_time.total.value)}
          hint={`${data.range.days} day${data.range.days === 1 ? "" : "s"}`}
          change={data.new_leads_over_time.total}
        />
        <Kpi
          label="Win rate"
          value={formatLeadPercent(data.stage_conversion.win_rate.percent)}
          hint={
            data.stage_conversion.win_rate.finished > 0
              ? `${formatLeadCount(data.stage_conversion.win_rate.won)} won of ${formatLeadCount(data.stage_conversion.win_rate.finished)} closed`
              : "Nothing closed yet"
          }
        />
        <Kpi
          label="Follow-ups"
          value={
            data.follow_ups.available ? formatLeadCount((data.follow_ups.due_today ?? 0) + (data.follow_ups.overdue ?? 0)) : "—"
          }
          hint={data.follow_ups.available ? "Due today and overdue" : "Not available yet"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <StageChart data={data} />
        <TrendChart data={data} />
        <GroupChart
          title="Leads by source"
          empty="No leads on this board yet, so there are no sources to split up."
          groups={data.by_source.sources}
        />
        <GroupChart
          title="Leads by owner"
          empty="No leads on this board yet, so there is nobody to split them between."
          groups={data.by_owner.owners}
        />
        <FunnelChart data={data} />
        <FollowUps data={data} onOpenLead={onOpenLead} />
      </div>

      <div className="space-y-1">
        {data.notes.map((note) => (
          <p key={note} className="text-xs text-muted-foreground">
            {note}
          </p>
        ))}
      </div>
    </div>
  );
}

// ─── KPI tiles ───────────────────────────────────────────────────────────────

function Kpi({
  label,
  value,
  hint,
  change,
}: {
  label: string;
  value: string;
  hint?: string;
  change?: LeadChange;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <p className="text-2xl font-bold tabular-nums">{value}</p>
        {change ? <Change change={change} /> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

// More leads is always better news, so the arrow's colour follows its direction here —
// unlike the Ad Manager, where the API has to say whether a fall is good.
function Change({ change }: { change: LeadChange }) {
  if (!change.comparable) return <p className="text-xs text-muted-foreground">No earlier period to compare</p>;
  if (change.change_pct === null) {
    return <p className="text-xs text-muted-foreground">New in this period</p>;
  }
  const Icon = change.direction === "up" ? ArrowUp : change.direction === "down" ? ArrowDown : Minus;
  const tone =
    change.direction === "up" ? "text-chart-2" : change.direction === "down" ? "text-destructive" : "text-muted-foreground";
  return (
    <p className={`flex items-center gap-1 text-xs ${tone}`}>
      <Icon className="size-3" aria-hidden />
      {formatLeadPercent(Math.abs(change.change_pct))} vs previous period
    </p>
  );
}

// ─── Leads by stage ──────────────────────────────────────────────────────────

function StageChart({ data }: { data: LeadAnalyticsResponse }) {
  // Two stages can carry the same name, so the row key is the stage's own id.
  const rows = data.by_stage.stages.map((stage) => ({
    key: String(stage.status_id ?? "none"),
    name: stage.name,
    count: stage.count,
    color: stage.color || "var(--chart-1)",
  }));

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Leads by stage</CardTitle>
      </CardHeader>
      <CardContent>
        {data.by_stage.total === 0 ? (
          <Empty>No leads on this board yet.</Empty>
        ) : (
          <ChartContainer config={stageConfig} className="h-64 w-full">
            <BarChart data={rows}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
              <ChartTooltip content={<ChartTooltipContent />} />
              {/* Each stage keeps the colour the tenant gave it, so the chart and the
                  board read as the same pipeline. */}
              <Bar dataKey="count" radius={4}>
                {rows.map((row) => (
                  <Cell key={row.key} fill={row.color} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}

// ─── New leads over time ─────────────────────────────────────────────────────

function TrendChart({ data }: { data: LeadAnalyticsResponse }) {
  const rows = useMemo(
    () => data.new_leads_over_time.points.map((point) => ({ day: formatLeadDay(point.day), count: point.count })),
    [data.new_leads_over_time.points],
  );
  const nothing = data.new_leads_over_time.points.every((point) => point.count === 0);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">New leads over time</CardTitle>
      </CardHeader>
      <CardContent>
        {nothing ? (
          <Empty>No lead was added in this period.</Empty>
        ) : (
          <ChartContainer config={trendConfig} className="h-64 w-full">
            <LineChart data={rows}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} minTickGap={24} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line type="monotone" dataKey="count" stroke="var(--color-count)" strokeWidth={2} dot={false} />
            </LineChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}

// ─── By source / by owner ────────────────────────────────────────────────────

// One donut for both, because they are the same shape of answer: named groups, a bucket
// for the ones with nothing set, and a folded tail.
function GroupChart({ title, groups, empty }: { title: string; groups: LeadGroupCount[]; empty: string }) {
  const slices = useMemo(
    () =>
      groups.map((group, index) => ({
        key: `${group.is_empty ? "empty" : group.is_other ? "other" : group.id}`,
        name: group.name,
        count: group.count,
        percent: group.percent,
        // A "no source" or "unassigned" slice is deliberately grey: it is the absence of
        // a value, not one more value.
        color: group.is_empty ? "var(--muted-foreground)" : SLICE_COLORS[index % SLICE_COLORS.length],
        inactive: group.is_active === false,
      })),
    [groups],
  );
  const config: ChartConfig = useMemo(
    () => Object.fromEntries(slices.map((slice) => [slice.key, { label: slice.name, color: slice.color }])),
    [slices],
  );

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {slices.length === 0 ? (
          <Empty>{empty}</Empty>
        ) : (
          <>
            <ChartContainer config={config} className="mx-auto h-48 w-full max-w-xs">
              <PieChart>
                <ChartTooltip
                  content={<ChartTooltipContent hideLabel formatter={(value, name) => `${name}: ${formatLeadCount(Number(value))}`} />}
                />
                <Pie data={slices} dataKey="count" nameKey="name" innerRadius={45} outerRadius={75} strokeWidth={2}>
                  {slices.map((slice) => (
                    <Cell key={slice.key} fill={slice.color} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>

            {/* The figures in writing beside the donut: a share is hard to read off a
                slice, and someone may be using a screen reader. */}
            <ul className="space-y-1 text-sm">
              {slices.map((slice) => (
                <li key={slice.key} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} aria-hidden />
                    <span className="truncate">{slice.name}</span>
                    {/* Their leads did not go anywhere when they left, so they are still
                        named — and marked, so nobody chases a person who has gone. */}
                    {slice.inactive && (
                      <Badge variant="outline" className="text-[10px]">
                        inactive
                      </Badge>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatLeadCount(slice.count)}
                    {slice.percent !== null && ` · ${formatLeadPercent(slice.percent)}`}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Stage conversion ────────────────────────────────────────────────────────

function FunnelChart({ data }: { data: LeadAnalyticsResponse }) {
  const conversion = data.stage_conversion;
  const rows = conversion.steps.map((step) => ({
    key: String(step.status_id ?? "none"),
    name: step.name,
    reached: step.reached,
    percent: step.percent_of_first,
    step: step.percent_of_previous,
    terminal: step.is_won || step.is_lost,
  }));

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Stage conversion</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl font-bold tabular-nums">{formatLeadPercent(conversion.win_rate.percent)}</span>
          <span className="text-xs text-muted-foreground">
            win rate ·{" "}
            {conversion.win_rate.finished > 0
              ? `${formatLeadCount(conversion.win_rate.won)} won, ${formatLeadCount(conversion.win_rate.lost)} lost`
              : "no lead has been won or lost yet"}
          </span>
        </div>

        {conversion.placed === 0 ? (
          <Empty>No lead has reached a stage on this board yet.</Empty>
        ) : (
          <>
            {/* A horizontal bar per step, widest first: a funnel read top to bottom. */}
            <ChartContainer config={funnelConfig} className="h-56 w-full">
              <BarChart data={rows} layout="vertical">
                <CartesianGrid horizontal={false} />
                <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
                <YAxis type="category" dataKey="name" width={110} tickLine={false} axisLine={false} fontSize={12} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="reached" radius={4}>
                  {rows.map((row) => (
                    // A won or lost stage is the end of the road, not a deeper point of
                    // the funnel, so it is drawn apart from the progression.
                    <Cell key={row.key} fill={row.terminal ? "var(--chart-5)" : "var(--color-reached)"} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>

            <ul className="space-y-1 text-sm">
              {rows.map((row) => (
                <li key={row.key} className="flex items-center justify-between gap-3">
                  <span className="truncate">{row.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatLeadCount(row.reached)} · {formatLeadPercent(row.percent)}
                    {row.step !== null && ` · ${formatLeadPercent(row.step)} of previous`}
                  </span>
                </li>
              ))}
            </ul>

            {/* The API's own words. This is where leads are now, not where they have
                been, and the screen must not let it be read as history. */}
            <p className="text-xs text-muted-foreground">{conversion.note}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Follow-ups ──────────────────────────────────────────────────────────────

function FollowUps({ data, onOpenLead }: { data: LeadAnalyticsResponse; onOpenLead?: (leadId: string) => void }) {
  const followUps = data.follow_ups;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Follow-ups</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!followUps.available ? (
          <Empty>Follow-up tracking isn&apos;t available yet.</Empty>
        ) : (
          <>
            <div className="flex gap-6">
              <div>
                <p className="text-2xl font-bold tabular-nums">{formatLeadCount(followUps.due_today)}</p>
                <p className="text-xs text-muted-foreground">Due today</p>
              </div>
              <div>
                <p
                  className={`text-2xl font-bold tabular-nums ${(followUps.overdue ?? 0) > 0 ? "text-destructive" : ""}`}
                >
                  {formatLeadCount(followUps.overdue)}
                </p>
                <p className="text-xs text-muted-foreground">Overdue</p>
              </div>
            </div>

            {followUps.soonest && followUps.soonest.length > 0 ? (
              <ul className="space-y-2">
                {followUps.soonest.map((task) => {
                  const leadId = task.lead ? String(task.lead.id) : null;
                  return (
                    <li key={String(task.id)} className="flex items-start justify-between gap-3 border-b pb-2 last:border-0 last:pb-0">
                      <div className="min-w-0 space-y-0.5">
                        {leadId && onOpenLead ? (
                          <button
                            type="button"
                            className="truncate text-sm font-medium underline-offset-2 hover:underline"
                            onClick={() => onOpenLead(leadId)}
                          >
                            {task.lead?.name}
                          </button>
                        ) : (
                          <p className="truncate text-sm font-medium">{task.lead?.name ?? "Lead removed"}</p>
                        )}
                        <p className="truncate text-xs text-muted-foreground">
                          {task.lead?.company_name ? `${task.lead.company_name} · ` : ""}
                          {formatFollowupMoment(task.followup_date)}
                          {task.assignee ? ` · ${task.assignee.full_name}` : ""}
                        </p>
                      </div>
                      {task.is_overdue ? (
                        <Badge variant="destructive" className="shrink-0 text-[10px]">
                          <AlertTriangle className="size-3" aria-hidden /> overdue
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          <CalendarClock className="size-3" aria-hidden /> today
                        </Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>Nothing is due today and nothing is overdue.</Empty>
            )}

            {/* Due "today" is the organization's own day, which may not be the
                reader's, so the day being counted is said rather than assumed. */}
            {followUps.today && (
              <p className="text-xs text-muted-foreground">
                Counted for {followUps.today}
                {followUps.timezone ? ` (${followUps.timezone})` : ""}.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Shared states ───────────────────────────────────────────────────────────

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

// One failure for the whole tab, because one request feeds every widget.
function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="space-y-3">
      <Alert variant="destructive" role="status">
        <AlertTitle>Analytics could not be loaded</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function LeadAnalyticsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <Card key={key}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-24" />
            </CardHeader>
            <CardContent className="space-y-2">
              <Skeleton className="h-7 w-16" />
              <Skeleton className="h-3 w-28" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3, 4, 5].map((key) => (
          <Card key={key}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-32" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-56 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
