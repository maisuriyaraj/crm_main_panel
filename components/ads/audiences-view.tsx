"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleAlert, Loader2, Plus, RefreshCw, Trash2, Users } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { notify } from "@/lib/commonFunctions";
import { describeAgo } from "@/lib/ads/format";
import {
  AUDIENCE_BADGE,
  QUALITY_BADGE,
  describeAudienceError,
  describeAudienceSource,
  type AdAudience,
  type AdAudienceStatus,
  type AdAudienceType,
} from "@/lib/ads/audiences";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import {
  reqToDeleteAdAudience,
  reqToGetAdAudiences,
  reqToResyncAdAudience,
} from "@/lib/store/slices/adAudiencesSlice";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AdAudienceCreateDialog } from "@/components/ads/audience-create-dialog";
import { AdTrackingSourcesPanel } from "@/components/ads/tracking-sources-panel";

// The Ad Manager's Audiences tab (SRS 6.8).
//
// Two sections on one tab, because the requirement puts them together and
// because they depend on each other: a retargeting audience cannot be built
// without a pixel, so the place to add a pixel has to be a click away.
//
// The whole list is OrbitOps' own record. Four of the five kinds are built at an
// ad platform in the background, which is why a freshly saved audience shows
// "Building…" rather than a size: a size only exists once a platform has
// reported one, and showing 0 until then would read as "nobody matched".

const ALL = "__all__";

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: ALL, label: "Any status" },
  { value: "active", label: "Active" },
  { value: "syncing", label: "Building" },
  { value: "draft", label: "Drafts" },
  { value: "error", label: "Errors" },
];

