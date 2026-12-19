"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Filter, Phone, Plus, Settings2, Upload } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { cn } from "@/lib/utils";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { useAuth } from "@/hooks/useAuth";
import { useCreateFromUrl } from "@/hooks/useCreateFromUrl";
import { useUrlParamOnce } from "@/hooks/useUrlParamOnce";
import { useServerList } from "@/hooks/useServerList";
import {
  reqToAddLeadActivity,
  reqToBulkDeleteLeads,
  reqToBulkUpdateLeads,
  reqToChangeLeadStage,
  reqToCreateLead,
  reqToCreateLeadNote,
  reqToDeleteLead,
  reqToDeleteLeadNote,
  reqToGetLead,
  reqToGetLeadActivities,
  reqToGetLeadBoard,
  reqToGetLeadBoardColumn,
  reqToGetLeadChannels,
  reqToGetLeadCustomFields,
  reqToGetLeadCampaignOptions,
  reqToGetLeadFilterFields,
  reqToGetLeadNotes,
  reqToGetLeadSources,
  reqToGetLeadStatuses,
  reqToGetLeads,
  reqToGetLeadsCalendar,
  reqToGetLeadsGrid,
  reqToGetPipelines,
  reqToRescheduleLead,
  reqToQuickEditLead,
  reqToUpdateLead,
  reqToUpdateLeadNote,
} from "@/lib/store/slices/leadsSlice";
import { reqToGetMemberOptions } from "@/lib/store/slices/orgUsersSlice";
import { isFeatureOn, reqToGetFeatures } from "@/lib/store/slices/featuresSlice";
import { reqToConvertLead } from "@/lib/store/slices/contactsSlice";
import { reqToConvertLeadToClient } from "@/lib/store/slices/billingClientsSlice";
import { CLIENT_ERROR, clientErrorCodeOf, clientErrorMessage, clientErrorTargetOf } from "@/lib/clients/types";
import { mapDuplicateResultFromApi, mapLeadFromApi, mapLeadPayloadToApi } from "@/lib/leads/mappers";
import {
  CALL_STATUS_LABEL,
  LIFECYCLE_LABEL,
  OUTCOME_LABEL,
  hasNoName,
  leadDisplayName,
  resolveOwnerName,
  stageOutcome,
  type DuplicateLeadResult,
  type Lead,
  type LeadActivityType,
  type LeadCalendarBasis,
  type LeadCalendarSpan,
  type LeadCallStatus,
  type LeadLifecycle,
  type LeadInlinePatch,
  type LeadStage,
} from "@/lib/leads/types";
import { readLastPipeline, writeLastPipeline } from "@/lib/leads/last-pipeline";
import {
  countConditions,
  describeTree,
  treeFromQuery,
  treeToQuery,
  type FilterGroup,
} from "@/lib/leads/advanced-filter";
import { AdvancedFilterDialog, filterFieldLabel } from "@/components/leads/advanced-filter-dialog";
import { InlinePicker } from "@/components/leads/inline-picker";
import { isCountChanged, selectionCount } from "@/lib/lists/types";
import { helpFor } from "@/lib/lists/help-text";
import { exportSelectionParams } from "@/lib/exports";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { LeadFormDialog, customFieldsForApi, type LeadFormValues } from "@/components/leads/lead-form-dialog";
import { LeadSettingsDialog } from "@/components/leads/lead-settings-dialog";
import { DuplicateLeadDialog } from "@/components/leads/duplicate-lead-dialog";
import { DeletedLeadsView } from "@/components/leads/deleted-leads-view";
import { KanbanBoard } from "@/components/leads/kanban-board";
import { LeadsGrid } from "@/components/leads/leads-grid";
import { LeadsCalendar } from "@/components/leads/leads-calendar";
import { fromApiDay, momentOnDay, rangeFor, shift, toApiDay } from "@/lib/leads/calendar";
import { PipelineSelector } from "@/components/leads/pipeline-selector";
import { PipelineSettingsDialog } from "@/components/leads/pipeline-settings-dialog";
import { StageReasonDialog, type StageReasonRequest } from "@/components/leads/stage-reason-dialog";
import { BulkTagsDialog } from "@/components/leads/bulk-tags-dialog";
import { LeadImportDialog } from "@/components/leads/lead-import-dialog";
import { LeadDetailSheet } from "@/components/leads/lead-detail-sheet";
import { LeadAnalytics } from "@/components/leads/lead-analytics";
import { NoAccess } from "@/components/auth/no-access";
import { apiErrorCode, apiErrorMessage } from "@/lib/auth/errors";
import { ExportButton } from "@/components/shared/export-button";
import { ServerList, type ServerListColumn } from "@/components/shared/server-list";
import { SavedViewsBar } from "@/components/shared/saved-views-bar";
import { Truncated } from "@/components/shared/field-help";
import { LeadOriginBadge } from "@/components/leads/lead-origin";
import { apiRoutes, billingClientRoute, buildOrgRoute, invoiceRoute } from "@/lib/constants";
import { HeldLeadsNotice } from "@/components/usage/held-leads-notice";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useUsage } from "@/hooks/useUsage";
import { formatCount, leadsFull, limitRefusalFrom } from "@/lib/usage/mappers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type ViewMode = "list" | "kanban" | "grid" | "calendar" | "analytics" | "deleted";

// The views that read the lead list itself, as against the Deleted and
// Analytics tabs, which each read something else. They share one filter state,
// one saved-views bar and one match count.
const LIST_VIEWS: ViewMode[] = ["list", "kanban", "grid", "calendar"];
const isListView = (view: ViewMode) => LIST_VIEWS.includes(view);

const LIST_KEY = "leads";

const PRIORITY_VARIANT: Record<Lead["priority"], "default" | "secondary" | "outline" | "destructive"> = {
  low: "outline",
  medium: "secondary",
  high: "default",
  urgent: "destructive",
};

// The API filters, sorts and pages, and only ever returns leads inside the
// member's record scope. The list asks for one page of the size the member
// chose.
const SEARCH_DEBOUNCE_MS = 350;

const ALL = "all";

// "Self / My team / All": the widest choice the member's scope allows comes first.
type OwnershipFilter = "self" | "team" | "all";
const OWNERSHIP_LABELS: Record<OwnershipFilter, string> = { self: "My leads", team: "My team's leads", all: "All leads" };
const ownershipChoices = (scope: "own" | "team" | "all" | undefined, hasTeam: boolean): OwnershipFilter[] => {
  if (scope === "all") return hasTeam ? ["all", "team", "self"] : ["all", "self"];
  if (scope === "team" && hasTeam) return ["team", "self"];
  return ["self"];
};

const dateCell = (value?: string) => (value ? new Date(value).toLocaleDateString("en-IN") : "—");
const momentCell = (value?: string) =>
  value
    ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

// Active / Closed / Dead, which the API reads from the stage rather than
// storing. Shown as a badge and offered as LD-F2's quick filter.
const LIFECYCLE_VARIANT: Record<LeadLifecycle, "outline" | "default" | "destructive"> = {
  active: "outline",
  closed: "default",
  dead: "destructive",
};

// The coloured call indicator (LD-A6). The colour comes from the lead's last
// call outcome, which is set by logging a call.
const CALL_COLOR: Record<LeadCallStatus, string> = {
  answered: "text-chart-2",
  follow_up: "text-chart-4",
  not_answered: "text-destructive",
  none: "text-muted-foreground",
};

export default function LeadsPage() {
  const { user, can } = useAuth();
  if (!user) return null;
  if (!can("leads.view")) return <NoAccess title="Leads" area="Leads" module="leads" />;
  return <LeadsWorkspace />;
}

