"use client";

import { useMemo, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { formatCount, formatDay, formatMoneyMinor, formatPercent } from "@/lib/ads/format";
import { UNAVAILABLE_TEXT, type AdUnavailableReason } from "@/lib/ads/insights";
import {
  mapEmptyStateFromApi,
  mapPaginationFromApi,
  type ListColumnChoice,
  type ListSort,
  type PerPage,
} from "@/lib/lists/types";
import type { AdCampaignBadge, AdCampaignRow, AdCampaignTablePage, AdFigure } from "@/lib/store/slices/adIntegrationsSlice";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ServerList, type ServerListColumn } from "@/components/shared/server-list";
import { Truncated } from "@/components/shared/field-help";
import { AdCampaignToggle } from "@/components/ads/campaign-toggle";
import { AdCampaignRowActions } from "@/components/ads/campaign-row-actions";
import { AdBudgetBar } from "@/components/ads/budget-bar";

// The campaigns table itself: every column the Campaigns tab shows, on the one
// shared list surface, so it sorts, pages, remembers its columns and exports the
// same way Leads and Contacts do.
//
// The column keys are the API's own (`toggle`, `name`, `spent`, …), so a stored
// column choice means the same thing on both sides.

// Each badge gets its own colour, because "paused" and "ended" are easy to
// confuse at a glance and the difference matters before anyone clicks a switch.
// The words are paired with the colour, never carried by it alone.
const BADGE_STYLE: Record<AdCampaignBadge, { label: string; className: string }> = {
  active: { label: "Active", className: "border-transparent bg-chart-2/15 text-chart-2" },
  paused: { label: "Paused", className: "border-transparent bg-chart-4/15 text-chart-4" },
  ended: { label: "Ended", className: "border-transparent bg-muted text-muted-foreground" },
  draft: { label: "Draft", className: "border-transparent bg-chart-1/15 text-chart-1" },
  error: { label: "Error", className: "border-transparent bg-destructive/15 text-destructive" },
  unknown: { label: "Unknown", className: "border-border bg-transparent text-muted-foreground" },
};

const NOT_AVAILABLE = "Not available";

