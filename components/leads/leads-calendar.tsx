"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Phone } from "lucide-react";
import { format, isSameDay, isSameMonth } from "date-fns";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { KanbanCard } from "@/components/leads/kanban-card";
import { fromApiDay, spanLabel, weekdayNames } from "@/lib/leads/calendar";
import {
  CALENDAR_BASIS_LABEL,
  CALENDAR_SPAN_LABEL,
  CALL_STATUS_LABEL,
  hasNoName,
  leadDisplayName,
  type Lead,
  type LeadCalendar,
  type LeadCalendarBasis,
  type LeadCalendarSpan,
  type LeadOwner,
  type LeadStage,
} from "@/lib/leads/types";

// LD-V4. The calendar reads the same list every other view reads, grouped by
// the day each lead falls on, so the filters, the search and the member's
// record scope are the table's. Day, week and month are all one API window:
// only its width differs, which is why the span lives here and not in the
// filter state.
//
// Drag and drop is the board's: the same dnd-kit context, the same sensor and
// the same distance constraint, so a card behaves the same wherever it is
// dragged. Here a day is the drop target instead of a stage.

// The chip colours are the card's own call indicator, so a lead reads the same
// at chip size as it does at card size.
const CALL_DOT: Record<Lead["lastCallStatus"], string> = {
  answered: "bg-chart-2",
  follow_up: "bg-chart-4",
  not_answered: "bg-destructive",
  none: "bg-muted-foreground",
};

// How many chips one month cell shows before it says "+N more". A cell has
// room for a few names, and the API sends up to fifty per day.
const CHIPS_PER_CELL = 3;

// ─── One lead, at chip size (month view) ─────────────────────────────────────

interface LeadChipProps {
  lead: Lead;
  onOpen: (leadId: string) => void;
  draggable: boolean;
}

