import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import type { AdSetTargeting } from "@/lib/ads/ad-sets";

// Saved audiences and pixel tracking sources (SRS 6.8). The shapes the API
// answers with, and the wording that belongs to this screen rather than to the
// API — everything the API already words (labels, help, the privacy notes, the
// reason a platform can't be asked) is used as it comes, so the two never drift.

export type AdAudienceType =
  | "saved_targeting"
  | "custom_crm"
  | "custom_upload"
  | "lookalike"
  | "retargeting";

export type AdAudienceStatus = "draft" | "syncing" | "active" | "error";
export type AdAudienceQuality = "high" | "medium" | "low";

export interface AdAudience {
  id: string;
  name: string;
  type: AdAudienceType;
  type_label: string;
  type_help: string | null;
  provider: AdProvider;
  provider_name: string;
  status: AdAudienceStatus;
  status_label: string;
  external_audience_id: string | null;
  live_at_platform: boolean;
  // Null means the platform hasn't reported a size — which is not zero. The API
  // sends the words for that case in `size_label`, so this screen never has to
  // decide between "nobody matched" and "nobody has looked".
  size_estimate: number | null;
  size_label: string | null;
  size_known: boolean;
  quality: AdAudienceQuality | null;
  quality_label: string | null;
  hash_count: number | null;
  source_filter: Record<string, unknown> | null;
  source_audience_id: string | null;
  source_audience: { id: string; name: string; type: AdAudienceType } | null;
  retargeting_config: { event?: string; window_days?: number; external_pixel_id?: string } | null;
  error: string | null;
  reaches_platform: boolean;
  can_resync: boolean;
  can_delete: boolean;
  last_synced_at: string | null;
  created_at: string | null;
  next?: string;
}

export interface AdAudienceTypeOption {
  value: AdAudienceType;
  label: string;
  help: string;
  reaches_platform: boolean;
}

export interface AdCrmAudiencePreview {
  saved_view_id: string | null;
  saved_view_name: string | null;
  total_leads: number;
  matchable_leads: number;
  skipped_leads: number;
  capped: boolean;
  cap: number;
  scope: string;
  privacy_note: string;
}

export interface AdAudienceUploadPreview {
  upload_id: string;
  file_name: string;
  total_rows: number;
  matched_rows: number;
  skipped_rows: number;
  columns: string[];
  email_column: string | null;
  phone_column: string | null;
  privacy_note: string;
  note: string | null;
}

// ─── Tracking sources (AD-AU3) ──────────────────────────────────────────────

export type AdTrackingProvider = "meta" | "google" | "tiktok";
export type AdTrackingStatus = "active" | "warning" | "inactive" | "unknown";

export interface AdTrackingSource {
  id: string;
  provider: AdTrackingProvider;
  provider_label: string;
  external_pixel_id: string;
  events_tracked: string[];
  status: AdTrackingStatus;
  status_label: string;
  status_help: string | null;
  status_note: string | null;
  // Whether a live check is even possible for this platform. False for TikTok,
  // which OrbitOps has no connection to, so the button is never offered.
  can_check: boolean;
  connected_at: string | null;
  last_checked_at: string | null;
}

export interface AdTrackingCheckResult {
  tracking_source: AdTrackingSource;
  checked: boolean;
  unavailable_reason: string | null;
  message: string | null;
}

// ─── Badges ─────────────────────────────────────────────────────────────────

// Status colours are paired with the words the API sends, never used alone:
// WCAG 2.1 AA, and a colour on its own says nothing to somebody who can't see it.
export const AUDIENCE_BADGE: Record<AdAudienceStatus, { label: string; className: string; hint: string }> = {
  draft: {
    label: "Draft",
    className: "border-muted-foreground/30 text-muted-foreground",
    hint: "Saved in OrbitOps and not sent anywhere yet.",
  },
  syncing: {
    label: "Building",
    className: "border-sky-500/40 text-sky-600 dark:text-sky-400",
    hint: "OrbitOps is building this audience at the ad platform. Its size appears once the platform reports one.",
  },
  active: {
    label: "Active",
    className: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
    hint: "Built at the ad platform and ready to target.",
  },
  error: {
    label: "Error",
    className: "border-destructive/40 text-destructive",
    hint: "The ad platform refused this audience. The reason is shown on the row.",
  },
};

export const QUALITY_BADGE: Record<AdAudienceQuality, { className: string; hint: string }> = {
  high: {
    className: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
    hint: "Large enough to deliver comfortably on either platform.",
  },
  medium: {
    className: "border-amber-500/40 text-amber-600 dark:text-amber-400",
    hint: "Usable, but narrow. A bigger audience usually costs less per result.",
  },
  low: {
    className: "border-destructive/40 text-destructive",
    hint: "Too small to deliver reliably, or the platform says it can't be used yet.",
  },
};

