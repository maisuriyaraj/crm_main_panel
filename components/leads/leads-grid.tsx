"use client";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { KanbanCard } from "@/components/leads/kanban-card";
import { type Lead, type LeadOwner } from "@/lib/leads/types";
import { type ListEmptyState } from "@/lib/lists/types";

// The Grid view reads the very same list the table does, so the filters, the
// search, the sort and the member's record scope are the table's — the only
// difference is the shape it is drawn in. The card is the board's card,
// unchanged, so a lead looks the same wherever it is browsed.
//
// A grid grows downward: a later page is appended to the cards already on
// screen rather than replacing them, which is why paging here is one button at
// the foot instead of the table's numbered pages.

interface LeadsGridProps {
  leads: Lead[];
  owners: LeadOwner[];
  onOpen: (leadId: string) => void;
  // How many the filters match in all, so the button can say what is left.
  total: number;
  // Absent when every matching lead is already on screen.
  onLoadMore?: () => void;
  // The first page is still loading, so there is nothing to show yet.
  isLoading?: boolean;
  // A later page is loading; the cards above it stay where they are.
  isLoadingMore?: boolean;
  emptyState?: ListEmptyState | null;
  hasFilters?: boolean;
  onClearFilters?: () => void;
  createAction?: { label: string; onClick: () => void };
}

export function LeadsGrid({
  leads,
  owners,
  onOpen,
  total,
  onLoadMore,
  isLoading = false,
  isLoadingMore = false,
  emptyState,
  hasFilters = false,
  onClearFilters,
  createAction,
}: LeadsGridProps) {
  // Only while nothing has been loaded yet. Once there are cards, a later page
  // loading must not blank the ones the member is looking at.
  if (isLoading && leads.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
          <Skeleton key={index} className="h-40 w-full" />
        ))}
      </div>
    );
  }

  if (leads.length === 0) {
    // The API says what an empty list should say and offer, so the grid shows
    // the same words the table would rather than inventing its own.
    return (
      <div className="rounded-lg border border-border py-16 text-center">
        <p className="text-sm">{emptyState?.title ?? "No leads to show"}</p>
        {emptyState?.message && (
          <p className="mt-1 text-xs text-muted-foreground">{emptyState.message}</p>
        )}
        <div className="mt-4 flex justify-center gap-2">
          {emptyState?.action === "create" && createAction && emptyState.canCreate && (
            <Button size="sm" onClick={createAction.onClick}>
              {createAction.label}
            </Button>
          )}
          {(emptyState?.action === "clear_filters" || (!emptyState && hasFilters)) && onClearFilters && (
            <Button size="sm" variant="outline" onClick={onClearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </div>
    );
  }

  const remaining = Math.max(0, total - leads.length);

  return (
    <div className="space-y-4">
      {/* Wraps to whatever width the viewport gives it; the card itself sets no
          width, so each one fills its cell. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {leads.map((lead) => (
          <KanbanCard key={lead.id} lead={lead} owners={owners} onOpen={onOpen} static />
        ))}

        {isLoadingMore && [0, 1, 2, 3].map((index) => <Skeleton key={`more-${index}`} className="h-40 w-full" />)}
      </div>

      {/* A button rather than a scroll trigger, for the same reason the board's
          columns use one: it loads when asked, and it can say how many are left. */}
      {onLoadMore && !isLoadingMore && remaining > 0 && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" onClick={onLoadMore}>
            Load more ({remaining.toLocaleString("en-IN")} left)
          </Button>
        </div>
      )}

      <p className="text-center text-xs text-muted-foreground">
        Showing {leads.length.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}
      </p>
    </div>
  );
}
