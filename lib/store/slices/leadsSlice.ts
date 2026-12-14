import { Axios } from "@/lib/axios";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRoutes } from "@/lib/constants";
import {
  mapAssignmentRuleFromApi,
  mapCustomFieldFromApi,
  mapDuplicateResultFromApi,
  mapLeadActivityFromApi,
  mapLeadBoardFromApi,
  mapLeadCalendarFromApi,
  mapLeadFromApi,
  mapLeadNoteFromApi,
  mapLeadPicklistFromApi,
  mapLeadStatusFromApi,
  mapPipelineFromApi,
} from "@/lib/leads/mappers";
import { mapFilterFieldsFromApi, type FilterFieldCatalog } from "@/lib/leads/advanced-filter";
import type {
  Lead,
  LeadAssignmentRule,
  LeadActivity,
  LeadBoard,
  LeadBoardColumn,
  LeadCalendar,
  LeadCustomFieldDefinition,
  LeadNote,
  LeadPicklistEntry,
  LeadStage,
  Pipeline,
} from "@/lib/leads/types";
import { mapEmptyStateFromApi, mapPaginationFromApi, type ListEmptyState, type ListPagination } from "@/lib/lists/types";

interface LeadsState {
  leads: Lead[];
  pagination: ListPagination | null;
  // Whether the organization has any leads at all, filters aside, and what the
  // API says an empty page should say and offer.
  hasAnyWithoutFilters: boolean;
  emptyState: ListEmptyState | null;
  isLoading: boolean;
  error: string | null;

  // How many leads the current filters match, whatever page is on screen. Both
  // the table and the board show it, so it is read from whichever of the two
  // answered rather than counted in the browser.
  totalMatching: number;

  // The Kanban board, grouped by stage, each column with its own paging.
  board: LeadBoard | null;
  boardLoading: boolean;
  boardError: string | null;

  // The Grid view. It reads the same list the table does, so it needs no
  // endpoint of its own — only somewhere to keep the pages it has loaded,
  // because a grid grows downward instead of replacing what is on screen.
  // `gridPage` is the last page appended, so "load more" knows what to ask for
  // next without the screen keeping a second page counter.
  gridLeads: Lead[];
  gridPagination: ListPagination | null;
  gridPage: number;
  gridLoading: boolean;
  // True only while a later page is being appended, so the cards already on
  // screen stay put instead of being replaced by a loading state.
  gridLoadingMore: boolean;
  gridError: string | null;

  // The Calendar view (LD-V4): the same list grouped by day over a window.
  calendar: LeadCalendar | null;
  calendarLoading: boolean;
  calendarError: string | null;

  // What the advanced filter builder may offer. Loaded once per screen.
  filterFields: FilterFieldCatalog | null;
  filterFieldsLoading: boolean;
  // The Campaign picker's own options, fetched when the filter dialog opens.
  filterCampaigns: { id: string; name: string }[];

  // The organization's boards, and the one the screen is showing. `statuses`
  // always holds that one pipeline's stages, never a mix.
  pipelines: Pipeline[];
  pipelinesLoading: boolean;
  pipelinesError: string | null;

  statuses: LeadStage[];
  statusesLoading: boolean;
  statusesError: string | null;

  activeLeadActivities: LeadActivity[];
  activitiesLoading: boolean;

  activeLeadNotes: LeadNote[];
  notesLoading: boolean;

  // The organization's own lists: where leads come from, how contact happens,
  // and the fields it has added to its leads. Shared by the lead form, the
  // toolbar filters and the settings screen, so they are loaded once.
  sources: LeadPicklistEntry[];
  channels: LeadPicklistEntry[];
  customFields: LeadCustomFieldDefinition[];
  picklistsLoading: boolean;
  picklistsError: string | null;

  // Who a new lead with no owner goes to, in the order the rules are tried.
  assignmentRules: LeadAssignmentRule[];
  assignmentRulesLoading: boolean;
  assignmentRulesError: string | null;
}

const initialState: LeadsState = {
  leads: [],
  pagination: null,
  hasAnyWithoutFilters: true,
  emptyState: null,
  isLoading: false,
  error: null,

  totalMatching: 0,

  board: null,
  boardLoading: false,
  boardError: null,

  gridLeads: [],
  gridPagination: null,
  gridPage: 0,
  gridLoading: false,
  gridLoadingMore: false,
  gridError: null,

  calendar: null,
  calendarLoading: false,
  calendarError: null,

  filterFields: null,
  filterFieldsLoading: false,
  filterCampaigns: [],

  // Without a starting value the pipeline selector reads `undefined.length`
  // on the first render, before the boards have been fetched.
  pipelines: [],
  pipelinesLoading: false,
  pipelinesError: null,

  statuses: [],
  statusesLoading: false,
  statusesError: null,

  activeLeadActivities: [],
  activitiesLoading: false,

  activeLeadNotes: [],
  notesLoading: false,

  sources: [],
  channels: [],
  customFields: [],
  picklistsLoading: false,
  picklistsError: null,

  assignmentRules: [],
  assignmentRulesLoading: false,
  assignmentRulesError: null,
};