export const TRACKING_BADGE: Record<AdTrackingStatus, { className: string }> = {
  active: { className: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400" },
  warning: { className: "border-amber-500/40 text-amber-600 dark:text-amber-400" },
  inactive: { className: "border-destructive/40 text-destructive" },
  // Unknown is grey on purpose: it is the absence of a finding, not a finding.
  unknown: { className: "border-muted-foreground/30 text-muted-foreground" },
};

// ─── Error codes in plain words ─────────────────────────────────────────────

// The API already sends a readable message for each of these, and that message
// is what gets shown. This map is the fallback for the one case where it can't
// be: a network failure that never reached the API at all, where the code is all
// there is to go on.
export const AUDIENCE_ERROR_TEXT: Record<string, string> = {
  NO_TRACKING_SOURCE:
    "Retargeting needs one of your pixels. Add a tracking source first, then come back.",
  SOURCE_AUDIENCE_TOO_SMALL:
    "That audience is too small for the platform to model a lookalike on. Build a bigger one first.",
  SOURCE_AUDIENCE_NOT_SYNCED:
    "That audience hasn't finished building at the platform yet, so there's nothing to model on.",
  SOURCE_AUDIENCE_WRONG_PROVIDER: "A lookalike has to be modelled on an audience at the same platform.",
  SOURCE_AUDIENCE_NOT_ELIGIBLE: "A lookalike can't be modelled on another lookalike.",
  TYPE_NOT_SUPPORTED_FOR_PROVIDER: "This ad platform can't build that kind of audience.",
  EVENT_NOT_TRACKED: "That pixel doesn't report the event you chose.",
  TRACKING_SOURCE_REQUIRED: "Choose which of your pixels the event comes from.",
  TRACKING_SOURCE_INACTIVE: "That pixel isn't usable at the platform, so the audience would stay empty.",
  TRACKING_SOURCE_EXISTS: "That pixel is already on your list.",
  TRACKING_SOURCE_IN_USE: "A retargeting audience is using that pixel. Remove the audience first.",
  NO_MATCHABLE_LEADS: "None of those leads have an email address or mobile number, so nothing could be matched.",
  NO_MATCHABLE_ROWS: "None of those rows had an email address or phone number OrbitOps could use.",
  NO_IDENTIFIER_COLUMN: "That file has no email or phone column OrbitOps recognises.",
  UPLOAD_EXPIRED: "That upload is no longer available. Upload the file again.",
  UPLOAD_ALREADY_USED: "That upload has already been used. Upload the file again.",
  AUDIENCE_BUILDING: "This audience is being built. Wait for that to finish.",
  AUDIENCE_IN_USE: "A lookalike audience is modelled on this one. Remove it first.",
  AUDIENCE_NOT_SYNCABLE: "Saved targeting isn't built at a platform, so there's nothing to sync.",
  RESYNC_TOO_SOON: "This audience was just synced. Wait a few minutes and try again.",
  FILE_TOO_LARGE: "That file is too large. Split it and upload the parts separately.",
  UNSUPPORTED_IMPORT_FILE: "Upload a CSV or an Excel .xlsx file.",
};

// Why a platform can't be asked right now, in the same words the rest of Ad
// Manager uses. Used only when the API's own message is missing.
export const AUDIENCE_UNAVAILABLE_TEXT: Record<string, string> = {
  not_configured: "OrbitOps hasn't finished setting this ad platform up yet.",
  not_connected: "Connect this ad platform in Ads Manager to check this.",
  reconnect_required: "This ad platform needs connecting again.",
  feature_disabled: "This ad platform isn't part of your plan.",
  no_account: "There's no ad account on this connection to ask.",
  provider_unavailable: "The ad platform couldn't be reached just now.",
  not_supported_by_platform: "This ad platform doesn't report that.",
};

// What to show a person when a request failed: the API's own sentence first,
// because it knows which audience and which platform; then this file's wording
// for the code; then a last resort.
export const describeAudienceError = (error: unknown, fallback: string): string => {
  const body = (error as { response?: { data?: { message?: string; code?: string } } })?.response?.data;
  if (body?.message) return body.message;
  if (body?.code && AUDIENCE_ERROR_TEXT[body.code]) return AUDIENCE_ERROR_TEXT[body.code];
  return fallback;
};

export const audienceErrorCode = (error: unknown): string | null =>
  (error as { response?: { data?: { code?: string } } })?.response?.data?.code ?? null;

// ─── Small formatters ───────────────────────────────────────────────────────

// Rounded the way a person reads a crowd. The API sends its own `size_label` for
// an audience's size; this is for the counts this screen works out itself, like
// how many leads a saved view holds.
export const formatCount = (value: number | null | undefined): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(undefined).format(value);
};

export const describeAudienceSource = (audience: AdAudience): string | null => {
  const source = (audience.source_filter ?? {}) as Record<string, unknown>;
  switch (audience.type) {
    case "custom_crm":
      return source.saved_view_name
        ? `From the saved lead view "${String(source.saved_view_name)}"`
        : "From a filtered set of your leads";
    case "custom_upload":
      return source.file_name
        ? `From the uploaded list "${String(source.file_name)}"`
        : "From an uploaded customer list";
    case "lookalike":
      return audience.source_audience
        ? `Modelled on "${audience.source_audience.name}"`
        : "Modelled on another audience";
    case "retargeting": {
      const config = audience.retargeting_config ?? {};
      if (!config.event) return "From your pixel events";
      return `Anyone who fired "${config.event}" in the last ${config.window_days ?? "?"} days`;
    }
    case "saved_targeting":
      return "A reusable targeting selection";
    default:
      return null;
  }
};

// The targeting kept on a saved_targeting audience, when there is one.
export const targetingOf = (audience: AdAudience): AdSetTargeting | null => {
  const source = (audience.source_filter ?? {}) as { targeting?: AdSetTargeting };
  return source.targeting ?? null;
};

// How long a retargeting window may be, matching the API's own bounds so the
// form never offers something the API would refuse.
export const RETARGETING_WINDOW_MIN = 1;
export const RETARGETING_WINDOW_MAX = 180;

// The windows people actually choose, offered as shortcuts beside the box.
export const RETARGETING_WINDOW_PRESETS = [7, 14, 30, 60, 90, 180];

// Events a pixel commonly reports, offered when a tracking source has no event
// list of its own yet. They are suggestions in a free-text field, not a closed
// set: a site can fire anything it likes, and the API checks the choice against
// the source's own list.
export const COMMON_PIXEL_EVENTS = [
  "PageView",
  "ViewContent",
  "AddToCart",
  "InitiateCheckout",
  "Lead",
  "CompleteRegistration",
  "Purchase",
];