// Each control is gated by the key its API route checks (leads.routes.js).
function LeadsWorkspace() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const view = (searchParams.get("view") as ViewMode) || "list";

  const { can, canAll } = useAuth();
  const canCreate = can("leads.create");
  const canUpdate = can("leads.update");
  const canDelete = can("leads.delete");
  const canBulk = can("leads.bulk");
  const canExport = can("leads.export");
  const canConvert = canAll(["leads.update", "contacts.create"]);
  // LD-A7. Reading the lead is enough on the lead side; creating the client is
  // what needs a permission. /auth/me drops clients.manage while billing is off
  // for the organization, so this one check covers the plan and the role.
  const canConvertToClient = canAll(["leads.view", "clients.manage"]);
  const canLookupMembers = can("members.lookup");
  const canManagePipeline = can("leads.pipeline.manage");
  // At the plan's lead limit the API refuses every new lead, so say so up front.
  const { summary: usage, refresh: refreshUsage } = useUsage();
  const atLeadLimit = leadsFull(usage);

  const { leads, isLoading, hasAnyWithoutFilters, emptyState } = useAppSelector((state) => state.leads);
  const pagination = useAppSelector((state) => state.leads.pagination);
  // How many leads the current filters match. The list and the board each send
  // it, so both views show the same number whichever one is open.
  const totalMatching = useAppSelector((state) => state.leads.totalMatching);
  const board = useAppSelector((state) => state.leads.board);
  const boardLoading = useAppSelector((state) => state.leads.boardLoading);
  // The Grid keeps the pages it has loaded, because it grows downward rather
  // than replacing what is on screen.
  const gridLeads = useAppSelector((state) => state.leads.gridLeads);
  const gridPage = useAppSelector((state) => state.leads.gridPage);
  const gridLoading = useAppSelector((state) => state.leads.gridLoading);
  const gridLoadingMore = useAppSelector((state) => state.leads.gridLoadingMore);
  const calendar = useAppSelector((state) => state.leads.calendar);
  const calendarLoading = useAppSelector((state) => state.leads.calendarLoading);
  const filterFields = useAppSelector((state) => state.leads.filterFields);
  const filterCampaigns = useAppSelector((state) => state.leads.filterCampaigns);
  const statuses = useAppSelector((state) => state.leads.statuses);
  const statusesLoading = useAppSelector((state) => state.leads.statusesLoading);
  // The organization's own lists, read once here and handed to the form, the
  // filters and the detail sheet, so all three agree on what exists.
  const sources = useAppSelector((state) => state.leads.sources);
  const channels = useAppSelector((state) => state.leads.channels);
  const customFields = useAppSelector((state) => state.leads.customFields);
  const pipelines = useAppSelector((state) => state.leads.pipelines);
  const pipelinesError = useAppSelector((state) => state.leads.pipelinesError);
  const activities = useAppSelector((state) => state.leads.activeLeadActivities);
  const notes = useAppSelector((state) => state.leads.activeLeadNotes);
  // Active teammates (names only), readable by every role.
  const owners = useAppSelector((state) => state.orgUsers.memberOptions);
  const storageOn = useAppSelector((state) => isFeatureOn(state.features, "storage_enabled"));
  const featuresLoaded = useAppSelector((state) => state.features.isLoaded);

  const { user } = useAuth();

  // Which board this screen is showing. Every org has at least one pipeline, so
  // this settles once the list arrives: the member's last one if it still
  // exists, otherwise the organization's default.
  const [activePipelineId, setActivePipelineId] = useState<string | null>(null);
  const [pipelineSettingsOpen, setPipelineSettingsOpen] = useState(false);
  // A move waiting on a reason, because the stage asks for one, and whatever
  // was due to run once that move went through (the lead form's other fields).
  const [reasonRequest, setReasonRequest] = useState<StageReasonRequest | null>(null);
  const pendingAfterMove = useRef<(() => void) | null>(null);

  const ownership = ownershipChoices(user?.scopes?.leads, !!user?.teamId);
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>(ownership[0]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState(ALL);
  const [ownerFilter, setOwnerFilter] = useState(ALL);
  const [priorityFilter, setPriorityFilter] = useState(ALL);
  const [temperatureFilter, setTemperatureFilter] = useState(ALL);
  const [lifecycleFilter, setLifecycleFilter] = useState(ALL);
  const [channelFilter, setChannelFilter] = useState(ALL);
  const [sourceFilter, setSourceFilter] = useState(ALL);
  // LD-F3's condition tree. It travels as the `filter` query value, so it is
  // part of the same filter set as everything above — which is what makes it
  // reach the board, the export, a bulk action and a saved view unchanged.
  const [advancedFilter, setAdvancedFilter] = useState<FilterGroup | null>(null);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  // The lead whose stage or owner is being saved from a table row, so the cell
  // can show it is busy without the whole list going into a loading state.
  const [savingInlineId, setSavingInlineId] = useState<string | null>(null);
// Which single field of the open lead is being saved, so only that control
  // shows a spinner.
  const [inlineSavingField, setInlineSavingField] = useState<string | null>(null);
  // Which board column is loading its next page of cards.
  const [loadingColumnId, setLoadingColumnId] = useState<string | null>(null);
  // The column a quick-add was started from, so the new lead lands there.
  const [quickAddStageId, setQuickAddStageId] = useState<string | undefined>(undefined);

  // LD-V4's calendar. How wide a window is on screen, which date puts a lead on
  // a day, and the date the window is built around. None of these is a filter:
  // they decide which window is read, not which leads match, which is why they
  // are not in `filters` and are not saved with a view.
  const [calendarSpan, setCalendarSpan] = useState<LeadCalendarSpan>("month");
  const [calendarBy, setCalendarBy] = useState<LeadCalendarBasis>("next_followup_at");
  const [calendarAnchor, setCalendarAnchor] = useState<Date>(() => new Date());
  // The lead whose follow-up is being saved from a drag, so a second drop on
  // the same card cannot start a second request.
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);

  const [detailLeadId, setDetailLeadId] = useState<string | null>(null);
  // The lead whose client is being created, so the button can show it is busy
  // and cannot be pressed twice.
  const [convertingClientLeadId, setConvertingClientLeadId] = useState<string | null>(null);
  const [detailFullLead, setDetailFullLead] = useState<Lead | null>(null);
  const [editLead, setEditLead] = useState<Lead | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [leadSettingsOpen, setLeadSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // A create the API refused as a duplicate, with the matches it sent back and
  // the body to send again if the member says to add it anyway (LD-A1).
  const [duplicate, setDuplicate] = useState<DuplicateLeadResult | null>(null);
  const pendingDuplicateBody = useRef<Record<string, unknown> | null>(null);

  const setView = useCallback(
    (next: ViewMode) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("view", next);
      router.replace(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams],
  );

  // The same filters go to the list, the board, the export and any bulk action
  // over "everything matching". `pipeline_id` rides along so all four read the
  // same board; without it the API would answer for the default one.
  const filters = useMemo(
    () => ({
      search: search.trim() || undefined,
      pipeline_id: activePipelineId ?? undefined,
      status_id: stageFilter !== ALL ? stageFilter : undefined,
      assigned_to: ownerFilter !== ALL ? ownerFilter : undefined,
      priority: priorityFilter !== ALL ? priorityFilter : undefined,
      temperature: temperatureFilter !== ALL ? temperatureFilter : undefined,
      lifecycle: lifecycleFilter !== ALL ? lifecycleFilter : undefined,
      channel_id: channelFilter !== ALL ? channelFilter : undefined,
      source_id: sourceFilter !== ALL ? sourceFilter : undefined,
      owner: ownershipFilter,
      filter: treeToQuery(advancedFilter),
    }),
    [
      advancedFilter,
      search,
      activePipelineId,
      stageFilter,
      ownerFilter,
      priorityFilter,
      temperatureFilter,
      lifecycleFilter,
      channelFilter,
      sourceFilter,
      ownershipFilter,
    ],
  );

  // The ownership picker counts as a filter only when the member has narrowed it
  // past the widest choice their role allows. Picking a board is not filtering,
  // so `pipeline_id` is left out: an empty board should offer "add a lead",
  // not "clear filters". The API's own rule matches.
  const hasFilters =
    search.trim() !== "" ||
    stageFilter !== ALL ||
    ownerFilter !== ALL ||
    priorityFilter !== ALL ||
    temperatureFilter !== ALL ||
    lifecycleFilter !== ALL ||
    channelFilter !== ALL ||
    sourceFilter !== ALL ||
    !!treeToQuery(advancedFilter) ||
    ownershipFilter !== ownership[0];

  // A saved view carries the filter values the API itself speaks, so applying
  // one is a matter of putting them back into these controls.
  const applyFilters = useCallback(
    (next: Record<string, string>) => {
      setSearchInput(next.search ?? "");
      setSearch(next.search ?? "");
      // A view saved on another board switches the board too, or its stage
      // filter would name a stage this one does not have.
      if (next.pipeline_id) setActivePipelineId(next.pipeline_id);
      setStageFilter(next.status_id ?? ALL);
      setOwnerFilter(next.assigned_to ?? ALL);
      setPriorityFilter(next.priority ?? ALL);
      setTemperatureFilter(next.temperature ?? ALL);
      setLifecycleFilter(next.lifecycle ?? ALL);
      setChannelFilter(next.channel_id ?? ALL);
      setSourceFilter(next.source_id ?? ALL);
      // A saved view keeps the condition tree as the same JSON the query carries,
      // so it comes back by being read straight out of it.
      setAdvancedFilter(treeFromQuery(next.filter));
      setOwnershipFilter((next.owner as OwnershipFilter) ?? ownership[0]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ownership[0]],
  );

  const list = useServerList({
    listKey: LIST_KEY,
    filters,
    hasFilters,
    onApplyFilters: applyFilters,
    // A saved view can carry its layout. "table" is the API's name for the List
    // tab; anything it does not know about opens the list rather than a blank tab.
    onApplyViewMode: (mode) =>
      setView(
        mode === "kanban" ? "kanban" : mode === "grid" ? "grid" : mode === "calendar" ? "calendar" : "list",
      ),
  });

  const clearFilters = () => {
    applyFilters({});
    list.resetPaging();
  };

  // The board asks the API to group the same list by stage, so it needs no page
  // of its own: each column pages independently.
  const query = useMemo(() => list.query, [list.query]);

  // The board's query is the table's, minus the page: the filters, the search,
  // the sort and the page size are shared, so switching view cannot change which
  // leads match.
  const boardQuery = useMemo(
    () => ({ ...list.filters, per_page: list.perPage, ...(list.sort.sortBy ? { sort_by: list.sort.sortBy, sort_dir: list.sort.sortDir } : {}) }),
    [list.filters, list.perPage, list.sort],
  );

  // The Grid's query is the board's: the table's filters, search, sort and page
  // size, with the page left off because the grid asks for pages one after
  // another and appends them. Nothing about which leads match is grid-only.
  const gridQuery = boardQuery;

  // The calendar's query: the same filters, search and sort as every other
  // view, plus the window. The window is worked out from the span and the date
  // being looked at — the API takes a from/to range and knows nothing about
  // day, week or month — so there is no calendar-shaped filter anywhere.
  const calendarQuery = useMemo(() => {
    const { from, to } = rangeFor(calendarSpan, calendarAnchor);
    return {
      ...list.filters,
      ...(list.sort.sortBy ? { sort_by: list.sort.sortBy, sort_dir: list.sort.sortDir } : {}),
      by: calendarBy,
      from: toApiDay(from),
      to: toApiDay(to),
    };
  }, [list.filters, list.sort, calendarSpan, calendarBy, calendarAnchor]);

  // Held until the board is known, or the first page would be the default
  // pipeline's and then be replaced a moment later by the remembered one's. If
  // the pipelines themselves can't be read, the list still loads: the API falls
  // back to the default board, which beats an empty screen.
  // The Deleted tab reads its own list, with its own paging, so the live list
  // is left alone while it is open rather than refetched for nothing.
  const refreshLeads = useCallback(() => {
    if (view === "deleted") return;
    // Analytics reads its own figures from the API and no longer counts rows in the
    // browser, so it needs no page of leads fetched behind it.
    if (view === "analytics") return;
    if (!activePipelineId && !pipelinesError) return;
    if (view === "kanban") {
      dispatch(reqToGetLeadBoard({ data: boardQuery }));
      return;
    }
    // The Grid always starts again at the first page here. This effect runs
    // when the filters, the search or the sort changed, and appending a new
    // filter set's first page onto the old set's cards would show leads that no
    // longer match.
    if (view === "grid") {
      dispatch(reqToGetLeadsGrid({ data: { ...gridQuery, page: 1 }, append: false }));
      return;
    }
    if (view === "calendar") {
      dispatch(reqToGetLeadsCalendar({ data: calendarQuery }));
      return;
    }
    dispatch(reqToGetLeads({ data: query }));
  }, [dispatch, query, boardQuery, gridQuery, calendarQuery, activePipelineId, pipelinesError, view]);

  useEffect(() => {
    refreshLeads();
  }, [refreshLeads]);

  // The builder's field list, including this organization's own fields. Read
  // once: it changes only when someone edits the lead settings, which already
  // refreshes the lists on this screen.
  useEffect(() => {
    dispatch(reqToGetLeadFilterFields({ data: null }));
  }, [dispatch]);

  // The Campaign filter's options, read when the dialog is first opened rather
  // than with the screen: most members never filter by campaign, and this is the
  // only field whose choices are not already on this page. Only asked for by
  // somebody who may read the Ad Manager at all — without that the request would
  // come back refused and the picker would be empty either way.
  const canSeeAds = can("ads.view");
  useEffect(() => {
    if (!filterDialogOpen || !canSeeAds || filterCampaigns.length) return;
    dispatch(reqToGetLeadCampaignOptions({ data: null }));
  }, [dispatch, filterDialogOpen, canSeeAds, filterCampaigns.length]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      list.resetPaging();
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // Any filter change starts again at page 1, and drops a selection that may
  // no longer be on screen.
  const changeFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    list.resetPaging();
  };

  // Switching board starts the list again and drops a stage filter that names a
  // stage the new board does not have.
  const changePipeline = (pipelineId: string) => {
    if (pipelineId === activePipelineId) return;
    setActivePipelineId(pipelineId);
    setStageFilter(ALL);
    list.clearSelection();
    list.resetPaging();
  };

  // Only the switched-on entries and fields: this is what the form offers and
  // what the filters list. The settings dialog asks for the rest itself.
  const refreshLeadLists = useCallback(() => {
    dispatch(reqToGetLeadSources({ data: null }));
    dispatch(reqToGetLeadChannels({ data: null }));
    dispatch(reqToGetLeadCustomFields({ data: null }));
  }, [dispatch]);

  useEffect(() => {
    dispatch(reqToGetPipelines({ data: null }));
    if (canLookupMembers) dispatch(reqToGetMemberOptions({ data: null }));
    if (!featuresLoaded) dispatch(reqToGetFeatures({}));
    refreshLeadLists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  // Settle the board once the pipelines are known, and again if the one being
  // shown disappears. A remembered id is only trusted while it still exists.
  useEffect(() => {
    if (!pipelines.length) return;
    if (activePipelineId && pipelines.some((pipeline) => pipeline.id === activePipelineId)) return;
    const remembered = readLastPipeline(user?.id);
    const fallback = pipelines.find((pipeline) => pipeline.isDefault) ?? pipelines[0];
    const next = remembered && pipelines.some((pipeline) => pipeline.id === remembered) ? remembered : fallback.id;
    setActivePipelineId(next);
  }, [pipelines, activePipelineId, user?.id]);

  // The stage list is always the shown board's, never a mix, so it reloads with
  // the board. Changing board also drops a stage filter naming the old one.
  useEffect(() => {
    if (!activePipelineId) return;
    dispatch(reqToGetLeadStatuses({ data: { pipeline_id: activePipelineId } }));
    writeLastPipeline(user?.id, activePipelineId);
  }, [activePipelineId, dispatch, user?.id]);

  useEffect(() => {
    if (!detailLeadId) {
      setDetailFullLead(null);
      return;
    }
    dispatch(reqToGetLeadActivities({ data: { id: detailLeadId, limit: 100 } }));
    dispatch(reqToGetLeadNotes({ data: { id: detailLeadId } }));
    // Read on its own as well, because only that answer carries the values of
    // the organization's own fields.
    dispatch(
      reqToGetLead({
        data: { id: detailLeadId },
        onSuccess: (response: any) => setDetailFullLead(mapLeadFromApi(response?.data)),
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailLeadId, dispatch]);

  // A notification, or a global search result, lands here with ?lead=<id>. The
  // sheet does not need the lead to be on the loaded page: opening it reads that
  // one lead on its own, which is the only answer carrying the organization's own
  // field values anyway. The parameter is cleared either way, so a reload does not
  // reopen the sheet. A lead the member may not see answers 404 on that read and
  // leaves them on the list.
  const deepLinkLeadId = searchParams.get("lead");
  useEffect(() => {
    if (!deepLinkLeadId) return;
    setDetailLeadId(deepLinkLeadId);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("lead");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [deepLinkLeadId, pathname, router, searchParams]);

  const orderedStages = useMemo(
    () => [...statuses].sort((a: LeadStage, b: LeadStage) => a.sortOrder - b.sortOrder),
    [statuses],
  );
  const bulkStages = orderedStages.filter((stage) => !stage.requiresReason);

  // LD-V5: one count for every view that reads the list. The table's answer,
  // the board's answer and the grid's answer each carry it, so whichever is on
  // screen reports the same number.
  const total = view === "kanban"
    ? (board ? board.totalMatching : totalMatching)
    : view === "grid" || view === "calendar"
      ? totalMatching
      : (pagination?.total ?? leads.length);
  const chosen = selectionCount(list.selection);
  const allMatching = list.selection.mode === "all_matching";

  // Pickers offer only people the member may assign to (own scope: themself;
  // team scope: their team). Editing keeps the lead's current owner listed so
  // the form shows it; the API checks only a change.
  const assignableOwners = owners.filter((owner) => owner.assignable?.leads !== false);
  const formOwners =
    editLead?.assignedTo && !assignableOwners.some((owner) => owner.id === editLead.assignedTo)
      ? [...assignableOwners, ...owners.filter((owner) => owner.id === editLead.assignedTo)]
      : assignableOwners;
  const failed = (fallback: string) => (error: unknown) => notify(apiErrorMessage(error, fallback), { type: "error" });

  // The server re-counts "everything matching" under a lock before it acts. If
  // the number moved, nothing was changed: reload so the member sees the real
  // count, and let them decide whether to run it again.
  const bulkFailed = (fallback: string) => (error: unknown) => {
    if (isCountChanged(error)) {
      refreshLeads();
      list.clearSelection();
      notify(
        `${apiErrorMessage(error, "The list changed while you were working.")} Nothing was changed — check the new count and try again.`,
        { type: "error" },
      );
      return;
    }
    failed(fallback)(error);
  };

  const openCreate = () => {
    setFormMode("create");
    setEditLead(null);
    setFormOpen(true);
  };

  // Every other way of opening the create form means "the first stage", so a
  // stage carried over from a board column's quick-add is cleared first.
  const openCreateFresh = () => {
    setQuickAddStageId(undefined);
    openCreate();
  };

  // Opens this form when the top bar's Create menu links here with ?new=1.
  useCreateFromUrl(openCreateFresh);

  // Fills the search box when the global search's "See all results" links here
  // with ?search=<term>, so the list arrives already narrowed to what was typed.
  const applySearchTerm = useCallback((term: string) => {
    setSearchInput(term);
    setSearch(term);
  }, []);
  useUrlParamOnce("search", applySearchTerm);

  // Applies an advanced filter when another screen links here with
  // ?filter=<json>, so a link can land on a genuinely filtered list rather than
  // on a search box. The Ad Manager's lead attribution uses it to open the leads
  // of one campaign, which is matched on the campaign's id — a name would match
  // two campaigns that happen to share one. Anything unreadable is ignored by
  // `treeFromQuery`, so a stale or hand-edited link shows the plain list instead
  // of breaking the screen.
  const applyUrlFilter = useCallback((raw: string) => {
    const tree = treeFromQuery(raw);
    if (!tree) return;
    setAdvancedFilter(tree);
    list.resetPaging();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useUrlParamOnce("filter", applyUrlFilter);

  // A list row does not carry the organization's own field values — only a
  // single-lead read does. So the form and the sheet both work from the lead
  // read on its own; opening the form with a row would show those fields empty
  // and then save them as empty.
  const loadFullLead = (leadId: string, then: (lead: Lead) => void, otherwise?: () => void) => {
    dispatch(
      reqToGetLead({
        data: { id: leadId },
        onSuccess: (response: any) => then(mapLeadFromApi(response?.data)),
        onFailure: (error: unknown) => {
          if (otherwise) otherwise();
          else failed("Couldn't open this lead. Please try again.")(error);
        },
      }),
    );
  };

  const openEdit = (lead: Lead) => {
    setFormMode("edit");
    loadFullLead(
      lead.id,
      (full) => {
        setEditLead(full);
        setFormOpen(true);
      },
      () => {
        // The lead could not be re-read: edit what the list has, and leave the
        // organization's own fields out of the save rather than blanking them.
        setEditLead(lead);
        setFormOpen(true);
      },
    );
  };

  // One place every create goes through, so the second attempt — the one that
  // says "add it anyway" — follows exactly the same path as the first.
  const createLead = (apiBody: Record<string, unknown>) => {
    dispatch(
      reqToCreateLead({
        data: apiBody,
        onSuccess: () => {
          notify("Lead created.", { type: "success" });
          setDuplicate(null);
          pendingDuplicateBody.current = null;
          // Only closed once the API has taken it, so a refusal leaves
          // everything the member typed on screen.
          setFormOpen(false);
          refreshLeads();
          refreshUsage();
        },
        onFailure: (error: unknown) => {
          // LD-A1: the lead matches one that already exists. The matches ride
          // along in the refusal, so nothing has to be asked for again.
          if (apiErrorCode(error) === "DUPLICATE_LEAD") {
            const body = (error as any)?.response?.data?.data;
            setDuplicate(mapDuplicateResultFromApi(body));
            pendingDuplicateBody.current = apiBody;
            return;
          }
          // The API's message names the limit and ends with what the caller can do.
          const refusal = limitRefusalFrom(error);
          if (refusal) {
            notify(refusal.message, { type: "error" });
            refreshUsage();
            return;
          }
          notify(apiErrorMessage(error, "Couldn't create lead. Please try again."), { type: "error" });
        },
      }),
    );
  };

  const handleFormSubmit = (values: LeadFormValues) => {
    // A new lead joins the board the member is looking at. The stage picker only
    // offers that board's stages, so the two always agree.
    // On an edit where the lead could not be re-read, its stored custom values
    // are unknown, so they are left out: sending what the form holds would
    // blank every one of them.
    const customValuesKnown = formMode === "create" || !!editLead?.customFields;

    const apiBody = mapLeadPayloadToApi({
      ...values,
      pipelineId: activePipelineId ?? undefined,
      customFields: customValuesKnown ? customFieldsForApi(customFields, values.customFields) : undefined,
    });

    if (formMode === "create") {
      createLead(apiBody);
      return;
    }

    if (!editLead) return;

    // The stage goes through the dedicated endpoint below, and the board is not
    // something this form changes, so neither rides along with the other fields:
    // a `pipeline_id` sent without a stage from that board is refused.
    const { status_id: _stageId, pipeline_id: _boardId, ...otherFields } = apiBody;
    const stageChanged = editLead.statusId !== values.statusId;

    const updateRemainingFields = () => {
      dispatch(
        reqToUpdateLead({
          data: { id: editLead.id, ...otherFields },
          onSuccess: () => {
            notify("Lead updated.", { type: "success" });
            setFormOpen(false);
            refreshLeads();
          },
          onFailure: failed("Couldn't update lead. Please try again."),
        }),
      );
    };

    if (stageChanged) {
      // The dedicated stage endpoint is what writes the "Stage changed"
      // activity log entry server-side — a plain field PATCH doesn't log it,
      // and a stage that requires a reason refuses a plain PATCH outright.
      moveLeadToStage(editLead.id, values.statusId, updateRemainingFields);
    } else {
      updateRemainingFields();
    }
  };

  const handleDelete = (id: string) => {
    dispatch(
      reqToDeleteLead({
        data: { id },
        onSuccess: () => {
          // LD-A3: a delete is undoable for 30 days, so the confirmation says
          // so and the toast points at where to undo it.
          notify("Lead deleted. You can restore it from the Deleted tab for the next 30 days.", { type: "success" });
          list.clearSelection();
          refreshLeads();
          refreshUsage();
        },
        onFailure: failed("Couldn't delete lead. Please try again."),
      }),
    );
  };

  // Every bulk action sends either the ticked ids or "everything matching these
  // filters" with the count the member was shown.
  const runBulk = (
    thunk: typeof reqToBulkUpdateLeads | typeof reqToBulkDeleteLeads,
    extra: Record<string, unknown> | undefined,
    done: string,
    fallback: string,
  ) => {
    const payload = list.bulkPayload(extra);
    if (!payload) return;
    dispatch(
      thunk({
        data: payload,
        onSuccess: () => {
          notify(done, { type: "success" });
          list.clearSelection();
          refreshLeads();
        },
        onFailure: bulkFailed(fallback),
      }),
    );
  };

  const handleBulkDelete = () =>
    runBulk(
      reqToBulkDeleteLeads,
      undefined,
      `${chosen} lead(s) deleted. You can restore them from the Deleted tab for the next 30 days.`,
      "Couldn't delete leads. Please try again.",
    );

  const handleBulkStageChange = (stageId: string) =>
    runBulk(reqToBulkUpdateLeads, { data: { status_id: stageId } }, `Moved ${chosen} lead(s).`, "Couldn't move leads. Please try again.");

  const handleBulkAssign = (ownerId: string) =>
    runBulk(reqToBulkUpdateLeads, { data: { assigned_to: ownerId } }, `Reassigned ${chosen} lead(s).`, "Couldn't reassign leads. Please try again.");

  // The API takes a change, not a list: tags named here are added to each
  // selected lead and the others taken off, and every lead's remaining tags are
  // left alone. Empty sides are left out so nothing says "change nothing".
  const handleBulkTags = ({ add, remove }: { add: string[]; remove: string[] }) =>
    runBulk(
      reqToBulkUpdateLeads,
      {
        data: {
          ...(add.length ? { add_tags: add } : {}),
          ...(remove.length ? { remove_tags: remove } : {}),
        },
      },
      `Tags updated on ${chosen} lead(s).`,
      "Couldn't update tags. Please try again.",
    );

  // A lead that is on screen right now, wherever it is: the table's page or one
  // of the board's columns. Only its name and current stage are read from it,
  // and the board and the table never both hold the rows at once.
  const findLoadedLead = (leadId: string): Lead | undefined =>
    leads.find((candidate) => candidate.id === leadId)
    ?? board?.columns.flatMap((column) => column.leads).find((candidate) => candidate.id === leadId)
    ?? gridLeads.find((candidate) => candidate.id === leadId)
    ?? calendar?.days.flatMap((day) => day.leads).find((candidate) => candidate.id === leadId);

  // Every stage change goes through here, whichever control started it, so the
  // "require a reason" rule is asked about once and in one place. A stage that
  // needs one is prompted for before the request goes out; if the API still
  // refuses (the rule was turned on while this screen was open), the same
  // prompt opens rather than a toast the member can do nothing with.
  const submitStageChange = (
    leadId: string,
    statusId: string,
    reason: string | undefined,
    after?: () => void,
  ) => {
    const lead = findLoadedLead(leadId);
    const stage = statuses.find((candidate) => candidate.id === statusId);
    dispatch(
      reqToChangeLeadStage({
        data: { id: leadId, status_id: statusId, reason },
        onSuccess: () => {
          setReasonRequest(null);
          if (after) after();
          else refreshLeads();
        },
        onFailure: (error: unknown) => {
          if (apiErrorCode(error) === "REASON_REQUIRED") {
            setReasonRequest({
              leadId,
              leadName: leadDisplayName(lead),
              statusId,
              stageName: stage?.name ?? "this stage",
              refused: true,
            });
            return;
          }
          setReasonRequest(null);
          failed("Couldn't move lead. Please try again.")(error);
        },
      }),
    );
  };

  // What `after` is for: the lead form changes the stage first and the rest of
  // the fields second, so the follow-up edit has to wait for the move.
  const moveLeadToStage = (leadId: string, statusId: string, after?: () => void) => {
    const stage = statuses.find((candidate) => candidate.id === statusId);
    if (stage?.requiresReason) {
      const lead = findLoadedLead(leadId);
      setReasonRequest({
        leadId,
        leadName: leadDisplayName(lead),
        statusId,
        stageName: stage.name,
      });
      pendingAfterMove.current = after ?? null;
      return;
    }
    submitStageChange(leadId, statusId, undefined, after);
  };

  const handleMoveLead = (leadId: string, newStatusId: string) => moveLeadToStage(leadId, newStatusId);

  // Reading the open lead again on its own. Only that answer carries the values
  // of the organization's own fields, its follow-ups and its billing link, so
  // anything that changes one of those re-reads it rather than patching a copy
  // kept here. Its activity is read again with it, because a stage change, an
  // owner change and a follow-up all add to the timeline.
  const refreshDetailLead = useCallback(() => {
    if (!detailLeadId) return;
    dispatch(
      reqToGetLead({
        data: { id: detailLeadId },
        onSuccess: (response: any) => setDetailFullLead(mapLeadFromApi(response?.data)),
      }),
    );
    dispatch(reqToGetLeadActivities({ data: { id: detailLeadId, limit: 100 } }));
  }, [detailLeadId, dispatch]);

  // LD-V1's inline edit. The row has already changed on screen; what comes back
  // replaces it, so a value the server trimmed or refused is put right rather
  // than left as the screen guessed it. A refusal reloads the page of rows, so
  // the optimistic change is undone from the server's own answer and not from a
  // copy kept here.
  const quickEdit = (lead: Lead, patch: { status_id?: string; assigned_to?: string }, fallback: string) => {
    setSavingInlineId(lead.id);
    dispatch(
      reqToQuickEditLead({
        data: { id: lead.id, ...patch },
        onSuccess: () => {
          setSavingInlineId(null);
          setInlineSavingField(null);
          // A stage change can move the lead out of the filters or into a closed
          // lifecycle, and the board's column counts change with it, so the view
          // is read again.
          if (patch.status_id) refreshLeads();
          // The sheet may be open on this lead, and its own read is what
          // carries the timeline entry the change just wrote.
          refreshDetailLead();
        },
        onFailure: (error: unknown) => {
          setSavingInlineId(null);
          setInlineSavingField(null);
          refreshLeads();
          refreshDetailLead();
          failed(fallback)(error);
        },
      }),
    );
  };

  // A stage that asks for a reason cannot be entered from a row — there is
  // nowhere to type one — so the picker routes it through the stage dialog that
  // can, which is the same path a drag on the board takes.
  const handleInlineStageChange = (lead: Lead, statusId: string) => {
    const stage = statuses.find((candidate) => candidate.id === statusId);
    if (stage?.requiresReason) {
      moveLeadToStage(lead.id, statusId);
      return;
    }
    quickEdit(lead, { status_id: statusId }, "Couldn't change the stage. Please try again.");
  };

  const handleInlineOwnerChange = (lead: Lead, ownerId: string) =>
    quickEdit(lead, { assigned_to: ownerId }, "Couldn't change the owner. Please try again.");

  // The detail sheet's inline edit. The stage and the owner reuse the table's
  // own handlers, so a stage that asks for a reason still routes to the dialog
  // that can take one; these two only add the re-read of the open lead.
  const handleDetailStageChange = (lead: Lead, statusId: string) => {
    setInlineSavingField("status_id");
    handleInlineStageChange(lead, statusId);
  };

  const handleDetailOwnerChange = (lead: Lead, ownerId: string) => {
    setInlineSavingField("assigned_to");
    handleInlineOwnerChange(lead, ownerId);
  };

  // One field of the open lead, saved on its own. The API's update takes any
  // subset of the fields, so there is nothing special to call: what comes back
  // is read again, so a value the server trimmed or refused is put right rather
  // than left as the screen guessed it.
  const handleDetailFieldSave = (lead: Lead, patch: LeadInlinePatch, label: string) => {
    const field = Object.keys(patch)[0] ?? label;
    setInlineSavingField(field);
    dispatch(
      reqToUpdateLead({
        data: { id: lead.id, ...patch },
        onSuccess: () => {
          setInlineSavingField(null);
          refreshDetailLead();
          // The row in the list behind the sheet shows some of these too.
          refreshLeads();
        },
        onFailure: (error: unknown) => {
          setInlineSavingField(null);
          refreshDetailLead();
          failed(`Couldn't change the ${label}. Please try again.`)(error);
        },
      }),
    );
  };

  // One board column asked for its next page of cards. Only that column's query
  // names a stage, so only that column changes.
  const handleLoadMoreColumn = (statusId: string) => {
    const column = board?.columns.find((candidate) => candidate.statusId === statusId);
    if (!column) return;
    setLoadingColumnId(statusId);
    dispatch(
      reqToGetLeadBoardColumn({
        data: { ...boardQuery, status_id: statusId, page: column.page + 1 },
        onSuccess: () => setLoadingColumnId(null),
        onFailure: (error: unknown) => {
          setLoadingColumnId(null);
          failed("Couldn't load more cards. Please try again.")(error);
        },
      }),
    );
  };

  // The Grid's foot: the next page of the same list, appended to the cards
  // already on screen. The page asked for is the last one the store recorded
  // plus one, so a second click while the first is still loading cannot skip a
  // page — and the reducer drops any lead already shown, so it cannot double
  // one either.
  const handleLoadMoreGrid = () => {
    if (gridLoadingMore) return;
    dispatch(
      reqToGetLeadsGrid({
        data: { ...gridQuery, page: gridPage + 1 },
        append: true,
        onFailure: failed("Couldn't load more leads. Please try again."),
      }),
    );
  };

  // ─── The calendar (LD-V4) ──────────────────────────────────────────────────

  // One step back or forward, in whatever the span is. The window is derived
  // from this, so moving it is all it takes to read another period.
  const stepCalendar = (by: number) => setCalendarAnchor((current) => shift(calendarSpan, current, by));

  // A day cell with more leads than it can show hands the whole calendar over
  // to that one day, rather than trying to draw two hundred chips in a cell.
  // It is a narrowing of the window, not of the filters, so nothing the member
  // has filtered or searched for is touched.
  const openCalendarDay = (day: string) => {
    setCalendarAnchor(fromApiDay(day));
    setCalendarSpan("day");
  };

  // Dragging a card onto another day. The card has already moved on screen;
  // what comes back replaces it, so the lead ends up on the day the server
  // really put it on — which is not always the day it was dropped, because the
  // API keeps the time of day and its own time zone decides the date. A refusal
  // reads the window again, so the card goes back from the server's own answer
  // rather than from a copy kept here.
  const handleReschedule = (leadId: string, day: string) => {
    if (reschedulingId) return;
    const lead = findLoadedLead(leadId);
    setReschedulingId(leadId);
    dispatch(
      reqToRescheduleLead({
        // The time of day is kept: somebody who set a follow-up for 10:30 still
        // means 10:30 after the card is moved to another date.
        data: { id: leadId, next_followup_at: momentOnDay(day, lead?.nextFollowupAt) },
        onSuccess: () => {
          setReschedulingId(null);
          // The sheet may be open on this lead, and its own read is what carries
          // the timeline entry the reschedule just wrote.
          refreshDetailLead();
        },
        onFailure: (error: unknown) => {
          setReschedulingId(null);
          failed("Couldn't reschedule that lead. Please try again.")(error);
          // Only the server knows where the lead really is now.
          dispatch(reqToGetLeadsCalendar({ data: calendarQuery }));
        },
      }),
    );
  };

  // Quick-add at the foot of a board column: the same create form, opened with
  // that column's stage already chosen.
  const handleQuickAdd = (statusId: string) => {
    setQuickAddStageId(statusId);
    openCreate();
  };

  const applyAdvancedFilter = (tree: FilterGroup | null) => {
    setAdvancedFilter(tree);
    list.resetPaging();
  };

  // The value pickers in the builder are filled from the lists this screen
  // already holds, because the API describes a reference field by what it points
  // at rather than listing its rows.
  const filterReferences = useMemo(
    () => ({
      status: orderedStages.map((stage) => ({ id: stage.id, name: stage.name })),
      pipeline: pipelines.map((pipeline) => ({ id: pipeline.id, name: pipeline.name })),
      source: sources.map((entry) => ({ id: entry.id, name: entry.name })),
      channel: channels.map((entry) => ({ id: entry.id, name: entry.name })),
      assigned_to: owners.map((owner) => ({ id: owner.id, name: owner.fullName })),
      ad_campaign: filterCampaigns,
    }),
    [orderedStages, pipelines, sources, channels, owners, filterCampaigns],
  );

  const advancedCount = advancedFilter ? countConditions(advancedFilter) : 0;
  const advancedSummary = describeTree(advancedFilter, (field) => filterFieldLabel(filterFields, field));

  const handleAddActivity = (
    leadId: string,
    values: { activityType: LeadActivityType; subject: string; description?: string; callStatus?: LeadCallStatus },
  ) => {
    dispatch(
      reqToAddLeadActivity({
        data: {
          id: leadId,
          activity_type: values.activityType,
          subject: values.subject,
          description: values.description,
          // Only a call carries an outcome, and logging it is the only way the
          // lead's last call status is set.
          ...(values.callStatus && values.callStatus !== "none" ? { call_status: values.callStatus } : {}),
        },
        onSuccess: () => {
          dispatch(reqToGetLeadActivities({ data: { id: leadId, limit: 100 } }));
          // A logged call changes the lead's own last call status, which the
          // list and the board both colour, so the rows have to catch up.
          if (values.callStatus) refreshLeads();
        },
        onFailure: () => notify("Couldn't log activity. Please try again.", { type: "error" }),
      }),
    );
  };

  const handleAddNote = (leadId: string, note: string) => {
    dispatch(
      reqToCreateLeadNote({
        data: { id: leadId, note },
        onSuccess: () => dispatch(reqToGetLeadNotes({ data: { id: leadId } })),
        onFailure: () => notify("Couldn't add note. Please try again.", { type: "error" }),
      }),
    );
  };

  const handleUpdateNote = (noteId: string, note: string) => {
    dispatch(
      reqToUpdateLeadNote({
        data: { noteId, note },
        onSuccess: () => {
          if (detailLeadId) dispatch(reqToGetLeadNotes({ data: { id: detailLeadId } }));
        },
        onFailure: () => notify("Couldn't update note. Please try again.", { type: "error" }),
      }),
    );
  };

  const handleDeleteNote = (noteId: string) => {
    dispatch(
      reqToDeleteLeadNote({
        data: { noteId },
        onSuccess: () => {
          if (detailLeadId) dispatch(reqToGetLeadNotes({ data: { id: detailLeadId } }));
        },
        onFailure: () => notify("Couldn't delete note. Please try again.", { type: "error" }),
      }),
    );
  };

  // Conversion creates a contact and stamps the lead with its id. The lead stays
  // in the pipeline, so the list is refreshed rather than the row removed.
  const handleConvertLead = (lead: Lead) => {
    dispatch(
      reqToConvertLead({
        data: { leadId: lead.id },
        onSuccess: () => {
          notify(`${leadDisplayName(lead)} is now a contact.`, { type: "success" });
          setDetailLeadId(null);
          refreshLeads();
        },
        onFailure: (error: any) =>
          notify(
            error?.response?.data?.message ?? "Couldn't convert this lead. Please try again.",
            { type: "error" },
          ),
      }),
    );
  };

  // LD-A7: the lead becomes a client of the Billing module. The API fills the
  // client in from the lead, so nothing is sent. The lead stays in the pipeline
  // with a note on its timeline, so the list is refreshed rather than the row
  // removed — the same as converting to a contact.
  const handleConvertLeadToClient = (lead: Lead) => {
    setConvertingClientLeadId(lead.id);
    dispatch(
      reqToConvertLeadToClient({
        data: { leadId: lead.id },
        onSuccess: (client: any) => {
          setConvertingClientLeadId(null);
          setDetailLeadId(null);
          refreshLeads();
          notify(`${leadDisplayName(lead)} is now a client. Opening it...`, { type: "success" });
          router.push(buildOrgRoute(orgSlug, billingClientRoute(String(client?.id ?? ""))));
        },
        onFailure: (error: any) => {
          setConvertingClientLeadId(null);
          // Already a client: the only useful thing to do is open the one that
          // exists, so the message is followed by going there.
          if (clientErrorCodeOf(error) === CLIENT_ERROR.leadAlreadyConverted) {
            const existing = clientErrorTargetOf(error);
            notify(clientErrorMessage(error, "This lead is already a client."), { type: "error" });
            if (existing) router.push(buildOrgRoute(orgSlug, billingClientRoute(existing.id)));
            return;
          }
          notify(clientErrorMessage(error, "Couldn't turn this lead into a client."), { type: "error" });
        },
      }),
    );
  };

  // The API serves this copy with the column choices; the local map is the
  // fallback for the first render, before the preferences come back.
  const help = (key: string) => list.fieldHelp[key] ?? helpFor(LIST_KEY, key);

  // Keys match the API's own column catalog, so a stored column choice and a
  // saved view mean the same thing on both sides.
  const columns: ServerListColumn<Lead>[] = [
    {
      key: "full_name",
      header: "Name",
      label: "Name",
      sortBy: "full_name",
      render: (row) => (
        <button type="button" className="text-left hover:underline" onClick={() => setDetailLeadId(row.id)}>
          {/* A lead needs only one of a name, an email or a mobile, so some
              have no name at all; the row says so, greyed, rather than being
              blank or showing an email in its place. */}
          <Truncated
            value={leadDisplayName(row)}
            className={hasNoName(row) ? "text-muted-foreground" : "font-medium"}
          />
          {row.companyName && <Truncated value={row.companyName} className="text-xs text-muted-foreground" />}
        </button>
      ),
    },
    { key: "company_name", header: "Company", render: (row) => <Truncated value={row.companyName} /> },
    { key: "email", header: "Email", render: (row) => <Truncated value={row.email} /> },
    {
      key: "mobile",
      header: "Mobile",
      help: help("last_call_status"),
      // The dialler and the coloured call indicator together (LD-A6): the
      // colour is the outcome of the last logged call. A phone number read in
      // pieces is no use, so it stays on one line whatever the column's width.
      render: (row) =>
        row.mobile ? (
          <a
            href={`tel:${row.mobile}`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap hover:underline"
          >
            <Phone
              className={cn("h-3.5 w-3.5 shrink-0", CALL_COLOR[row.lastCallStatus ?? "none"])}
              aria-label={CALL_STATUS_LABEL[row.lastCallStatus ?? "none"]}
            />
            {row.mobile}
          </a>
        ) : (
          "—"
        ),
    },
    {
      key: "lifecycle",
      header: "Lifecycle",
      help: help("lifecycle"),
      render: (row) =>
        row.lifecycle ? (
          <Badge variant={LIFECYCLE_VARIANT[row.lifecycle]}>{LIFECYCLE_LABEL[row.lifecycle]}</Badge>
        ) : (
          "—"
        ),
    },
    {
      key: "source",
      header: "Source",
      help: help("source"),
      // A lead that came in from an ad platform's own form is marked here rather
      // than in a column of its own: the source is already where somebody looks
      // to find out where a lead came from, and the badge says it came in by
      // itself, with nobody having spoken to them.
      render: (row) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <Truncated value={row.sourceName} />
          <LeadOriginBadge lead={row} />
        </span>
      ),
    },
    { key: "channel", header: "Channel", help: help("channel"), render: (row) => <Truncated value={row.channelName} /> },
    {
      key: "stage",
      header: "Stage",
      help: help("stage"),
      // LD-V1's inline edit: click the badge and pick another stage of this
      // board. A stage that needs a reason is offered but goes through the
      // dialog that can take one.
      render: (row) => {
        const stage = statuses.find((candidate) => candidate.id === row.statusId);
        // A closed lead is marked on the row, so the list reads the same as the
        // board's column badge and the analytics win rate.
        const outcome = stageOutcome(stage);
        return (
          <div className="flex flex-wrap items-center gap-1">
            <InlinePicker
              label="stage"
              value={row.statusId}
              saving={savingInlineId === row.id}
              disabled={!canUpdate || orderedStages.length === 0}
              options={orderedStages.map((candidate) => ({
                value: candidate.id,
                label: candidate.name,
                color: candidate.color,
              }))}
              onSelect={(statusId) => handleInlineStageChange(row, statusId)}
              searchPlaceholder="Search stages…"
              emptyText="No stages on this board"
            >
              {stage ? (
                <Badge variant="outline" style={{ borderColor: stage.color, color: stage.color }}>
                  {stage.name}
                </Badge>
              ) : (
                <span className="text-muted-foreground">No stage</span>
              )}
            </InlinePicker>
            {outcome && (
              <Badge variant={outcome === "won" ? "default" : "destructive"} className="text-[10px]">
                {OUTCOME_LABEL[outcome]}
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      key: "assignee",
      header: "Owner",
      help: help("assignee"),
      // The picker offers only people this member may assign to, which is the
      // same rule the API applies — it refuses an assignee outside their reach.
      render: (row) => (
        <InlinePicker
          label="owner"
          value={row.assignedTo}
          saving={savingInlineId === row.id}
          disabled={!canUpdate || assignableOwners.length === 0}
          options={assignableOwners.map((owner) => ({ value: owner.id, label: owner.fullName }))}
          onSelect={(ownerId) => handleInlineOwnerChange(row, ownerId)}
          searchPlaceholder="Search people…"
          emptyText="Nobody you can assign to"
          placeholder="Unassigned"
          className="max-w-40"
        >
          {row.assignedTo ? (
            <Truncated value={resolveOwnerName(owners, row.assignedTo)} width="max-w-40" />
          ) : (
            <span className="text-muted-foreground">Unassigned</span>
          )}
        </InlinePicker>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      sortBy: "priority",
      help: help("priority"),
      render: (row) => (
        <Badge variant={PRIORITY_VARIANT[row.priority]} className="capitalize">
          {row.priority}
        </Badge>
      ),
    },
    {
      key: "temperature",
      header: "Temperature",
      sortBy: "temperature",
      help: help("temperature"),
      render: (row) => (
        <Badge variant="secondary" className="capitalize">
          {row.temperature}
        </Badge>
      ),
    },
    { key: "lead_score", header: "Score", sortBy: "lead_score", help: help("lead_score"), render: (row) => row.leadScore },
    {
      key: "value",
      header: "Value",
      sortBy: "value",
      help: help("value"),
      render: (row) => (typeof row.value === "number" ? `₹${row.value.toLocaleString("en-IN")}` : "—"),
    },
    {
      key: "expected_budget",
      header: "Expected budget",
      help: help("expected_budget"),
      render: (row) => (typeof row.expectedBudget === "number" ? `₹${row.expectedBudget.toLocaleString("en-IN")}` : "—"),
    },
    {
      key: "probability",
      header: "Probability",
      sortBy: "probability",
      help: help("probability"),
      render: (row) => (typeof row.probability === "number" ? `${row.probability}%` : "—"),
    },
    {
      key: "tags",
      header: "Tags",
      help: help("tags"),
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.tags.slice(0, 3).map((tag) => (
            <Badge key={tag} variant="outline" className="text-xs">
              {tag}
            </Badge>
          ))}
          {row.tags.length > 3 && <Badge variant="outline" className="text-xs">+{row.tags.length - 3}</Badge>}
        </div>
      ),
    },
    { key: "first_name", header: "First name", render: (row) => <Truncated value={row.firstName} /> },
    { key: "last_name", header: "Last name", render: (row) => <Truncated value={row.lastName} /> },
    { key: "alternate_mobile", header: "Alternate mobile", render: (row) => row.alternateMobile ?? "—" },
    { key: "designation", header: "Designation", render: (row) => <Truncated value={row.designation} /> },
    { key: "website", header: "Website", render: (row) => <Truncated value={row.website} /> },
    {
      key: "expected_close_date",
      header: "Expected close",
      sortBy: "expected_close_date",
      help: help("expected_close_date"),
      render: (row) => dateCell(row.expectedCloseDate),
    },
    {
      key: "next_followup_at",
      header: "Next follow-up",
      sortBy: "next_followup_at",
      help: help("next_followup_at"),
      render: (row) => momentCell(row.nextFollowupAt),
    },
    {
      key: "last_call_status",
      header: "Last call",
      help: help("last_call_status"),
      render: (row) => (
        <span className={CALL_COLOR[row.lastCallStatus ?? "none"]}>
          {CALL_STATUS_LABEL[row.lastCallStatus ?? "none"]}
        </span>
      ),
    },
    { key: "city", header: "City", render: (row) => <Truncated value={row.city} /> },
    { key: "state", header: "State", render: (row) => <Truncated value={row.state} /> },
    { key: "country", header: "Country", render: (row) => <Truncated value={row.country} /> },
    { key: "pincode", header: "Pincode", render: (row) => row.pincode ?? "—" },
    { key: "description", header: "Notes", render: (row) => <Truncated value={row.description} /> },
    { key: "created_at", header: "Created", sortBy: "created_at", render: (row) => dateCell(row.createdAt) },
    { key: "updated_at", header: "Updated", sortBy: "updated_at", render: (row) => dateCell(row.updatedAt) },
  ];

  const leading: ServerListColumn<Lead>[] = canBulk
    ? [{ key: "select", header: "", render: () => null }]
    : [];

  const trailing: ServerListColumn<Lead>[] = [
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-2">
          {/* The call row action. There is no dialler behind it yet, so it is a
              `tel:` link the device picks up; the outcome is logged from the
              lead's own timeline. The colour is the last call's outcome. */}
          {row.mobile && (
            <Button variant="outline" size="sm" asChild title={CALL_STATUS_LABEL[row.lastCallStatus ?? "none"]}>
              <a href={`tel:${row.mobile}`} aria-label={`Call ${leadDisplayName(row)}`}>
                <Phone className={cn("h-3.5 w-3.5", CALL_COLOR[row.lastCallStatus ?? "none"])} />
              </a>
            </Button>
          )}
          {canUpdate && (
            <Button variant="outline" size="sm" onClick={() => openEdit(row)}>
              Edit
            </Button>
          )}
          {canDelete && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" size="sm">
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {leadDisplayName(row)}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This takes the lead off your pipeline. You can restore it from the Deleted tab for the next 30
                    days, after which it can no longer be brought back.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => handleDelete(row.id)}>Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      ),
    },
  ];

  // The lead read on its own when it arrives, the list's row until then, so the
  // sheet opens at once and fills in the organization's own fields a moment
  // later rather than waiting on a request.
  const detailLead =
    (detailFullLead && detailFullLead.id === detailLeadId ? detailFullLead : null) ??
    leads.find((candidate) => candidate.id === detailLeadId) ??
    null;

  // Exporting follows the selection: the ticked rows, or everything the filters
  // match when nothing is ticked.
  const exportParams = { ...list.filters, ...exportSelectionParams(list.selection) };
  const exportScope =
    list.selection.mode === "ids"
      ? `The ${list.selection.ids.length} selected lead(s)`
      : `All ${total.toLocaleString("en-IN")} lead(s) matching your filters`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Leads</h1>
          <p className="text-muted-foreground">Track and manage your sales pipeline.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
        {canExport && (
          <ExportButton path={apiRoutes.leadsExport} params={exportParams} fileName="leads" scopeLabel={exportScope} />
        )}
        {/* Importing creates leads, so it follows the same permission as New
            Lead. It is still offered at the plan's limit: an import reports
            which rows did not fit instead of refusing the whole file. */}
        {canCreate && (
          <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" /> Import leads
          </Button>
        )}
        <LeadFormDialog
          mode={formMode}
          initialLead={editLead ?? undefined}
          statuses={statuses}
          owners={formOwners}
          sources={sources}
          channels={channels}
          customFields={customFields}
          pipelineName={pipelines.find((pipeline) => pipeline.id === activePipelineId)?.name}
          // Set only by a board column's quick-add, so the new lead starts in
          // the column the member clicked.
          defaultStageId={quickAddStageId}
          open={formOpen}
          onOpenChange={setFormOpen}
          onSubmit={handleFormSubmit}
          trigger={
            canCreate && !atLeadLimit ? (
              <Button onClick={openCreateFresh}>
                <Plus className="h-4 w-4" /> New Lead
              </Button>
            ) : undefined
          }
        />
        {canCreate && atLeadLimit && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                {/* A disabled button gets no pointer events, so the span carries the tooltip. */}
                <span tabIndex={0} className="inline-flex">
                  <Button disabled aria-describedby="lead-limit-tooltip">
                    <Plus className="h-4 w-4" /> New Lead
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent id="lead-limit-tooltip" className="max-w-xs">
                Your plan&apos;s lead limit is reached. {usage?.upgradeMessage}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
        </div>
      </div>

      {atLeadLimit && usage?.measures.leads && (
        <Alert variant="destructive">
          <AlertTitle>Lead limit reached</AlertTitle>
          <AlertDescription>
            Your organization has {formatCount(usage.measures.leads.used)} of the {formatCount(usage.measures.leads.limit ?? 0)} leads
            its plan allows, so no new leads can be added. Existing leads are kept. {usage.upgradeMessage}
          </AlertDescription>
        </Alert>
      )}

      {activePipelineId && !statusesLoading && statuses.length === 0 && (
        <Alert>
          <AlertTitle>This pipeline has no stages</AlertTitle>
          <AlertDescription>
            A lead needs a stage to sit in, so no leads can be added here yet.{" "}
            {canManagePipeline
              ? "Use the pencil beside the pipeline name to add the first stage."
              : "Ask an admin to add the stages for this pipeline."}
          </AlertDescription>
        </Alert>
      )}

      <HeldLeadsNotice />

      <Tabs value={view} onValueChange={(next) => setView(next as ViewMode)}>
        <TabsList>
          <TabsTrigger value="list">List</TabsTrigger>
          <TabsTrigger value="kanban">Kanban</TabsTrigger>
          <TabsTrigger value="grid">Grid</TabsTrigger>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
          {/* Whoever may delete a lead may see the ones that were deleted and
              bring them back: the API gates both on the same permission. */}
          {canDelete && <TabsTrigger value="deleted">Deleted</TabsTrigger>}
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
        </TabsList>
      </Tabs>

      {isListView(view) ? (
        <SavedViewsBar
          listKey={LIST_KEY}
          activeViewId={list.activeViewId}
          onApply={list.applyView}
          current={{
            filters,
            sort: list.sort,
            columns: list.columns,
            // The API's own name for each layout: the table is "table" there,
            // and the catalog already lists grid and calendar among the leads
            // list's modes, so a saved view carries whichever tab is open with
            // no new preference key. The calendar's span, its `by` and the date
            // it is looking at are deliberately not saved: they say which
            // window is being read, not which leads match, and a view that
            // reopened on a period from months ago would look empty.
            viewMode:
              view === "kanban" ? "kanban" : view === "grid" ? "grid" : view === "calendar" ? "calendar" : "table",
          }}
        />
      ) : null}

      {/* One toolbar. The pipeline comes first because it decides what every
          control after it is working on, and it stays on the Analytics tab
          (which has no filters) because those figures are per pipeline too. */}
      <div className="flex flex-wrap items-center gap-2">
        <PipelineSelector
          pipelines={pipelines}
          value={activePipelineId}
          onChange={changePipeline}
          onEdit={canManagePipeline ? () => setPipelineSettingsOpen(true) : undefined}
        />

        {/* The lists the lead form offers, and the fields this organization has
            added. Same permission as the pipeline, because it is the same kind
            of decision: what shape this organization's leads take. */}
        {canManagePipeline && (
          <Button variant="outline" size="sm" onClick={() => setLeadSettingsOpen(true)}>
            <Settings2 className="h-4 w-4" /> Lead settings
          </Button>
        )}

        {isListView(view) ? (
          <>
          <Separator orientation="vertical" className="mx-1 h-6" />

          {ownership.length > 1 ? (
            <Select value={ownershipFilter} onValueChange={changeFilter((value: string) => setOwnershipFilter(value as OwnershipFilter))}>
              <SelectTrigger className="w-44" aria-label="Whose leads"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ownership.map((choice) => (
                  <SelectItem key={choice} value={choice}>{OWNERSHIP_LABELS[choice]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="text-sm text-muted-foreground" title="Your role shows you only the leads assigned to you, or that you created and nobody owns.">
              Showing your leads
            </span>
          )}

          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search leads..."
            className="max-w-xs"
          />

          <Select value={stageFilter} onValueChange={changeFilter(setStageFilter)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All Stages</SelectItem>
              {orderedStages.map((stage) => (
                <SelectItem key={stage.id} value={stage.id}>{stage.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={ownerFilter} onValueChange={changeFilter(setOwnerFilter)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All Owners</SelectItem>
              {owners.map((owner) => (
                <SelectItem key={owner.id} value={owner.id}>{owner.fullName}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={priorityFilter} onValueChange={changeFilter(setPriorityFilter)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All Priorities</SelectItem>
              <SelectItem value="low">Low</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
            </SelectContent>
          </Select>

          <Select value={temperatureFilter} onValueChange={changeFilter(setTemperatureFilter)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All Temperatures</SelectItem>
              <SelectItem value="hot">Hot</SelectItem>
              <SelectItem value="warm">Warm</SelectItem>
              <SelectItem value="cold">Cold</SelectItem>
            </SelectContent>
          </Select>

          {/* LD-F2's quick filters. Lifecycle follows the stage rather than
              being a field of its own, so this narrows by what the stages on
              this board mean: open, won or lost. */}
          <Select value={lifecycleFilter} onValueChange={changeFilter(setLifecycleFilter)}>
            <SelectTrigger className="w-36" aria-label="Lifecycle"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any lifecycle</SelectItem>
              <SelectItem value="active">{LIFECYCLE_LABEL.active}</SelectItem>
              <SelectItem value="closed">{LIFECYCLE_LABEL.closed}</SelectItem>
              <SelectItem value="dead">{LIFECYCLE_LABEL.dead}</SelectItem>
            </SelectContent>
          </Select>

          {channels.length > 0 && (
            <Select value={channelFilter} onValueChange={changeFilter(setChannelFilter)}>
              <SelectTrigger className="w-36" aria-label="Channel"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All Channels</SelectItem>
                {channels.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {sources.length > 0 && (
            <Select value={sourceFilter} onValueChange={changeFilter(setSourceFilter)}>
              <SelectTrigger className="w-40" aria-label="Source"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All Sources</SelectItem>
                {sources.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* LD-F3. The chip says a condition tree is on without the dialog
              having to be opened for it. */}
          <Button
            variant={advancedCount ? "secondary" : "outline"}
            size="sm"
            onClick={() => setFilterDialogOpen(true)}
          >
            <Filter className="h-4 w-4" />
            {advancedCount ? `Advanced: ${advancedSummary}` : "Advanced filter"}
          </Button>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
          </>
        ) : null}
      </div>

      {/* LD-V5: the same count above every view that reads the list, so switching
          between them never looks like a different set of leads. */}
      {isListView(view) && (
        <p className="text-sm text-muted-foreground">
          {total.toLocaleString("en-IN")} {total === 1 ? "lead" : "leads"} match
          {/* The calendar's count is for the period on screen, not the whole
              board: a calendar is a window by definition, so saying otherwise
              would make it look as though leads had gone missing. */}
          {view === "calendar"
            ? (hasFilters ? " your filters in this period" : " in this period")
            : hasFilters ? " your filters" : " on this board"}
        </p>
      )}

      {chosen > 0 && view === "list" && canBulk && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 p-2">
          <span className="text-sm font-medium">
            {allMatching ? `All ${chosen.toLocaleString("en-IN")} matching leads` : `${chosen} selected`}
          </span>

          {/* A stage that needs a reason is left out: one reason cannot speak for
              a whole batch, so the API refuses a bulk move into it. */}
          <Select onValueChange={handleBulkStageChange}>
            <SelectTrigger className="h-8 w-40"><SelectValue placeholder="Change stage" /></SelectTrigger>
            <SelectContent>
              {bulkStages.map((stage) => (
                <SelectItem key={stage.id} value={stage.id}>{stage.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select onValueChange={handleBulkAssign}>
            <SelectTrigger className="h-8 w-40"><SelectValue placeholder="Assign to" /></SelectTrigger>
            <SelectContent>
              {assignableOwners.map((owner) => (
                <SelectItem key={owner.id} value={owner.id}>{owner.fullName}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Tags are a change, not a value, so they need a dialog of their own
              rather than a dropdown in the bar. */}
          <BulkTagsDialog count={chosen} allMatching={allMatching} onApply={handleBulkTags} />

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="sm" variant="destructive">Delete</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Delete {allMatching ? `all ${chosen.toLocaleString("en-IN")} matching` : chosen} lead(s)?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {allMatching
                    ? "This deletes every lead matching your current filters, including those on other pages. Each one can be restored from the Deleted tab for the next 30 days, one at a time."
                    : "Each one can be restored from the Deleted tab for the next 30 days, one at a time."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleBulkDelete}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}

      {view === "list" && (
        <ServerList<Lead>
          // Tall enough to show a full page of rows at a normal window size, so
          // the rows scroll only once there are more than fit; the page itself
          // scrolls as it always did.
          maxBodyHeight="min(70vh,42rem)"
          rows={leads}
          getRowId={(row) => row.id}
          leading={leading}
          columns={columns}
          trailing={trailing}
          isLoading={isLoading}
          pagination={pagination}
          page={list.page}
          perPage={list.perPage}
          onPageChange={list.setPage}
          onPerPageChange={list.setPerPage}
          sort={list.sort}
          onSortChange={list.setSort}
          columnChoices={list.columns}
          columnHelp={list.fieldHelp}
          onColumnsChange={list.saveColumns}
          onColumnsReset={list.resetColumns}
          selection={canBulk ? list.selection : undefined}
          onSelectionChange={canBulk ? list.setSelection : undefined}
          emptyState={emptyState}
          noun={list.nouns?.one ?? "lead"}
          nounPlural={list.nouns?.many ?? "leads"}
          hasFilters={hasFilters}
          hasAnyWithoutFilters={hasAnyWithoutFilters}
          onClearFilters={clearFilters}
          createAction={canCreate && !atLeadLimit ? { label: "New Lead", onClick: openCreateFresh } : undefined}
        />
      )}

      {/* The board scrolls in both directions inside a fixed height, so a long
          column scrolls its own cards instead of stretching the page. */}
      {view === "kanban" && (
        <div className="h-[min(70vh,42rem)]">
        <KanbanBoard
          columns={board?.columns ?? []}
          owners={owners}
          isLoading={boardLoading}
          onOpen={setDetailLeadId}
          onMoveLead={canUpdate ? handleMoveLead : undefined}
          onLoadMore={handleLoadMoreColumn}
          loadingColumnId={loadingColumnId}
          onQuickAdd={canCreate && !atLeadLimit ? handleQuickAdd : undefined}
        />
        </div>
      )}

      {/* LD-V3: the same list, the same card as the board, laid out as a grid
          for browsing. It reads GET /leads, so there is nothing here the table
          and the board do not already share. */}
      {view === "grid" && (
        <LeadsGrid
          leads={gridLeads}
          owners={owners}
          onOpen={setDetailLeadId}
          total={total}
          onLoadMore={gridLeads.length < total ? handleLoadMoreGrid : undefined}
          isLoading={gridLoading}
          isLoadingMore={gridLoadingMore}
          emptyState={emptyState}
          hasFilters={hasFilters}
          onClearFilters={clearFilters}
          createAction={canCreate && !atLeadLimit ? { label: "New Lead", onClick: openCreateFresh } : undefined}
        />
      )}

      {/* LD-V4: the same list again, grouped by the day each lead falls on.
          Day, week and month are one API window of different widths. Dragging a
          card onto another day reschedules its follow-up, through the same
          optimistic-then-reconciled path the table's inline edit uses. */}
      {view === "calendar" && (
        <LeadsCalendar
          calendar={calendar}
          owners={owners}
          stages={orderedStages}
          span={calendarSpan}
          onSpanChange={setCalendarSpan}
          by={calendarBy}
          onByChange={setCalendarBy}
          anchor={calendarAnchor}
          onStep={stepCalendar}
          onToday={() => setCalendarAnchor(new Date())}
          onOpen={setDetailLeadId}
          onReschedule={canUpdate ? handleReschedule : undefined}
          onOpenDay={openCalendarDay}
          isLoading={calendarLoading}
        />
      )}

      {view === "deleted" && canDelete && (
        <DeletedLeadsView
          pipelineId={activePipelineId}
          onRestored={() => {
            refreshUsage();
            // The live list is not on screen, so it is refreshed the next time
            // the member goes back to it; the usage figures are, because a
            // restored lead counts against the plan again.
            list.clearSelection();
          }}
        />
      )}

      {/* The figures come from the API now, counted over every matching lead and over
          the member's own record scope, so the warning that used to sit here — "based
          on the first 1000 leads" — is gone with the browser-side counting. */}
      {view === "analytics" && (
        <LeadAnalytics pipelineId={activePipelineId} onOpenLead={(leadId) => setDetailLeadId(leadId)} />
      )}

      <LeadDetailSheet
        lead={detailLead}
        activities={activities}
        notes={notes}
        statuses={statuses}
        owners={owners}
        customFields={customFields}
        open={!!detailLeadId}
        onOpenChange={(open) => !open && setDetailLeadId(null)}
        onEdit={
          canUpdate
            ? (lead) => {
                setDetailLeadId(null);
                openEdit(lead);
              }
            : undefined
        }
        onAddActivity={canUpdate ? handleAddActivity : undefined}
        onAddNote={canUpdate ? handleAddNote : undefined}
        onUpdateNote={canUpdate ? handleUpdateNote : undefined}
        onDeleteNote={canUpdate ? handleDeleteNote : undefined}
        onConvert={canConvert ? handleConvertLead : undefined}
        onConvertToClient={canConvertToClient ? handleConvertLeadToClient : undefined}
        convertingToClient={convertingClientLeadId === detailLeadId && convertingClientLeadId !== null}
        attachments={storageOn ? { canUpload: canUpdate, canDelete: canUpdate } : undefined}
        onInlineStageChange={canUpdate ? handleDetailStageChange : undefined}
        onInlineOwnerChange={canUpdate ? handleDetailOwnerChange : undefined}
        onInlineFieldSave={canUpdate ? handleDetailFieldSave : undefined}
        inlineSavingField={inlineSavingField}
        followups={{ canManage: canUpdate, onChanged: refreshDetailLead }}
        clientHref={(clientId) => buildOrgRoute(orgSlug, billingClientRoute(clientId))}
        // Only linked for somebody who may read invoices; without the key the
        // numbers show as plain text rather than linking to a "no access" page.
        invoiceHref={
          can("invoices.view") ? (invoiceId) => buildOrgRoute(orgSlug, invoiceRoute(invoiceId)) : undefined
        }
      />

      {/* LD-F3's builder. Its field list, operators and choice-list options all
          come from the API, so it can only build something the server takes. */}
      <AdvancedFilterDialog
        open={filterDialogOpen}
        onOpenChange={setFilterDialogOpen}
        catalog={filterFields}
        references={filterReferences}
        value={advancedFilter}
        onApply={applyAdvancedFilter}
      />

      {/* LD-A5. The imported leads land on the board the member is looking at,
          which is also the board a Stage column in the file is matched against. */}
      {canCreate && (
        <LeadImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          pipelineId={activePipelineId ?? undefined}
          pipelineName={pipelines.find((pipeline) => pipeline.id === activePipelineId)?.name}
          onFinished={() => {
            refreshLeads();
            refreshUsage();
          }}
        />
      )}

      <StageReasonDialog
        request={reasonRequest}
        onCancel={() => {
          pendingAfterMove.current = null;
          setReasonRequest(null);
        }}
        onConfirm={(reason) => {
          if (!reasonRequest) return;
          const after = pendingAfterMove.current ?? undefined;
          pendingAfterMove.current = null;
          submitStageChange(reasonRequest.leadId, reasonRequest.statusId, reason, after);
        }}
      />

      {/* LD-A1: the lead matches one that already exists. Open the match, or
          add this one anyway — which resends exactly the same body with the
          member's confirmation on it. */}
      <DuplicateLeadDialog
        result={duplicate}
        onOpenChange={(open) => {
          if (!open) {
            setDuplicate(null);
            pendingDuplicateBody.current = null;
          }
        }}
        onOpenLead={(leadId) => {
          setDuplicate(null);
          pendingDuplicateBody.current = null;
          setFormOpen(false);
          // The sheet reads the lead out of the loaded page, so a match on
          // another page is reached through the deep link instead.
          if (leads.some((candidate) => candidate.id === leadId)) {
            setDetailLeadId(leadId);
            return;
          }
          const params = new URLSearchParams(searchParams.toString());
          params.set("lead", leadId);
          router.replace(`${pathname}?${params.toString()}`);
          clearFilters();
        }}
        onCreateAnyway={() => {
          const body = pendingDuplicateBody.current;
          if (!body) return;
          setDuplicate(null);
          createLead({ ...body, confirm_duplicate: true });
        }}
      />

      {canManagePipeline && (
        <LeadSettingsDialog
          open={leadSettingsOpen}
          onOpenChange={setLeadSettingsOpen}
          onChanged={() => {
            refreshLeadLists();
            refreshLeads();
          }}
        />
      )}

      {canManagePipeline && (
        <PipelineSettingsDialog
          open={pipelineSettingsOpen}
          onOpenChange={setPipelineSettingsOpen}
          activePipelineId={activePipelineId}
          canManage={canManagePipeline}
          onChanged={() => {
            if (activePipelineId) dispatch(reqToGetLeadStatuses({ data: { pipeline_id: activePipelineId } }));
            refreshLeads();
          }}
          // The board being shown has just been removed, so nothing can be read
          // for it: clearing this lets the pipeline list pick the default again.
          onPipelineRemoved={() => {
            setActivePipelineId(null);
            setStageFilter(ALL);
            list.clearSelection();
          }}
        />
      )}
    </div>
  );
}