function StatusBadge({ audience }: { audience: AdAudience }) {
  const badge = AUDIENCE_BADGE[audience.status];
  // The API's own message wins when there is one: it says what went wrong with
  // this audience, while the hint only says what the status means.
  const detail = audience.error || badge.hint;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className={cn("cursor-help", badge.className)}>
            {audience.status_label || badge.label}
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{detail}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function QualityBadge({ audience }: { audience: AdAudience }) {
  if (!audience.quality || !audience.quality_label) return null;
  const badge = QUALITY_BADGE[audience.quality];
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className={cn("cursor-help", badge.className)}>
            {audience.quality_label}
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{badge.hint}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function AudienceRow({
  audience,
  canManage,
  busyDelete,
  busyResync,
  onResync,
  onDelete,
}: {
  audience: AdAudience;
  canManage: boolean;
  busyDelete: boolean;
  busyResync: boolean;
  onResync: () => void;
  onDelete: () => void;
}) {
  const source = describeAudienceSource(audience);

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold">{audience.name}</h3>
              <Badge variant="secondary">{audience.type_label}</Badge>
              <StatusBadge audience={audience} />
              <QualityBadge audience={audience} />
            </div>
            {source && <p className="text-sm text-muted-foreground">{source}</p>}
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {audience.can_resync && (
                <Button variant="outline" size="sm" onClick={onResync} disabled={busyResync}>
                  {busyResync ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
                  Resync
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={onDelete} disabled={busyDelete || !audience.can_delete}>
                {busyDelete ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
                Remove
              </Button>
            </div>
          )}
        </div>

        <dl className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">Size</dt>
            {/* The API decides the words for a size nobody has reported yet, so
                "Not synced yet" and a real figure are never confused here. */}
            <dd className={cn("font-medium", !audience.size_known && "text-muted-foreground")}>
              {audience.size_label ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Platform</dt>
            <dd className="font-medium">{audience.provider_name}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Identifiers sent</dt>
            <dd className="font-medium">
              {audience.hash_count === null ? "—" : new Intl.NumberFormat(undefined).format(audience.hash_count)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last synced</dt>
            <dd className="font-medium">
              {audience.reaches_platform ? describeAgo(audience.last_synced_at) : "Not applicable"}
            </dd>
          </div>
        </dl>

        {audience.error && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertTitle>This audience needs attention</AlertTitle>
            <AlertDescription>{audience.error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

export function AdAudiencesView({
  platforms,
  section,
  onSectionChange,
}: {
  platforms: { provider: AdProvider; name: string }[];
  section: "audiences" | "tracking";
  onSectionChange: (next: "audiences" | "tracking") => void;
}) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const { items, pagination, types, privacyNote, isLoading, error, deletingId, resyncingId } = useAppSelector(
    (state) => state.adAudiences,
  );

  const canManage = can("ads.manage");
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<AdAudience | null>(null);

  const load = useCallback(
    (nextPage = page) =>
      dispatch(
        reqToGetAdAudiences({
          data: {
            ...(typeFilter === ALL ? {} : { type: typeFilter as AdAudienceType }),
            ...(statusFilter === ALL ? {} : { status: statusFilter as AdAudienceStatus }),
            page: nextPage,
          },
        }),
      ),
    [dispatch, page, statusFilter, typeFilter],
  );

  useEffect(() => {
    if (section !== "audiences") return;
    load(page);
    // `load` is left out on purpose: it changes with the page it was built for,
    // and reacting to that would fetch twice for one change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, page, typeFilter, statusFilter]);

  // Changing a filter starts again at the first page, because page 3 of a
  // different list is not where anybody wanted to be.
  const changeFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };

  const confirmRemove = () => {
    if (!removing) return;
    const audience = removing;
    setRemoving(null);
    dispatch(
      reqToDeleteAdAudience({
        data: { id: audience.id },
        // The API's own sentence says whether the audience was left at the
        // platform, which is the part somebody needs to hear.
        onSuccess: (result) => notify(result.message),
        onFailure: (error) => notify(describeAudienceError(error, "Couldn't remove the audience"), { type: "error" }),
      }),
    );
  };

  const resync = (audience: AdAudience) =>
    dispatch(
      reqToResyncAdAudience({
        data: { id: audience.id },
        onSuccess: () => notify("OrbitOps is syncing this audience with the platform."),
        onFailure: (error) => notify(describeAudienceError(error, "Couldn't sync the audience"), { type: "error" }),
      }),
    );

  const sectionTabs = useMemo(
    () =>
      [
        { key: "audiences" as const, label: "Saved audiences" },
        { key: "tracking" as const, label: "Tracking sources" },
      ].map((entry) => (
        <button
          key={entry.key}
          type="button"
          onClick={() => onSectionChange(entry.key)}
          aria-current={section === entry.key ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm transition-colors",
            section === entry.key ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {entry.label}
        </button>
      )),
    [onSectionChange, section],
  );

  return (
    <div className="space-y-5">
      <div className="flex w-fit items-center gap-1 rounded-lg border p-1">{sectionTabs}</div>

      {section === "tracking" ? (
        <AdTrackingSourcesPanel />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="audience-type-filter">Type</Label>
                <Select value={typeFilter} onValueChange={changeFilter(setTypeFilter)}>
                  <SelectTrigger id="audience-type-filter" className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Any type</SelectItem>
                    {types.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="audience-status-filter">Status</Label>
                <Select value={statusFilter} onValueChange={changeFilter(setStatusFilter)}>
                  <SelectTrigger id="audience-status-filter" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_FILTERS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {canManage && (
              <Button onClick={() => setCreating(true)}>
                <Plus aria-hidden /> New audience
              </Button>
            )}
          </div>

          {privacyNote && (
            <p className="text-sm text-muted-foreground">{privacyNote}</p>
          )}

          {error && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertTitle>Something went wrong</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {isLoading && items.length === 0 && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Loading your audiences…
            </p>
          )}

          {!isLoading && items.length === 0 && (
            <Card>
              <CardContent className="space-y-3 pt-6 text-center">
                <Users className="mx-auto size-6 text-muted-foreground" aria-hidden />
                <p className="font-medium">No audiences found.</p>
                <p className="text-sm text-muted-foreground">
                  An audience is a reusable group of people your ads can be aimed at — a saved targeting selection, your
                  own leads matched by a one-way hash, an uploaded customer list, a lookalike or a retargeting segment.
                </p>
                {canManage && (
                  <Button onClick={() => setCreating(true)}>
                    <Plus aria-hidden /> New audience
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {items.map((audience) => (
            <AudienceRow
              key={audience.id}
              audience={audience}
              canManage={canManage}
              busyDelete={deletingId === audience.id}
              busyResync={resyncingId === audience.id}
              onResync={() => resync(audience)}
              onDelete={() => setRemoving(audience)}
            />
          ))}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Page {pagination.page} of {pagination.totalPages} · {pagination.total} audiences
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={pagination.page <= 1 || isLoading}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))}
                  disabled={pagination.page >= pagination.totalPages || isLoading}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <AdAudienceCreateDialog
        open={creating}
        onOpenChange={setCreating}
        types={types}
        platforms={platforms}
        audiences={items}
        onCreated={() => load(1)}
      />

      <AlertDialog open={!!removing} onOpenChange={(next) => !next && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this audience?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.live_at_platform
                ? `"${removing.name}" will be taken off this list. It stays at ${removing.provider_name}, because an ad set there may be using it — delete it in ${removing.provider_name}'s own manager if you want it gone.`
                : `"${removing?.name ?? ""}" will be removed. It was never sent to an ad platform, so nothing changes there.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRemove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
