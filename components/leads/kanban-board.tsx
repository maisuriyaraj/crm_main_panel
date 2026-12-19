"use client";

import { useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";

import { MessageSquareWarning, Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { KanbanCard } from "@/components/leads/kanban-card";
import { OUTCOME_LABEL, type Lead, type LeadBoardColumn, type LeadOwner } from "@/lib/leads/types";

// The board reads the same list the table does, grouped by stage on the server
// (LD-V2): one column per stage, each with its own count and its own page of
// cards. So the filters, the search, the sort and the member's record scope are
// the table's, and switching view never shows a different set of leads.

interface KanbanColumnProps {
  column: LeadBoardColumn;
  owners: LeadOwner[];
  onOpen: (leadId: string) => void;
  // Absent when the column has no more cards, or while one is loading.
  onLoadMore?: () => void;
  loadingMore?: boolean;
  // Absent when the member cannot create a lead, or for the "No stage" column,
  // which is not a stage a new lead can be put on.
  onQuickAdd?: () => void;
}

function KanbanColumn({ column, owners, onOpen, onLoadMore, loadingMore, onQuickAdd }: KanbanColumnProps) {
  // A lead with no stage is not a drop target: there is no stage to move it to.
  const { setNodeRef, isOver } = useDroppable({ id: column.statusId ?? "__unstaged__", disabled: !column.statusId });

  const outcome = column.isWon ? "won" : column.isLost ? "lost" : null;
  const loadedValue = column.leads.reduce((sum, lead) => sum + (lead.value ?? 0), 0);

  return (
    <div className="flex h-full w-72 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-muted/30">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {column.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: column.color }} />}
          <span className="truncate text-sm font-medium">{column.name}</span>
          {/* The count is the server's, for the whole column — not how many cards
              happen to be loaded. */}
          <span className="text-xs text-muted-foreground">{column.count.toLocaleString("en-IN")}</span>
          {outcome && (
            <Badge variant={outcome === "won" ? "default" : "destructive"} className="shrink-0 text-[10px]">
              {OUTCOME_LABEL[outcome]}
            </Badge>
          )}
          {column.requiresReason && (
            <span className="shrink-0 text-muted-foreground" title="Moving a lead here needs a reason">
              <MessageSquareWarning className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
        {loadedValue > 0 && (
          <span className="text-xs text-muted-foreground">₹{loadedValue.toLocaleString("en-IN")}</span>
        )}
      </div>

      <div
        ref={setNodeRef}
        className={cn(
          // The cards scroll inside the column, so the stage name above them
          // and the add button below stay put however many there are.
          "thin-scrollbar flex min-h-[120px] min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-2 transition-colors",
          isOver && "bg-accent/50",
        )}
      >
        {column.leads.map((lead) => (
          <KanbanCard key={lead.id} lead={lead} owners={owners} onOpen={onOpen} />
        ))}

        {column.leads.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">No leads in this stage</p>
        )}

        {loadingMore && <Skeleton className="h-16 w-full" />}

        {/* Load-on-scroll in its honest form: the column says how many more
            there are and fetches the next page when asked. An automatic
            scroll trigger would fire while a card is being dragged. */}
        {onLoadMore && !loadingMore && (
          <Button type="button" variant="ghost" size="sm" onClick={onLoadMore}>
            Load more ({(column.count - column.leads.length).toLocaleString("en-IN")} left)
          </Button>
        )}
      </div>

      {onQuickAdd && (
        <div className="shrink-0 border-t border-border p-1">
          <Button type="button" variant="ghost" size="sm" className="w-full justify-start" onClick={onQuickAdd}>
            <Plus className="h-4 w-4" /> Add lead here
          </Button>
        </div>
      )}
    </div>
  );
}

interface KanbanBoardProps {
  columns: LeadBoardColumn[];
  owners: LeadOwner[];
  onOpen: (leadId: string) => void;
  // Absent when the user can't change stages: cards then don't drag.
  onMoveLead?: (leadId: string, newStatusId: string) => void;
  onLoadMore?: (statusId: string) => void;
  loadingColumnId?: string | null;
  // Opens the lead form with that stage already chosen.
  onQuickAdd?: (statusId: string) => void;
  isLoading?: boolean;
}

export function KanbanBoard({
  columns,
  owners,
  onOpen,
  onMoveLead,
  onLoadMore,
  loadingColumnId,
  onQuickAdd,
  isLoading = false,
}: KanbanBoardProps) {
  const [activeLead, setActiveLead] = useState<Lead | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const noSensors = useSensors();

  // dnd-kit auto-scrolls every scrollable ancestor by default, which drags the
  // whole page around. Restrict it to the board so only the columns scroll.
  // Memoized because the auto-scroller re-reads these options on every frame.
  const autoScroll = useMemo(
    () => ({ canScroll: (element: Element) => element === boardRef.current }),
    [],
  );

  // Where a just-dropped card has been put, until the server's own answer says
  // the same. Saving the stage is a round trip, and without this the card would
  // sit in its old column for the whole of it and then jump — which reads as the
  // drop having failed. `against` is the board answer the card was dropped on,
  // because the first answer to
  // arrive after that is the server's verdict, so a newer one retires the
  // stand-in whatever it says: if the move went through the card is already in
  // the new column and nothing visibly changes, and if it was refused the card
  // returns to where it came from, which is the honest thing to show.
  const [pendingMove, setPendingMove] = useState<
    { leadId: string; statusId: string; against: LeadBoardColumn[] } | null
  >(null);

  // The columns as drawn: the server's, with the pending move applied. The
  // card is taken out of the column it came from and put at the top of the one
  // it was dropped on, and the two counts follow it, so the board never shows a
  // count that disagrees with the cards under it.
  const shownColumns = useMemo(() => {
    // Spent as soon as a newer board answer has come back.
    if (!pendingMove || pendingMove.against !== columns) return columns;

    const moving = columns.flatMap((column) => column.leads).find((lead) => lead.id === pendingMove.leadId);
    // Already where it was dropped, or the card is no longer loaded — either
    // way there is nothing left to stand in for.
    if (!moving || moving.statusId === pendingMove.statusId) return columns;

    const moved = { ...moving, statusId: pendingMove.statusId };
    return columns.map((column) => {
      const without = column.leads.filter((lead) => lead.id !== pendingMove.leadId);
      const removed = without.length !== column.leads.length;

      if (column.statusId === pendingMove.statusId) {
        return { ...column, leads: [moved, ...without], count: column.count + (removed ? 0 : 1) };
      }
      if (!removed) return column;
      return { ...column, leads: without, count: Math.max(0, column.count - 1) };
    });
  }, [columns, pendingMove]);

  const loadedLeads = useMemo(() => shownColumns.flatMap((column) => column.leads), [shownColumns]);

  const handleDragStart = (event: DragStartEvent) => {
    const lead = loadedLeads.find((candidate) => candidate.id === event.active.id);
    setActiveLead(lead ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveLead(null);
    const { active, over } = event;
    if (!over) return;

    const leadId = String(active.id);
    const newStatusId = String(over.id);
    if (newStatusId === "__unstaged__") return;
    const lead = loadedLeads.find((candidate) => candidate.id === leadId);
    if (lead && lead.statusId !== newStatusId) {
      setPendingMove({ leadId, statusId: newStatusId, against: columns });
      onMoveLead?.(leadId, newStatusId);
    }
  };

  const handleDragCancel = () => setActiveLead(null);

  if (isLoading && columns.length === 0) {
    return (
      <div className="thin-scrollbar flex h-full gap-3 overflow-x-auto pb-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-64 w-72 shrink-0" />
        ))}
      </div>
    );
  }

  return (
    <DndContext
      sensors={onMoveLead ? sensors : noSensors}
      autoScroll={autoScroll}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      {/* h-full so the columns are as tall as the space the page gives the
          board and each one scrolls its own cards, rather than the longest
          column setting the height for all of them. */}
      <div ref={boardRef} className="thin-scrollbar flex h-full gap-3 overflow-x-auto pb-4">
        {shownColumns.map((column) => (
          <KanbanColumn
            key={column.statusId ?? "unstaged"}
            column={column}
            owners={owners}
            onOpen={onOpen}
            onLoadMore={
              column.hasMore && column.statusId && onLoadMore
                ? () => onLoadMore(column.statusId as string)
                : undefined
            }
            loadingMore={!!column.statusId && loadingColumnId === column.statusId}
            onQuickAdd={column.statusId && onQuickAdd ? () => onQuickAdd(column.statusId as string) : undefined}
          />
        ))}
        <div aria-hidden className="w-4 shrink-0" />
      </div>

      <DragOverlay>
        {activeLead ? (
          <div className="w-72">
            <KanbanCard lead={activeLead} owners={owners} onOpen={() => { }} dragOverlay />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