function LeadChip({ lead, onOpen, draggable }: LeadChipProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
    disabled: !draggable,
  });

  return (
    <button
      type="button"
      ref={draggable ? setNodeRef : undefined}
      {...(draggable ? listeners : {})}
      {...(draggable ? attributes : {})}
      onClick={() => onOpen(lead.id)}
      title={`${leadDisplayName(lead)} — ${CALL_STATUS_LABEL[lead.lastCallStatus ?? "none"]}`}
      className={cn(
        "flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[11px] hover:bg-accent",
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
        isDragging && "opacity-0",
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", CALL_DOT[lead.lastCallStatus ?? "none"])} />
      <span className={cn("truncate", hasNoName(lead) && "text-muted-foreground")}>
        {leadDisplayName(lead)}
      </span>
    </button>
  );
}

// ─── One lead, as a row (day view) ───────────────────────────────────────────

function LeadRow({
  lead,
  owners,
  stages,
  onOpen,
}: {
  lead: Lead;
  owners: LeadOwner[];
  stages: LeadStage[];
  onOpen: (id: string) => void;
}) {
  const ownerName = owners.find((owner) => owner.id === lead.assignedTo)?.fullName;
  const stageName = stages.find((stage) => stage.id === lead.statusId)?.name;

  return (
    <button
      type="button"
      onClick={() => onOpen(lead.id)}
      className="flex w-full items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-left hover:bg-accent"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className={cn("h-2 w-2 shrink-0 rounded-full", CALL_DOT[lead.lastCallStatus ?? "none"])} />
        <div className="min-w-0">
          <p className={cn("truncate text-sm font-medium", hasNoName(lead) && "font-normal text-muted-foreground")}>
            {leadDisplayName(lead)}
          </p>
          {lead.companyName && <p className="truncate text-xs text-muted-foreground">{lead.companyName}</p>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {lead.mobile && (
          // The number is a link for the same reason it is on the card: a row
          // should be enough to make the call. The click must not also open the
          // lead, so it stops there.
          <a
            href={`tel:${lead.mobile}`}
            onClick={(event) => event.stopPropagation()}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"
          >
            <Phone className="h-3 w-3" />
            {lead.mobile}
          </a>
        )}
        {ownerName && <span className="text-xs text-muted-foreground">{ownerName}</span>}
        {stageName && (
          <Badge variant="outline" className="text-[10px]">
            {stageName}
          </Badge>
        )}
      </div>
    </button>
  );
}

// ─── A day, as a drop target ─────────────────────────────────────────────────

function DayDrop({
  date,
  disabled,
  className,
  children,
}: {
  date: string;
  disabled: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${date}`, disabled });

  return (
    <div ref={setNodeRef} className={cn(className, isOver && !disabled && "bg-accent/60 ring-1 ring-ring")}>
      {children}
    </div>
  );
}

// ─── The view ────────────────────────────────────────────────────────────────

interface LeadsCalendarProps {
  calendar: LeadCalendar | null;
  owners: LeadOwner[];
  // Only the day view's rows name the stage; the card shows its own fields.
  stages: LeadStage[];
  span: LeadCalendarSpan;
  onSpanChange: (span: LeadCalendarSpan) => void;
  by: LeadCalendarBasis;
  onByChange: (by: LeadCalendarBasis) => void;
  // The date the window is built around, and the two ways of moving it.
  anchor: Date;
  onStep: (by: number) => void;
  onToday: () => void;
  onOpen: (leadId: string) => void;
  // Absent when the member cannot edit a lead, and ignored entirely while the
  // calendar is showing created dates: when a lead arrived cannot be changed.
  onReschedule?: (leadId: string, day: string) => void;
  // Narrows the calendar to one day, for a cell with more leads than it shows.
  onOpenDay: (day: string) => void;
  isLoading?: boolean;
}

export function LeadsCalendar({
  calendar,
  owners,
  stages,
  span,
  onSpanChange,
  by,
  onByChange,
  anchor,
  onStep,
  onToday,
  onOpen,
  onReschedule,
  onOpenDay,
  isLoading = false,
}: LeadsCalendarProps) {
  const [activeLead, setActiveLead] = useState<Lead | null>(null);

  // The board's own sensor and distance, so a click is never read as a drag.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const noSensors = useSensors();

  // Dragging reschedules, and only the follow-up date can be rescheduled. On
  // created date the cards are plainly not draggable rather than draggable and
  // refused: a drag that always fails is worse than one that cannot start.
  // The day view has no second day to drop onto, so nothing drags there.
  const canDrag = !!onReschedule && by === "next_followup_at" && span !== "day";

  const days = calendar?.days ?? [];
  const loadedLeads = useMemo(() => days.flatMap((day) => day.leads), [days]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveLead(loadedLeads.find((lead) => lead.id === event.active.id) ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveLead(null);
    const { active, over } = event;
    if (!over || !onReschedule) return;

    // The drop target names its own day, so the id is the only thing read —
    // never the dragged lead held in state, which the board avoids for the
    // same reason: by the time a drag ends that copy may be a render behind.
    const day = String(over.id).startsWith("day:") ? String(over.id).slice(4) : null;
    if (!day) return;

    // Dropped back on the day it came from: nothing to save.
    const from = days.find((entry) => entry.leads.some((candidate) => candidate.id === active.id));
    if (!from || from.date === day) return;

    onReschedule(String(active.id), day);
  };

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon" aria-label="Previous" onClick={() => onStep(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onToday}>
          Today
        </Button>
        <Button type="button" variant="outline" size="icon" aria-label="Next" onClick={() => onStep(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        <span className="ml-2 text-sm font-medium">{spanLabel(span, anchor)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Which date puts a lead on a day. Switching to the created date turns
            dragging off, so the toggle says as much. */}
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={by}
          onValueChange={(next) => next && onByChange(next as LeadCalendarBasis)}
        >
          {(["next_followup_at", "created_at"] as LeadCalendarBasis[]).map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              aria-label={CALENDAR_BASIS_LABEL[option]}
              title={option === "created_at" ? "When the lead arrived. Cards cannot be dragged in this mode." : undefined}
            >
              {CALENDAR_BASIS_LABEL[option]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={span}
          onValueChange={(next) => next && onSpanChange(next as LeadCalendarSpan)}
        >
          {(["day", "week", "month"] as LeadCalendarSpan[]).map((option) => (
            <ToggleGroupItem key={option} value={option} aria-label={CALENDAR_SPAN_LABEL[option]}>
              {CALENDAR_SPAN_LABEL[option]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  );

  const notice = by === "created_at" ? (
    <p className="text-xs text-muted-foreground">
      Showing when each lead arrived. That date cannot be changed, so cards do not drag in this mode.
    </p>
  ) : span === "day" ? (
    <p className="text-xs text-muted-foreground">
      Switch to Week or Month to drag a lead onto another day.
    </p>
  ) : null;

  const body = () => {
    if (isLoading && days.length === 0) {
      return <Skeleton className="h-96 w-full" />;
    }

    if (days.length === 0) {
      return (
        <div className="rounded-lg border border-border py-16 text-center">
          <p className="text-sm">Nothing to show for this period</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {by === "next_followup_at"
              ? "No lead has a follow-up in this range. A lead with no follow-up date set is not on the calendar."
              : "No lead was created in this range."}
          </p>
        </div>
      );
    }

    if (span === "day") {
      const day = days[0];
      return (
        <div className="space-y-2">
          {day.leads.length === 0 ? (
            <p className="rounded-lg border border-border py-12 text-center text-sm text-muted-foreground">
              Nothing on this day
            </p>
          ) : (
            day.leads.map((lead) => (
              <LeadRow key={lead.id} lead={lead} owners={owners} stages={stages} onOpen={onOpen} />
            ))
          )}
          {day.hasMore && (
            <p className="text-center text-xs text-muted-foreground">
              Showing {day.leads.length} of {day.count.toLocaleString("en-IN")}. Narrow your filters to see the rest.
            </p>
          )}
        </div>
      );
    }

    if (span === "week") {
      return (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
          {days.map((day) => {
            const date = fromApiDay(day.date);
            const today = isSameDay(date, new Date());
            return (
              <DayDrop
                key={day.date}
                date={day.date}
                disabled={!canDrag}
                className="flex min-h-40 flex-col rounded-lg border border-border bg-muted/20 transition-colors"
              >
                <div className="flex items-center justify-between border-b border-border px-2 py-1.5">
                  <span className={cn("text-xs font-medium", today && "text-primary")}>
                    {format(date, "EEE d")}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{day.count.toLocaleString("en-IN")}</span>
                </div>

                <div className="flex flex-1 flex-col gap-2 p-2">
                  {/* The board's card, at the width the column gives it. */}
                  {day.leads.map((lead) => (
                    <CalendarCard key={lead.id} lead={lead} owners={owners} onOpen={onOpen} draggable={canDrag} />
                  ))}
                  {day.leads.length === 0 && (
                    <p className="py-4 text-center text-[11px] text-muted-foreground">—</p>
                  )}
                  {day.count > day.leads.length && (
                    <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={() => onOpenDay(day.date)}>
                      +{(day.count - day.leads.length).toLocaleString("en-IN")} more
                    </Button>
                  )}
                </div>
              </DayDrop>
            );
          })}
        </div>
      );
    }

    // Month: whole weeks, so the grid has no ragged first and last row. The API
    // was asked for exactly these days, so they are laid out in sevens as they
    // arrive rather than recomputed here.
    return (
      <div className="space-y-1">
        <div className="grid grid-cols-7 gap-1">
          {weekdayNames().map((name) => (
            <div key={name} className="px-1 text-center text-[11px] font-medium text-muted-foreground">
              {name}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {days.map((day) => {
            const date = fromApiDay(day.date);
            const outside = !isSameMonth(date, anchor);
            const today = isSameDay(date, new Date());
            const shown = day.leads.slice(0, CHIPS_PER_CELL);
            // More than fits, or more than the API sent at all.
            const hidden = day.count - shown.length;

            return (
              <DayDrop
                key={day.date}
                date={day.date}
                disabled={!canDrag}
                className={cn(
                  "flex min-h-26 flex-col rounded-md border border-border p-1 transition-colors",
                  outside && "bg-muted/30",
                )}
              >
                <div className="flex items-center justify-between px-0.5">
                  <span
                    className={cn(
                      "text-[11px]",
                      outside ? "text-muted-foreground" : "font-medium",
                      today && "rounded bg-primary px-1 text-primary-foreground",
                    )}
                  >
                    {format(date, "d")}
                  </span>
                  {day.count > 0 && (
                    <span className="text-[10px] text-muted-foreground">{day.count.toLocaleString("en-IN")}</span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-1 flex-col gap-0.5">
                  {shown.map((lead) => (
                    <LeadChip key={lead.id} lead={lead} onOpen={onOpen} draggable={canDrag} />
                  ))}

                  {/* Rather than render a day that holds two hundred leads, the
                      cell hands the whole calendar over to that one day. */}
                  {hidden > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenDay(day.date)}
                      className="px-1 text-left text-[10px] text-muted-foreground hover:underline"
                    >
                      +{hidden.toLocaleString("en-IN")} more
                    </button>
                  )}
                </div>
              </DayDrop>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <DndContext
      sensors={canDrag ? sensors : noSensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveLead(null)}
    >
      <div className="space-y-3">
        {header}
        {notice}
        {calendar?.countsComplete === false && (
          <p className="text-xs text-muted-foreground">
            This period holds more leads than the calendar counts at once, so a day&apos;s number may be low. Narrow the
            range or the filters for exact counts.
          </p>
        )}
        {body()}
      </div>

      <DragOverlay>
        {activeLead ? (
          <div className="w-60">
            <KanbanCard lead={activeLead} owners={owners} onOpen={() => {}} dragOverlay />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

// The board's card in a week column. `static` is the prop the grid added for
// the same reason — a card that must not drag — and here it is switched by
// whether rescheduling is possible at all, so the card is draggable only when
// dropping it somewhere would really do something.
function CalendarCard({
  lead,
  owners,
  onOpen,
  draggable,
}: {
  lead: Lead;
  owners: LeadOwner[];
  onOpen: (leadId: string) => void;
  draggable: boolean;
}) {
  return <KanbanCard lead={lead} owners={owners} onOpen={onOpen} static={!draggable} />;
}