// Leads CRUD

export const reqToGetLeads = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeads",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leads, { params: data ?? {} });

      onSuccess?.(response.data);

      return {
        leads: (response.data?.data ?? []).map(mapLeadFromApi),
        pagination: mapPaginationFromApi(response.data?.pagination),
        hasAnyWithoutFilters: response.data?.has_any_without_filters !== false,
        emptyState: mapEmptyStateFromApi(response.data?.empty_state),
        totalMatching: Number(response.data?.total_matching ?? response.data?.pagination?.total ?? 0),
      };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load leads",
      });
    }
  }
);

// The Grid view's read. It is the very same `GET /leads` the table uses — the
// same filters, search, sort, paging and record scope — and differs only in what
// the reducer does with the answer: a grid appends a page to the cards already
// shown instead of replacing them. `append` says which of the two this is, so
// the first page of a new filter set can never be appended to the old one's.
export const reqToGetLeadsGrid = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadsGrid",
  async ({ data, append, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leads, { params: data ?? {} });

      onSuccess?.(response.data);

      return {
        append: append === true,
        leads: (response.data?.data ?? []).map(mapLeadFromApi),
        pagination: mapPaginationFromApi(response.data?.pagination),
        hasAnyWithoutFilters: response.data?.has_any_without_filters !== false,
        emptyState: mapEmptyStateFromApi(response.data?.empty_state),
        totalMatching: Number(response.data?.total_matching ?? response.data?.pagination?.total ?? 0),
      };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load leads",
      });
    }
  }
);

// LD-V4's calendar read. The same filters, search and sort as every other view,
// plus which date the leads hang off (`by`) and the window (`from`/`to`) the
// screen worked out from day, week or month.
export const reqToGetLeadsCalendar = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadsCalendar",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leadsCalendar, { params: data ?? {} });

      onSuccess?.(response.data);

      return mapLeadCalendarFromApi(response.data?.data);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load the calendar",
      });
    }
  }
);

// LD-V4's drag to reschedule. It answers the whole updated lead, exactly as
// quick-edit does, so the card already moved on screen is reconciled against
// what was really saved rather than against a copy kept in the component.
export const reqToRescheduleLead = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToRescheduleLead",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...rest } = data;
      const response = await Axios.patch(`${apiRoutes.leads}/${id}/reschedule`, rest);

      onSuccess?.(response.data);

      return mapLeadFromApi(response.data?.data);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to reschedule lead",
      });
    }
  }
);

export const reqToGetLead = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLead",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(`${apiRoutes.leads}/${data.id}`);

      onSuccess?.(response.data);

      return mapLeadFromApi(response.data?.data);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load lead",
      });
    }
  }
);

export const reqToCreateLead = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToCreateLead",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(apiRoutes.leads, data);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to create lead",
      });
    }
  }
);

export const reqToUpdateLead = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToUpdateLead",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...rest } = data;
      const response = await Axios.patch(`${apiRoutes.leads}/${id}`, rest);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to update lead",
      });
    }
  }
);

export const reqToDeleteLead = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToDeleteLead",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.delete(`${apiRoutes.leads}/${data.id}`);

      onSuccess?.(response.data);

      return { id: data.id, ...response.data };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to delete lead",
      });
    }
  }
);

// LD-A3: a deleted lead goes back into the pipeline, while its 30-day window is
// still open. The API refuses it afterwards with RESTORE_PERIOD_OVER.
export const reqToRestoreLead = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToRestoreLead",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(`${apiRoutes.leads}/${data.id}/restore`);

      onSuccess?.(response.data);

      return { id: data.id, ...response.data };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to restore lead",
      });
    }
  }
);

// LD-A1: asked while the Add Lead form is still open, so a match can be shown
// before anything is saved and nothing the member typed is lost.
export const reqToCheckLeadDuplicates = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToCheckLeadDuplicates",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(apiRoutes.leadDuplicateCheck, data);

      onSuccess?.(mapDuplicateResultFromApi(response.data?.data));

      return mapDuplicateResultFromApi(response.data?.data);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to check for duplicates",
      });
    }
  }
);

export const reqToBulkUpdateLeads = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToBulkUpdateLeads",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.patch(`${apiRoutes.leads}/bulk`, data);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to update leads",
      });
    }
  }
);