// A figure the API says it cannot know. It is spelt out rather than shown as a
// dash or a zero, and the reason the API gave is in the tooltip.
function Figure({
  figure,
  format,
}: {
  figure: AdFigure;
  format: (value: number | null) => string;
}) {
  if (figure.available) return <>{format(figure.value)}</>;
  const reason = figure.unavailable_reason
    ? UNAVAILABLE_TEXT[figure.unavailable_reason as AdUnavailableReason]
    : undefined;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="cursor-help text-xs text-muted-foreground underline decoration-dotted">{NOT_AVAILABLE}</span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{reason ?? "This figure is not available yet."}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function StatusCell({ row }: { row: AdCampaignRow }) {
  const style = BADGE_STYLE[row.status_badge] ?? BADGE_STYLE.unknown;
  const detail = row.error
    ? row.error
    : row.provider_status
      ? `${row.provider_name} reports "${row.provider_status.replace(/_/g, " ")}".`
      : `${row.provider_name} has not reported a status yet.`;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className={cn("cursor-help", style.className)}>
            {style.label}
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{detail}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface CampaignsTableProps {
  table: AdCampaignTablePage | null;
  isLoading: boolean;
  canManage: boolean;
  showPlatformColumn: boolean;
  page: number;
  perPage: PerPage;
  sort: ListSort;
  onPageChange: (page: number) => void;
  onPerPageChange: (perPage: PerPage) => void;
  onSortChange: (sortBy: string, sortDir: "ASC" | "DESC") => void;
  columnChoices: ListColumnChoice[];
  columnHelp: Record<string, string>;
  onColumnsChange: (columns: ListColumnChoice[]) => void;
  onColumnsReset: () => void;
  hasFilters: boolean;
  onClearFilters: () => void;
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
  // Called once a platform has confirmed an edit or an archive, so the table is
  // read back rather than patched from a shape that does not carry a badge.
  onRowChanged: () => void;
}

export function AdCampaignsTable({
  table,
  isLoading,
  canManage,
  showPlatformColumn,
  page,
  perPage,
  sort,
  onPageChange,
  onPerPageChange,
  onSortChange,
  columnChoices,
  columnHelp,
  onColumnsChange,
  onColumnsReset,
  hasFilters,
  onClearFilters,
  toolbarStart,
  toolbarEnd,
  onRowChanged,
}: CampaignsTableProps) {
  const rows = table?.rows ?? [];

  // Edit, Duplicate and Archive, last in the row and never in the column chooser:
  // they are not a figure anybody would want to hide, and every row here is a
  // campaign the platform already has, so all three always apply.
  const trailing = useMemo<ServerListColumn<AdCampaignRow>[]>(
    () => [
      {
        key: "actions",
        header: <span className="sr-only">Actions</span>,
        label: "Actions",
        className: "w-12",
        render: (row) => <AdCampaignRowActions row={row} canManage={canManage} onChanged={onRowChanged} />,
      },
    ],
    [canManage, onRowChanged],
  );

  const columns = useMemo<ServerListColumn<AdCampaignRow>[]>(() => {
    const money = (minor: number | null, row: AdCampaignRow) => formatMoneyMinor(minor, row.currency);
    return [
      {
        // Not sortable: the switch shows the platform's state, and sorting a
        // table by a control people click would move rows under the cursor.
        key: "toggle",
        header: "On/Off",
        label: "On/Off",
        className: "w-24",
        render: (row) => <AdCampaignToggle row={row} canManage={canManage} />,
      },
      {
        key: "name",
        header: "Campaign",
        sortBy: "name",
        render: (row) => (
          <div className="min-w-0">
            <Truncated className="font-medium" value={row.name || row.external_id} />
            {/* The platform is only worth repeating under the name when the
                list holds more than one of them. */}
            {showPlatformColumn ? null : (
              <p className="text-xs text-muted-foreground">{row.account?.name || row.account?.id || row.provider_name}</p>
            )}
          </div>
        ),
      },
      {
        key: "objective",
        header: "Objective",
        sortBy: "objective",
        render: (row) => (row.objective ? row.objective.replace(/_/g, " ") : "—"),
      },
      {
        key: "platform",
        header: "Platform",
        render: (row) => row.provider_name,
      },
      {
        key: "status",
        header: "Status",
        sortBy: "status",
        render: (row) => <StatusCell row={row} />,
      },
      {
        key: "budget_daily",
        header: "Budget / day",
        sortBy: "budget_daily_minor",
        render: (row) =>
          row.budget_basis === "lifetime" ? (
            <span className="text-muted-foreground">
              {money(row.budget_lifetime_minor, row)} <span className="text-xs">for the whole run</span>
            </span>
          ) : (
            money(row.budget_daily_minor, row)
          ),
      },
      {
        // The spend-vs-budget bar lives in this cell rather than in a column of
        // its own: it is the same two numbers the column already shows, and a
        // new key here would not be in the stored column chooser, so it could
        // never be hidden like every other column can.
        key: "spent",
        header: "Spent",
        render: (row) => (
          <div className="space-y-1">
            <span>{money(row.metrics.spend_minor, row)}</span>
            <AdBudgetBar progress={row.budget_progress} currency={row.currency} compact />
          </div>
        ),
      },
      {
        key: "reach",
        header: "Reach",
        render: (row) => <Figure figure={row.metrics.reach} format={(value) => formatCount(value)} />,
      },
      { key: "impressions", header: "Impressions", render: (row) => formatCount(row.metrics.impressions) },
      { key: "clicks", header: "Clicks", render: (row) => formatCount(row.metrics.clicks) },
      { key: "ctr", header: "CTR", render: (row) => formatPercent(row.metrics.ctr) },
      { key: "cpc", header: "CPC", render: (row) => money(row.metrics.cpc_minor, row) },
      {
        key: "roas",
        header: "ROAS",
        render: (row) => (
          <Figure figure={row.metrics.roas} format={(value) => (value === null ? "—" : `${value.toFixed(2)}×`)} />
        ),
      },
      { key: "account", header: "Ad account", render: (row) => row.account?.name || row.account?.id || "—" },
      { key: "cpm", header: "CPM", render: (row) => money(row.metrics.cpm_minor, row) },
      {
        key: "leads",
        header: "Leads",
        render: (row) => (
          <span title={row.metrics.leads === null ? "This platform doesn't report a lead count" : undefined}>
            {formatCount(row.metrics.leads)}
          </span>
        ),
      },
      { key: "budget_lifetime", header: "Lifetime budget", render: (row) => money(row.budget_lifetime_minor, row) },
      { key: "currency", header: "Currency", render: (row) => row.currency ?? "—" },
      { key: "starts_at", header: "Starts", sortBy: "starts_at", render: (row) => formatDay(row.starts_at) ?? "—" },
      { key: "ends_at", header: "Ends", render: (row) => formatDay(row.ends_at) ?? "—" },
      {
        key: "last_synced_at",
        header: "Last synced",
        sortBy: "last_synced_at",
        render: (row) => formatDay(row.last_synced_at) ?? "—",
      },
    ];
  }, [canManage, showPlatformColumn]);

  return (
    <ServerList<AdCampaignRow>
      rows={rows}
      getRowId={(row) => row.id}
      columns={columns}
      trailing={trailing}
      isLoading={isLoading}
      pagination={mapPaginationFromApi(table?.pagination)}
      page={page}
      perPage={perPage}
      onPageChange={onPageChange}
      onPerPageChange={onPerPageChange}
      sort={sort}
      onSortChange={onSortChange}
      columnChoices={columnChoices}
      onColumnsChange={onColumnsChange}
      onColumnsReset={onColumnsReset}
      columnHelp={columnHelp}
      emptyState={mapEmptyStateFromApi(table?.emptyState)}
      noun="campaign"
      nounPlural="campaigns"
      hasFilters={hasFilters}
      hasAnyWithoutFilters={table?.hasAnyWithoutFilters ?? false}
      onClearFilters={onClearFilters}
      toolbarStart={toolbarStart}
      toolbarEnd={toolbarEnd}
    />
  );
}