export const reqToBulkDeleteLeads = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToBulkDeleteLeads",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      // DELETE with a body: Axios sends this via `config.data`, not a
      // second positional argument like `post`/`patch` take.
      const response = await Axios.delete(`${apiRoutes.leads}/bulk`, { data });

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to delete leads",
      });
    }
  }
);

export const reqToChangeLeadStage = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToChangeLeadStage",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      // `reason` is only sent when there is one: a stage marked "require a
      // reason" refuses the move without it, and the rest ignore it.
      const response = await Axios.patch(`${apiRoutes.leads}/${data.id}/stage`, {
        status_id: data.status_id,
        ...(data.reason ? { reason: data.reason } : {}),
      });

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to change lead stage",
      });
    }
  }
);

// The table's inline edit of stage and owner. A lighter door onto the same
// update: the API takes these two fields only, applies every rule a full edit
// applies, and answers the whole lead so an optimistic row can be put right.
export const reqToQuickEditLead = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToQuickEditLead",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...rest } = data;
      const response = await Axios.patch(`${apiRoutes.leads}/${id}/quick-edit`, rest);

      onSuccess?.(response.data);

      return mapLeadFromApi(response.data?.data);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to update lead",
      });
    }
  }
);

// The board: the same filters, search and sort as the table, grouped into one
// column per stage. Kept separate from the list so switching view does not
// overwrite the table's own page.
export const reqToGetLeadBoard = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadBoard",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leadsKanban, { params: data ?? {} });

      onSuccess?.(response.data);

      return mapLeadBoardFromApi(response.data?.data);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load the board",
      });
    }
  }
);

// One column's next page of cards, for load-on-scroll. The answer holds that one
// column, which is merged into the board the reducer already has.
export const reqToGetLeadBoardColumn = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadBoardColumn",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leadsKanban, { params: data ?? {} });

      onSuccess?.(response.data);

      const board = mapLeadBoardFromApi(response.data?.data);
      return { column: board.columns[0] ?? null };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load more cards",
      });
    }
  }
);

// What the advanced filter builder may offer: every field, the operators each
// one allows, and a choice list's options. Served rather than written out here,
// so a field this organization adds appears without a release.
export const reqToGetLeadFilterFields = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadFilterFields",
  async ({ data: _data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leadsFilterFields);

      onSuccess?.(response.data);

      return mapFilterFieldsFromApi(response.data?.data);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load filter fields",
      });
    }
  }
);

// The campaigns a lead can be filtered by, for the advanced filter's Campaign
// picker. `ad_campaign_id` is a reference field, so the API describes it by what
// it points at and leaves the rows to the screen — but the Leads screen holds no
// campaign list of its own, which would leave that picker with nothing to
// choose. Read here rather than through the Ad Manager's own campaign thunk, so
// filtering leads never disturbs the campaign table that member may have open.
//
// Names only, and only when the dialog is opened: this is a label lookup, not a
// report.
export const reqToGetLeadCampaignOptions = createAsyncThunk<
  { id: string; name: string }[],
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadCampaignOptions",
  async ({ data: _data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.adCampaignsCombined, { params: { limit: 100 } });
      const rows = (response.data?.data ?? []) as { id: string; name: string | null; provider_name?: string }[];
      const options = rows.map((row) => ({
        id: String(row.id),
        // A campaign with no name still has to be choosable, and the platform
        // is worth showing because two platforms can hold a similar name.
        name: [row.name ?? "Untitled campaign", row.provider_name].filter(Boolean).join(" · "),
      }));

      onSuccess?.(options);

      return options;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load campaigns",
      });
    }
  }
);

// Activities

export const reqToGetLeadActivities = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadActivities",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...params } = data;
      const response = await Axios.get(`${apiRoutes.leads}/${id}/activities`, { params });

      onSuccess?.(response.data);

      return (response.data?.data ?? []).map(mapLeadActivityFromApi);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load activities",
      });
    }
  }
);

export const reqToAddLeadActivity = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToAddLeadActivity",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...body } = data;
      const response = await Axios.post(`${apiRoutes.leads}/${id}/activities`, body);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to log activity",
      });
    }
  }
);

// Notes

export const reqToGetLeadNotes = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadNotes",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(`${apiRoutes.leads}/${data.id}/notes`);

      onSuccess?.(response.data);

      return (response.data?.data ?? []).map(mapLeadNoteFromApi);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load notes",
      });
    }
  }
);

export const reqToCreateLeadNote = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToCreateLeadNote",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(`${apiRoutes.leads}/${data.id}/notes`, {
        note: data.note,
      });

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to add note",
      });
    }
  }
);

export const reqToUpdateLeadNote = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToUpdateLeadNote",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.patch(`${apiRoutes.leadNotes}/${data.noteId}`, {
        note: data.note,
      });

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to update note",
      });
    }
  }
);

export const reqToDeleteLeadNote = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToDeleteLeadNote",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.delete(`${apiRoutes.leadNotes}/${data.noteId}`);

      onSuccess?.(response.data);

      return { noteId: data.noteId, ...response.data };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to delete note",
      });
    }
  }
);

// Pipelines

export const reqToGetPipelines = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetPipelines",
  async ({ onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leadPipelines);

      onSuccess?.(response.data);

      return (response.data?.data ?? []).map(mapPipelineFromApi);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load pipelines",
      });
    }
  }
);

export const reqToCreatePipeline = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToCreatePipeline",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(apiRoutes.leadPipelines, { name: data.name });

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to create pipeline",
      });
    }
  }
);

export const reqToUpdatePipeline = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToUpdatePipeline",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.patch(`${apiRoutes.leadPipelines}/${data.id}`, { name: data.name });

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to rename pipeline",
      });
    }
  }
);

export const reqToDeletePipeline = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToDeletePipeline",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.delete(`${apiRoutes.leadPipelines}/${data.id}`);

      onSuccess?.(response.data);

      return { id: data.id, ...response.data };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to remove pipeline",
      });
    }
  }
);

export const reqToSetDefaultPipeline = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToSetDefaultPipeline",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(`${apiRoutes.leadPipelines}/${data.id}/set-default`);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to set the default pipeline",
      });
    }
  }
);

// Stages of one pipeline

export const reqToGetLeadStatuses = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadStatuses",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      // Without a pipeline the API answers for the organization's default one.
      const response = await Axios.get(apiRoutes.leadStatuses, {
        params: data?.pipeline_id ? { pipeline_id: data.pipeline_id } : {},
      });

      onSuccess?.(response.data);

      return (response.data?.data ?? []).map(mapLeadStatusFromApi);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to load stages",
      });
    }
  }
);

export const reqToCreateLeadStatus = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToCreateLeadStatus",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(apiRoutes.leadStatuses, data);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to create stage",
      });
    }
  }
);

export const reqToUpdateLeadStatus = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToUpdateLeadStatus",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...rest } = data;
      const response = await Axios.patch(`${apiRoutes.leadStatuses}/${id}`, rest);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to update stage",
      });
    }
  }
);

export const reqToDeleteLeadStatus = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToDeleteLeadStatus",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.delete(`${apiRoutes.leadStatuses}/${data.id}`);

      onSuccess?.(response.data);

      return { id: data.id, ...response.data };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({
        message: error?.response?.data?.message || "Failed to delete stage",
      });
    }
  }
);

// Lead sources and channels
//
// Source is where the lead came from; channel is how contact with it happens.
// The two lists have the same shape and the same routes, so one pair of helpers
// builds both sets of thunks and only the path differs.

const picklistThunks = (kind: "sources" | "channels", path: string, noun: string) => ({
  list: createAsyncThunk<any, any, { rejectValue: { message: string } }>(
    `leads/reqToGetLead${kind}`,
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
      try {
        const response = await Axios.get(path, { params: data ?? {} });

        onSuccess?.(response.data);

        return { kind, entries: (response.data?.data ?? []).map(mapLeadPicklistFromApi) };
      } catch (error: any) {
        onFailure?.(error);

        return rejectWithValue({ message: error?.response?.data?.message || `Failed to load lead ${noun}s` });
      }
    }
  ),
  create: createAsyncThunk<any, any, { rejectValue: { message: string } }>(
    `leads/reqToCreateLead${kind}`,
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
      try {
        const response = await Axios.post(path, data);

        onSuccess?.(response.data);

        return response.data;
      } catch (error: any) {
        onFailure?.(error);

        return rejectWithValue({ message: error?.response?.data?.message || `Failed to create lead ${noun}` });
      }
    }
  ),
  update: createAsyncThunk<any, any, { rejectValue: { message: string } }>(
    `leads/reqToUpdateLead${kind}`,
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
      try {
        const { id, ...rest } = data;
        const response = await Axios.patch(`${path}/${id}`, rest);

        onSuccess?.(response.data);

        return response.data;
      } catch (error: any) {
        onFailure?.(error);

        return rejectWithValue({ message: error?.response?.data?.message || `Failed to update lead ${noun}` });
      }
    }
  ),
  remove: createAsyncThunk<any, any, { rejectValue: { message: string } }>(
    `leads/reqToDeleteLead${kind}`,
    async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
      try {
        const response = await Axios.delete(`${path}/${data.id}`);

        onSuccess?.(response.data);

        return { id: data.id, ...response.data };
      } catch (error: any) {
        onFailure?.(error);

        return rejectWithValue({ message: error?.response?.data?.message || `Failed to remove lead ${noun}` });
      }
    }
  ),
});

const sourceThunks = picklistThunks("sources", apiRoutes.leadSources, "source");
const channelThunks = picklistThunks("channels", apiRoutes.leadChannels, "channel");

export const reqToGetLeadSources = sourceThunks.list;
export const reqToCreateLeadSource = sourceThunks.create;
export const reqToUpdateLeadSource = sourceThunks.update;
export const reqToDeleteLeadSource = sourceThunks.remove;

export const reqToGetLeadChannels = channelThunks.list;
export const reqToCreateLeadChannel = channelThunks.create;
export const reqToUpdateLeadChannel = channelThunks.update;
export const reqToDeleteLeadChannel = channelThunks.remove;

// Auto-assignment rules
//
// Who a new lead with no owner goes to. The rules are tried in list order, so
// the screen sends the whole order back instead of editing numbers one by one.

const ruleUrl = (id: string) => `${apiRoutes.leadAssignmentRules}/${encodeURIComponent(id)}`;

export const reqToGetAssignmentRules = createAsyncThunk<any, any, { rejectValue: { message: string } }>(
  "leads/reqToGetAssignmentRules",
  async ({ onSuccess, onFailure } = {}, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leadAssignmentRules);

      onSuccess?.(response.data);

      return (response.data?.data ?? []).map(mapAssignmentRuleFromApi);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to load assignment rules" });
    }
  }
);

export const reqToCreateAssignmentRule = createAsyncThunk<any, any, { rejectValue: { message: string } }>(
  "leads/reqToCreateAssignmentRule",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(apiRoutes.leadAssignmentRules, data);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to create assignment rule" });
    }
  }
);

export const reqToUpdateAssignmentRule = createAsyncThunk<any, any, { rejectValue: { message: string } }>(
  "leads/reqToUpdateAssignmentRule",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...rest } = data;
      const response = await Axios.patch(ruleUrl(id), rest);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to update assignment rule" });
    }
  }
);

export const reqToReorderAssignmentRules = createAsyncThunk<any, any, { rejectValue: { message: string } }>(
  "leads/reqToReorderAssignmentRules",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.put(apiRoutes.leadAssignmentRulesOrder, data);

      onSuccess?.(response.data);

      return (response.data?.data ?? []).map(mapAssignmentRuleFromApi);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to reorder assignment rules" });
    }
  }
);

export const reqToDeleteAssignmentRule = createAsyncThunk<any, any, { rejectValue: { message: string } }>(
  "leads/reqToDeleteAssignmentRule",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.delete(ruleUrl(data.id));

      onSuccess?.(response.data);

      return { id: data.id, ...response.data };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to remove assignment rule" });
    }
  }
);

// Tenant-defined lead fields

export const reqToGetLeadCustomFields = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToGetLeadCustomFields",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.get(apiRoutes.leadCustomFields, { params: data ?? {} });

      onSuccess?.(response.data);

      return (response.data?.data ?? []).map(mapCustomFieldFromApi);
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to load lead fields" });
    }
  }
);

export const reqToCreateLeadCustomField = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToCreateLeadCustomField",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.post(apiRoutes.leadCustomFields, data);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to create lead field" });
    }
  }
);

export const reqToUpdateLeadCustomField = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToUpdateLeadCustomField",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const { id, ...rest } = data;
      const response = await Axios.patch(`${apiRoutes.leadCustomFields}/${id}`, rest);

      onSuccess?.(response.data);

      return response.data;
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to update lead field" });
    }
  }
);

export const reqToDeleteLeadCustomField = createAsyncThunk<
  any,
  any,
  { rejectValue: { message: string } }
>(
  "leads/reqToDeleteLeadCustomField",
  async ({ data, onSuccess, onFailure }, { rejectWithValue }) => {
    try {
      const response = await Axios.delete(`${apiRoutes.leadCustomFields}/${data.id}`);

      onSuccess?.(response.data);

      return { id: data.id, ...response.data };
    } catch (error: any) {
      onFailure?.(error);

      return rejectWithValue({ message: error?.response?.data?.message || "Failed to remove lead field" });
    }
  }
);

const leadsSlice = createSlice({
  name: "leads",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(reqToGetLeads.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetLeads.fulfilled, (state, action) => {
      state.isLoading = false;
      state.error = null;
      state.leads = action.payload.leads;
      state.pagination = action.payload.pagination;
      state.hasAnyWithoutFilters = action.payload.hasAnyWithoutFilters;
      state.emptyState = action.payload.emptyState;
      state.totalMatching = action.payload.totalMatching;
    });
    builder.addCase(reqToGetLeads.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    // The Grid's own pages. A first page replaces, a later page appends — and
    // only the appending case leaves the cards on screen while it loads, so a
    // "load more" never blanks the grid the member is reading.
    builder.addCase(reqToGetLeadsGrid.pending, (state, action) => {
      const appending = (action.meta.arg as any)?.append === true;
      state.gridError = null;
      if (appending) state.gridLoadingMore = true;
      else state.gridLoading = true;
    });
    builder.addCase(reqToGetLeadsGrid.fulfilled, (state, action) => {
      state.gridLoading = false;
      state.gridLoadingMore = false;
      state.gridError = null;
      const incoming: Lead[] = action.payload.leads;

      if (action.payload.append) {
        // A lead already on screen is never added twice: the page below may have
        // shifted under us if somebody else changed a lead while this one was
        // being read, and a duplicate card is worse than a missing one.
        const known = new Set(state.gridLeads.map((lead) => lead.id));
        state.gridLeads = [...state.gridLeads, ...incoming.filter((lead) => !known.has(lead.id))];
      } else {
        state.gridLeads = incoming;
      }

      state.gridPagination = action.payload.pagination;
      state.gridPage = action.payload.pagination?.page ?? 1;
      state.hasAnyWithoutFilters = action.payload.hasAnyWithoutFilters;
      state.emptyState = action.payload.emptyState;
      // The same number the table and the board show, from the same field.
      state.totalMatching = action.payload.totalMatching;
    });
    builder.addCase(reqToGetLeadsGrid.rejected, (state, action) => {
      state.gridLoading = false;
      state.gridLoadingMore = false;
      state.gridError = action.payload?.message || "An error occurred";
    });

    builder.addCase(reqToGetLeadsCalendar.pending, (state) => {
      state.calendarLoading = true;
      state.calendarError = null;
    });
    builder.addCase(reqToGetLeadsCalendar.fulfilled, (state, action) => {
      state.calendarLoading = false;
      state.calendarError = null;
      state.calendar = action.payload;
      // The same number every other view shows, from the same field.
      state.totalMatching = action.payload.totalMatching;
    });
    builder.addCase(reqToGetLeadsCalendar.rejected, (state, action) => {
      state.calendarLoading = false;
      state.calendarError = action.payload?.message || "An error occurred";
    });

    // A rescheduled lead, reconciled from the server's own answer like a quick
    // edit. The card has already moved on screen; this puts it on the day the
    // lead really ended up on, which is not always the day it was dropped —
    // the API keeps the time of day and its own time zone decides the date.
    //
    // It is deliberately not a refetch: a window can be ninety days of cards,
    // and re-reading all of them to move one card would blank the calendar
    // somebody is dragging in. A refusal is what reloads the window, because
    // only the server knows where the lead really is.
    builder.addCase(reqToRescheduleLead.fulfilled, (state, action) => {
      const saved: Lead | undefined = action.payload;
      if (!saved?.id || !state.calendar) return;

      // Which day the saved lead now belongs to, read from the field the
      // calendar is grouped by. Only the date part is taken, so the day is the
      // one the API's own `date` strings use.
      const field = state.calendar.by === "created_at" ? saved.createdAt : saved.nextFollowupAt;
      const day = field ? String(field).slice(0, 10) : null;

      state.calendar.days = state.calendar.days.map((entry) => {
        const had = entry.leads.some((lead) => lead.id === saved.id);
        const belongs = entry.date === day;

        if (had && !belongs) {
          // Gone from this day. Its count drops with it, or the day would keep
          // claiming a lead that is no longer on it.
          return {
            ...entry,
            count: Math.max(0, entry.count - 1),
            leads: entry.leads.filter((lead) => lead.id !== saved.id),
          };
        }

        if (belongs) {
          return had
            // Already here: only the lead's own values changed.
            ? { ...entry, leads: entry.leads.map((lead) => (lead.id === saved.id ? saved : lead)) }
            : { ...entry, count: entry.count + 1, leads: [...entry.leads, saved] };
        }

        return entry;
      });

      // The same lead may be on screen in another view that is still loaded.
      state.leads = state.leads.map((lead) => (lead.id === saved.id ? saved : lead));
      state.gridLeads = state.gridLeads.map((lead) => (lead.id === saved.id ? saved : lead));
    });

    // An inline edit deliberately does not set `isLoading`: the row has already
    // changed on screen and a loading state would undo that. What comes back is
    // the lead as it was really saved, so the row is replaced with it — which is
    // what puts an optimistic row right when the server trimmed or changed
    // something the screen guessed at.
    builder.addCase(reqToQuickEditLead.fulfilled, (state, action) => {
      const saved: Lead | undefined = action.payload;
      if (!saved?.id) return;
      state.leads = state.leads.map((lead) => (lead.id === saved.id ? saved : lead));
      state.gridLeads = state.gridLeads.map((lead) => (lead.id === saved.id ? saved : lead));
      if (state.calendar) {
        state.calendar.days = state.calendar.days.map((entry) => ({
          ...entry,
          leads: entry.leads.map((lead) => (lead.id === saved.id ? saved : lead)),
        }));
      }
      if (state.board) {
        state.board.columns = state.board.columns.map((column) => ({
          ...column,
          leads: column.leads.map((lead) => (lead.id === saved.id ? saved : lead)),
        }));
      }
    });

    builder.addCase(reqToGetLeadBoard.pending, (state) => {
      state.boardLoading = true;
      state.boardError = null;
    });
    builder.addCase(reqToGetLeadBoard.fulfilled, (state, action) => {
      state.boardLoading = false;
      state.boardError = null;
      state.board = action.payload;
      // The board's own count is the same number the table shows for the same
      // filters, so the two views can never disagree about it.
      state.totalMatching = action.payload.totalMatching;
    });
    builder.addCase(reqToGetLeadBoard.rejected, (state, action) => {
      state.boardLoading = false;
      state.boardError = action.payload?.message || "An error occurred";
    });

    // One column loaded further: its new cards are appended, and every other
    // column is left exactly as it was.
    builder.addCase(reqToGetLeadBoardColumn.fulfilled, (state, action) => {
      const next: LeadBoardColumn | null = action.payload?.column ?? null;
      if (!state.board || !next) return;
      state.board.columns = state.board.columns.map((column) => {
        if (column.statusId !== next.statusId) return column;
        const known = new Set(column.leads.map((lead) => lead.id));
        return {
          ...next,
          leads: [...column.leads, ...next.leads.filter((lead) => !known.has(lead.id))],
        };
      });
    });

    builder.addCase(reqToGetLeadFilterFields.pending, (state) => {
      state.filterFieldsLoading = true;
    });
    builder.addCase(reqToGetLeadFilterFields.fulfilled, (state, action) => {
      state.filterFieldsLoading = false;
      state.filterFields = action.payload;
    });
    builder.addCase(reqToGetLeadFilterFields.rejected, (state) => {
      state.filterFieldsLoading = false;
    });

    // A campaign list that could not be read leaves the picker empty rather
    // than failing the dialog: every other filter still works without it.
    builder.addCase(reqToGetLeadCampaignOptions.fulfilled, (state, action) => {
      state.filterCampaigns = action.payload;
    });

    builder.addCase(reqToGetLead.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(reqToGetLead.fulfilled, (state) => {
      state.isLoading = false;
      state.error = null;
    });
    builder.addCase(reqToGetLead.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload?.message || "An error occurred";
    });

    // The duplicate check reads nothing into the store: its answer belongs to
    // the one form that asked, which keeps it in its own state.
    [reqToCreateLead, reqToUpdateLead, reqToDeleteLead, reqToRestoreLead, reqToBulkUpdateLeads, reqToBulkDeleteLeads, reqToChangeLeadStage].forEach(
      (thunk) => {
        builder.addCase(thunk.pending, (state) => {
          state.isLoading = true;
          state.error = null;
        });
        builder.addCase(thunk.fulfilled, (state) => {
          state.isLoading = false;
          state.error = null;
        });
        builder.addCase(thunk.rejected, (state, action) => {
          state.isLoading = false;
          state.error = action.payload?.message || "An error occurred";
        });
      }
    );

    builder.addCase(reqToGetLeadActivities.pending, (state) => {
      state.activitiesLoading = true;
    });
    builder.addCase(reqToGetLeadActivities.fulfilled, (state, action) => {
      state.activitiesLoading = false;
      state.activeLeadActivities = action.payload;
    });
    builder.addCase(reqToGetLeadActivities.rejected, (state) => {
      state.activitiesLoading = false;
    });

    builder.addCase(reqToAddLeadActivity.pending, (state) => {
      state.activitiesLoading = true;
    });
    builder.addCase(reqToAddLeadActivity.fulfilled, (state) => {
      state.activitiesLoading = false;
    });
    builder.addCase(reqToAddLeadActivity.rejected, (state) => {
      state.activitiesLoading = false;
    });

    builder.addCase(reqToGetLeadNotes.pending, (state) => {
      state.notesLoading = true;
    });
    builder.addCase(reqToGetLeadNotes.fulfilled, (state, action) => {
      state.notesLoading = false;
      state.activeLeadNotes = action.payload;
    });
    builder.addCase(reqToGetLeadNotes.rejected, (state) => {
      state.notesLoading = false;
    });

    [reqToCreateLeadNote, reqToUpdateLeadNote, reqToDeleteLeadNote].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.notesLoading = true;
      });
      builder.addCase(thunk.fulfilled, (state) => {
        state.notesLoading = false;
      });
      builder.addCase(thunk.rejected, (state) => {
        state.notesLoading = false;
      });
    });

    builder.addCase(reqToGetPipelines.pending, (state) => {
      state.pipelinesLoading = true;
      state.pipelinesError = null;
    });
    builder.addCase(reqToGetPipelines.fulfilled, (state, action) => {
      state.pipelinesLoading = false;
      state.pipelines = action.payload;
    });
    builder.addCase(reqToGetPipelines.rejected, (state, action) => {
      state.pipelinesLoading = false;
      state.pipelinesError = action.payload?.message || "An error occurred";
    });

    [reqToCreatePipeline, reqToUpdatePipeline, reqToDeletePipeline, reqToSetDefaultPipeline].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.pipelinesLoading = true;
        state.pipelinesError = null;
      });
      builder.addCase(thunk.fulfilled, (state) => {
        state.pipelinesLoading = false;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.pipelinesLoading = false;
        state.pipelinesError = action.payload?.message || "An error occurred";
      });
    });

    builder.addCase(reqToGetLeadStatuses.pending, (state) => {
      state.statusesLoading = true;
      state.statusesError = null;
    });
    builder.addCase(reqToGetLeadStatuses.fulfilled, (state, action) => {
      state.statusesLoading = false;
      state.statuses = action.payload;
    });
    builder.addCase(reqToGetLeadStatuses.rejected, (state, action) => {
      state.statusesLoading = false;
      state.statusesError = action.payload?.message || "An error occurred";
    });

    [reqToCreateLeadStatus, reqToUpdateLeadStatus, reqToDeleteLeadStatus].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.statusesLoading = true;
        state.statusesError = null;
      });
      builder.addCase(thunk.fulfilled, (state) => {
        state.statusesLoading = false;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.statusesLoading = false;
        state.statusesError = action.payload?.message || "An error occurred";
      });
    });

    // Both picklists land in the same two reducers; the payload says which list
    // it is, so sources and channels never overwrite each other.
    [reqToGetLeadSources, reqToGetLeadChannels].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.picklistsLoading = false;
        if (action.payload?.kind === "channels") state.channels = action.payload.entries;
        else state.sources = action.payload.entries;
      });
    });

    builder.addCase(reqToGetLeadCustomFields.fulfilled, (state, action) => {
      state.picklistsLoading = false;
      state.customFields = action.payload;
    });

    [
      reqToGetLeadSources,
      reqToGetLeadChannels,
      reqToGetLeadCustomFields,
      reqToCreateLeadSource,
      reqToUpdateLeadSource,
      reqToDeleteLeadSource,
      reqToCreateLeadChannel,
      reqToUpdateLeadChannel,
      reqToDeleteLeadChannel,
      reqToCreateLeadCustomField,
      reqToUpdateLeadCustomField,
      reqToDeleteLeadCustomField,
    ].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.picklistsLoading = true;
        state.picklistsError = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.picklistsLoading = false;
        state.picklistsError = action.payload?.message || "An error occurred";
      });
    });

    [
      reqToCreateLeadSource,
      reqToUpdateLeadSource,
      reqToDeleteLeadSource,
      reqToCreateLeadChannel,
      reqToUpdateLeadChannel,
      reqToDeleteLeadChannel,
      reqToCreateLeadCustomField,
      reqToUpdateLeadCustomField,
      reqToDeleteLeadCustomField,
    ].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state) => {
        state.picklistsLoading = false;
      });
    });

    // The list and the reorder both answer the whole list in its new order, so
    // the screen never has to sort or renumber anything itself.
    [reqToGetAssignmentRules, reqToReorderAssignmentRules].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state, action) => {
        state.assignmentRulesLoading = false;
        state.assignmentRules = action.payload;
      });
    });

    [
      reqToGetAssignmentRules,
      reqToReorderAssignmentRules,
      reqToCreateAssignmentRule,
      reqToUpdateAssignmentRule,
      reqToDeleteAssignmentRule,
    ].forEach((thunk) => {
      builder.addCase(thunk.pending, (state) => {
        state.assignmentRulesLoading = true;
        state.assignmentRulesError = null;
      });
      builder.addCase(thunk.rejected, (state, action) => {
        state.assignmentRulesLoading = false;
        state.assignmentRulesError = action.payload?.message || "An error occurred";
      });
    });

    [reqToCreateAssignmentRule, reqToUpdateAssignmentRule, reqToDeleteAssignmentRule].forEach((thunk) => {
      builder.addCase(thunk.fulfilled, (state) => {
        state.assignmentRulesLoading = false;
      });
    });
  },
});

export default leadsSlice.reducer;
