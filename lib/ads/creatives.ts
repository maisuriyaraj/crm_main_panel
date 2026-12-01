import axios from "axios";
import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";

// The creative library (SRS 6.7). Types, the API calls, and the pre-check a file
// goes through before it is uploaded.
//
// The pre-check only saves a wasted upload. The API measures the file's real
// bytes, reads its real dimensions and length, and checks every platform again,
// so **the server's answer always wins**: anything refused here would have been
// refused there, and anything allowed here can still be refused there.

export type AdCreativeType = "image" | "video" | "carousel";
export type AdCreativePlatform = "meta" | "google" | "whatsapp";

export interface AdCreativeCard {
  id: string;
  sortOrder: number;
  fileName: string;
  headline: string | null;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
}

export interface AdCreative {
  id: string;
  name: string;
  type: AdCreativeType;
  // The badge's wording comes from the API, so the two sides can't disagree.
  formatLabel: string;
  platformTargets: AdCreativePlatform[];
  status: "ready" | "processing" | "error";
  primaryText: string | null;
  headline: string | null;
  description: string | null;
  callToAction: string | null;
  destinationUrl: string | null;
  whatsappNumber: string | null;
  file: { mime: string; bytes: number; width: number | null; height: number | null; durationMs: number | null } | null;
  cards: AdCreativeCard[];
  cardCount: number;
  previewCardId: string | null;
  // Always null today: a creative has no click-through rate until it is used on
  // an ad, and ads do not exist yet. See `ctrNote` on the list answer.
  ctr: number | null;
  ctrUnavailableReason: string | null;
  linkedTo: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AdCreativeSpecRule {
  maxBytes: number;
  minWidth: number;
  minHeight: number;
  minDurationMs?: number;
  maxDurationMs?: number;
  allowedRatios: string[];
  // "verify" means the figure still needs checking against the platform's own
  // current page, so it is shown as guidance rather than as a promise.
  confidence: "documented" | "verify";
}

export interface AdCreativePlatformSpec {
  platform: AdCreativePlatform;
  label: string;
  image: AdCreativeSpecRule | null;
  video: AdCreativeSpecRule | null;
  carousel: { minCards: number; maxCards: number; sameRatioRequired: boolean } | null;
  ratioTolerance: number;
}

export interface AdCreativeSpecs {
  platforms: AdCreativePlatformSpec[];
  maxCarouselFiles: number;
  note: string;
}

// ─── Mapping ────────────────────────────────────────────────────────────────

interface ApiRule {
  max_bytes: number;
  min_width: number;
  min_height: number;
  min_duration_ms?: number;
  max_duration_ms?: number;
  allowed_ratios: string[];
  confidence: AdCreativeSpecRule["confidence"];
}

const mapRule = (raw: ApiRule | null | undefined): AdCreativeSpecRule | null =>
  raw
    ? {
        maxBytes: Number(raw.max_bytes) || 0,
        minWidth: Number(raw.min_width) || 0,
        minHeight: Number(raw.min_height) || 0,
        minDurationMs: raw.min_duration_ms,
        maxDurationMs: raw.max_duration_ms,
        allowedRatios: raw.allowed_ratios ?? [],
        confidence: raw.confidence ?? "verify",
      }
    : null;

interface ApiPlatformSpec {
  platform: AdCreativePlatform;
  label: string;
  image: ApiRule | null;
  video: ApiRule | null;
  carousel: { min_cards: number; max_cards: number; same_ratio_required: boolean } | null;
  ratio_tolerance: number;
}

interface ApiSpecs {
  platforms?: ApiPlatformSpec[];
  max_carousel_files?: number;
  note?: string;
}

export const mapSpecsFromApi = (raw: ApiSpecs): AdCreativeSpecs => ({
  platforms: (raw.platforms ?? []).map((entry) => ({
    platform: entry.platform,
    label: entry.label,
    image: mapRule(entry.image),
    video: mapRule(entry.video),
    carousel: entry.carousel
      ? {
          minCards: Number(entry.carousel.min_cards) || 2,
          maxCards: Number(entry.carousel.max_cards) || 10,
          sameRatioRequired: !!entry.carousel.same_ratio_required,
        }
      : null,
    ratioTolerance: Number(entry.ratio_tolerance) || 0.015,
  })),
  maxCarouselFiles: Number(raw.max_carousel_files) || 10,
  note: raw.note ?? "",
});

interface ApiCard {
  id: number | string;
  sort_order: number;
  file_name: string;
  headline: string | null;
  mime: string;
  bytes: number | string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
}

interface ApiCreative {
  id: number | string;
  name: string;
  type: AdCreativeType;
  format_label: string;
  platform_targets: AdCreativePlatform[];
  status: AdCreative["status"];
  primary_text: string | null;
  headline: string | null;
  description: string | null;
  call_to_action: string | null;
  destination_url: string | null;
  whatsapp_number: string | null;
  file: { mime: string; bytes: number | string; width: number | null; height: number | null; duration_ms: number | null } | null;
  cards: ApiCard[];
  card_count: number;
  preview_card_id: number | string | null;
  ctr: number | null;
  ctr_unavailable_reason: string | null;
  linked_to: (number | string)[];
  created_at: string;
  updated_at: string;
}

export const mapCreativeFromApi = (raw: ApiCreative): AdCreative => ({
  id: String(raw.id),
  name: raw.name,
  type: raw.type,
  formatLabel: raw.format_label ?? raw.type,
  platformTargets: raw.platform_targets ?? [],
  status: raw.status ?? "ready",
  primaryText: raw.primary_text,
  headline: raw.headline,
  description: raw.description,
  callToAction: raw.call_to_action,
  destinationUrl: raw.destination_url,
  whatsappNumber: raw.whatsapp_number,
  file: raw.file
    ? {
        mime: raw.file.mime,
        bytes: Number(raw.file.bytes) || 0,
        width: raw.file.width,
        height: raw.file.height,
        durationMs: raw.file.duration_ms,
      }
    : null,
  cards: (raw.cards ?? []).map((card) => ({
    id: String(card.id),
    sortOrder: card.sort_order,
    fileName: card.file_name,
    headline: card.headline,
    mime: card.mime,
    bytes: Number(card.bytes) || 0,
    width: card.width,
    height: card.height,
    durationMs: card.duration_ms,
  })),
  cardCount: Number(raw.card_count) || 0,
  previewCardId: raw.preview_card_id != null ? String(raw.preview_card_id) : null,
  ctr: raw.ctr,
  ctrUnavailableReason: raw.ctr_unavailable_reason,
  linkedTo: (raw.linked_to ?? []).map(String),
  createdAt: raw.created_at,
  updatedAt: raw.updated_at,
});

// ─── Wording ────────────────────────────────────────────────────────────────

// The call-to-action list the API accepts, with the button label each one means.
export const CALL_TO_ACTIONS: { value: string; label: string }[] = [
  { value: "none", label: "No button" },
  { value: "learn_more", label: "Learn more" },
  { value: "shop_now", label: "Shop now" },
  { value: "sign_up", label: "Sign up" },
  { value: "book_now", label: "Book now" },
  { value: "contact_us", label: "Contact us" },
  { value: "get_quote", label: "Get a quote" },
  { value: "apply_now", label: "Apply now" },
  { value: "download", label: "Download" },
  { value: "subscribe", label: "Subscribe" },
  { value: "send_message", label: "Send message" },
  { value: "whatsapp_message", label: "WhatsApp message" },
  { value: "get_offer", label: "Get offer" },
  { value: "see_menu", label: "See menu" },
  { value: "call_now", label: "Call now" },
];

export const callToActionLabel = (value: string | null) =>
  CALL_TO_ACTIONS.find((entry) => entry.value === value)?.label ?? null;

export const PLATFORM_LABELS: Record<AdCreativePlatform, string> = {
  meta: "Meta",
  google: "Google",
  whatsapp: "WhatsApp",
};

const UNITS = ["bytes", "KB", "MB", "GB", "TB"];

// Same rounding as the API's own messages, so the two never disagree on screen.
export const formatBytes = (bytes: number) => {
  let value = Math.max(bytes, 0);
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${UNITS[unit]}`;
};

export const formatDuration = (ms: number | null) => {
  if (!ms) return null;
  const seconds = ms / 1000;
  if (seconds < 60) return `${Math.round(seconds * 10) / 10}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
};

// Why a creative has no CTR, said once. The reason is a code from the API so the
// wording lives here rather than in the grid.
export const ctrPlaceholder = (creative: AdCreative) => {
  if (creative.ctr != null) return `${Math.round(creative.ctr * 100) / 100}% CTR`;
  return creative.ctrUnavailableReason === "not_linked_to_any_ad" ? "Not linked yet" : "No CTR yet";
};

// ─── The pre-check ──────────────────────────────────────────────────────────

export interface MeasuredFile {
  width: number;
  height: number;
  durationMs: number | null;
}

const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "gif", "webp"];
const VIDEO_EXTENSIONS = ["mp4", "m4v", "webm"];

export const ACCEPT_IMAGE = IMAGE_EXTENSIONS.map((extension) => `.${extension}`).join(",");
export const ACCEPT_VIDEO = VIDEO_EXTENSIONS.map((extension) => `.${extension}`).join(",");
export const ACCEPT_ANY_MEDIA = `${ACCEPT_IMAGE},${ACCEPT_VIDEO}`;

const extensionOf = (name: string) => {
  const match = /\.([A-Za-z0-9]+)$/.exec(name);
  return match ? match[1].toLowerCase() : null;
};

export const categoryOfFile = (name: string): "image" | "video" | null => {
  const extension = extensionOf(name);
  if (!extension) return null;
  if (IMAGE_EXTENSIONS.includes(extension)) return "image";
  if (VIDEO_EXTENSIONS.includes(extension)) return "video";
  return null;
};

// The browser can measure a picture or a video itself, which is how the dialog
// gives an answer before anything is sent. A file the browser cannot decode is
// reported as unmeasurable rather than assumed fine: the server would refuse it
// too, for the same reason.
export const measureFile = (file: File): Promise<MeasuredFile | null> =>
  new Promise((resolve) => {
    const category = categoryOfFile(file.name);
    if (!category) {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const done = (result: MeasuredFile | null) => {
      URL.revokeObjectURL(url);
      resolve(result);
    };
    if (category === "image") {
      const image = new Image();
      image.onload = () => done({ width: image.naturalWidth, height: image.naturalHeight, durationMs: null });
      image.onerror = () => done(null);
      image.src = url;
      return;
    }
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const durationMs = Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : null;
      done({ width: video.videoWidth, height: video.videoHeight, durationMs });
    };
    video.onerror = () => done(null);
    video.src = url;
  });

// "4:5" or "1.91:1" as a number, so the label the API sends can be compared
// with what the file actually measures.
const ratioValue = (label: string) => {
  const [left, right] = label.split(":").map(Number);
  return right ? left / right : NaN;
};

const ratioLabel = (width: number, height: number) =>
  `${width}×${height} (${Math.round((width / height) * 100) / 100}:1)`;

// Checks one file against one platform, and answers the problem in the same
// plain words the server would use. Each message names the platform, the limit
// and the file's own figure, because "aspect ratio not supported" on its own
// tells nobody what to change.
const checkAgainstPlatform = (
  file: File,
  measured: MeasuredFile | null,
  category: "image" | "video",
  spec: AdCreativePlatformSpec,
): string | null => {
  const rule = category === "video" ? spec.video : spec.image;
  if (!rule) {
    return `${spec.label} doesn't accept ${category} creatives.`;
  }
  if (file.size > rule.maxBytes) {
    return `${spec.label} accepts ${category === "video" ? "videos" : "images"} up to ${formatBytes(rule.maxBytes)}. This file is ${formatBytes(file.size)}.`;
  }
  if (!measured) return null;
  if (measured.width < rule.minWidth || measured.height < rule.minHeight) {
    return `${spec.label} needs at least ${rule.minWidth}×${rule.minHeight} pixels. This file is ${measured.width}×${measured.height}.`;
  }
  const value = measured.width / measured.height;
  const fits = rule.allowedRatios.some((label) => {
    const allowed = ratioValue(label);
    return Number.isFinite(allowed) && Math.abs(value - allowed) / allowed <= spec.ratioTolerance;
  });
  if (!fits) {
    return `${spec.label} accepts these shapes: ${rule.allowedRatios.join(", ")}. This file is ${ratioLabel(measured.width, measured.height)}.`;
  }
  if (category === "video" && measured.durationMs) {
    if (rule.maxDurationMs && measured.durationMs > rule.maxDurationMs) {
      return `${spec.label} accepts videos up to ${formatDuration(rule.maxDurationMs)}. This one runs ${formatDuration(measured.durationMs)}.`;
    }
    if (rule.minDurationMs && measured.durationMs < rule.minDurationMs) {
      return `${spec.label} needs videos of at least ${formatDuration(rule.minDurationMs)}. This one runs ${formatDuration(measured.durationMs)}.`;
    }
  }
  return null;
};

export interface PreCheckResult {
  // Every problem found, one per platform, so a person fixing a file sees all
  // of them at once instead of one per attempt.
  problems: string[];
  measured: MeasuredFile | null;
  category: "image" | "video" | null;
}

export const preCheckFile = (
  file: File,
  measured: MeasuredFile | null,
  type: AdCreativeType,
  platformTargets: AdCreativePlatform[],
  specs: AdCreativeSpecs | null,
): PreCheckResult => {
  const category = categoryOfFile(file.name);
  if (!file.size) return { problems: ["This file is empty."], measured, category };
  if (!category) {
    return {
      problems: ["This type of file can't be used as a creative. Use an image (JPG, PNG, GIF, WebP) or a video (MP4, WebM)."],
      measured,
      category,
    };
  }
  if (type === "image" && category !== "image") {
    return { problems: ["This creative is set to Image, but the file is a video."], measured, category };
  }
  if (type === "video" && category !== "video") {
    return { problems: ["This creative is set to Video, but the file is an image."], measured, category };
  }
  if (!specs) return { problems: [], measured, category };

  const problems = platformTargets
    .map((platform) => specs.platforms.find((entry) => entry.platform === platform))
    .filter((spec): spec is AdCreativePlatformSpec => !!spec)
    .map((spec) => checkAgainstPlatform(file, measured, category, spec))
    .filter((problem): problem is string => !!problem);

  return { problems, measured, category };
};

// Every card of a carousel must be the same shape where a platform asks for it,
// so the ad does not jump between portrait and square as a person swipes.
export const carouselShapeProblem = (
  cards: { measured: MeasuredFile | null }[],
  platformTargets: AdCreativePlatform[],
  specs: AdCreativeSpecs | null,
): string | null => {
  if (!specs) return null;
  const needsSameShape = platformTargets
    .map((platform) => specs.platforms.find((entry) => entry.platform === platform))
    .some((spec) => spec?.carousel?.sameRatioRequired);
  if (!needsSameShape) return null;

  const shapes = cards
    .map((card) => card.measured)
    .filter((measured): measured is MeasuredFile => !!measured)
    .map((measured) => ({ measured, value: measured.width / measured.height }));
  if (shapes.length < 2) return null;

  const first = shapes[0];
  const odd = shapes.find((shape) => Math.abs(shape.value - first.value) / first.value > 0.015);
  if (!odd) return null;
  return `Every card must be the same shape. The first card is ${ratioLabel(first.measured.width, first.measured.height)} and another is ${ratioLabel(odd.measured.width, odd.measured.height)}.`;
};

// The card limits of the strictest chosen platform, which is what the server
// enforces too.
export const carouselLimits = (platformTargets: AdCreativePlatform[], specs: AdCreativeSpecs | null) => {
  const rules = platformTargets
    .map((platform) => specs?.platforms.find((entry) => entry.platform === platform)?.carousel)
    .filter((rule): rule is { minCards: number; maxCards: number; sameRatioRequired: boolean } => !!rule);
  const unsupported = platformTargets.filter(
    (platform) => specs && specs.platforms.find((entry) => entry.platform === platform)?.carousel === null,
  );
  return {
    minCards: rules.length ? Math.max(...rules.map((rule) => rule.minCards)) : 2,
    maxCards: rules.length ? Math.min(...rules.map((rule) => rule.maxCards)) : (specs?.maxCarouselFiles ?? 10),
    unsupported,
  };
};

// ─── Errors ─────────────────────────────────────────────────────────────────

// Plain words for everything a creative call can answer. The server's own
// message already names the platform, the limit and the file's figure for every
// spec failure, so those are passed through rather than reworded — rewriting
// them here would only let the two drift apart.
const SPEC_CODES = [
  "IMAGE_TOO_LARGE",
  "VIDEO_TOO_LARGE",
  "IMAGE_TOO_SMALL",
  "VIDEO_TOO_SMALL",
  "ASPECT_RATIO_NOT_SUPPORTED",
  "VIDEO_TOO_LONG",
  "VIDEO_TOO_SHORT",
  "MEDIA_UNREADABLE",
  "MEDIA_TYPE_NOT_SUPPORTED_BY_PLATFORM",
  "CREATIVE_FILE_TYPE_NOT_ALLOWED",
  "CREATIVE_TYPE_MISMATCH",
  "CAROUSEL_NOT_SUPPORTED_BY_PLATFORM",
  "CAROUSEL_TOO_MANY_CARDS",
  "CAROUSEL_TOO_FEW_CARDS",
  "CAROUSEL_CARD_RATIO_MISMATCH",
  "PLATFORM_NOT_ENABLED",
];

export const describeCreativeError = (error: unknown, fallback = "Something went wrong.") => {
  if (!axios.isAxiosError(error)) return fallback;
  if (!error.response) return "The request did not reach the server. Check your connection and try again.";
  const { status } = error.response;
  const data = (error.response.data ?? {}) as { code?: string; message?: string; errors?: { message: string }[] };

  if (data.code && SPEC_CODES.includes(data.code)) return data.message || fallback;
  if (data.code === "CREATIVE_IN_USE") {
    return data.message || "This creative is being used on an ad, so it can't be deleted. Remove it from the ad first.";
  }
  if (data.code === "STORAGE_QUOTA_EXCEEDED") {
    return data.message || "Your organization's file storage is full. Delete files you no longer need.";
  }
  if (data.code === "FEATURE_DISABLED") return "Ad platforms aren't part of your plan.";
  if (data.code === "VALIDATION_FAILED") {
    return data.errors?.[0]?.message || "Please check the details and try again.";
  }
  if (status === 403) return data.message || "You don't have permission to change creatives.";
  if (status === 404) return "That creative no longer exists.";
  if (status === 413) return data.message || "This file is too large.";
  if (status === 415) return data.message || "This type of file can't be used as a creative.";
  if (status === 429) return "Too many uploads at once. Wait a minute and try again.";
  if (status >= 500) return "File storage is not available right now. Please try again in a few minutes.";
  return data.message || fallback;
};

// ─── API ────────────────────────────────────────────────────────────────────

export interface AdCreativeListResult {
  items: AdCreative[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
  ctrNote: string;
}

export const fetchCreatives = async (query: { type?: AdCreativeType; page?: number; limit?: number } = {}) => {
  const response = await Axios.get(apiRoutes.adCreatives, { params: query });
  const body = response.data ?? {};
  return {
    items: ((body.data ?? []) as ApiCreative[]).map(mapCreativeFromApi),
    pagination: body.pagination ?? { total: 0, page: 1, limit: 25, totalPages: 1 },
    ctrNote: body.ctr_note ?? "",
  } satisfies AdCreativeListResult;
};

export const fetchCreativeSpecs = async () => {
  const response = await Axios.get(apiRoutes.adCreativeSpecs);
  return mapSpecsFromApi(response.data?.data ?? {});
};

export interface CreativeCopyFields {
  name?: string;
  primary_text?: string | null;
  headline?: string | null;
  description?: string | null;
  call_to_action?: string | null;
  destination_url?: string | null;
  whatsapp_number?: string | null;
}

export const createCreative = async (
  input: { type: AdCreativeType; platformTargets: AdCreativePlatform[]; files: File[]; copy: CreativeCopyFields },
  onProgress?: (percent: number) => void,
) => {
  const form = new FormData();
  form.append("type", input.type);
  form.append("platform_targets", input.platformTargets.join(","));
  Object.entries(input.copy).forEach(([key, value]) => {
    // An empty field is left out rather than sent as "": the API reads a blank
    // string as "clear this", which is not what an untouched field means.
    if (value !== undefined && value !== null && value !== "") form.append(key, String(value));
  });
  // The order the files are appended in is the order the carousel's cards keep.
  input.files.forEach((file) => form.append("files", file));

  const response = await Axios.post(apiRoutes.adCreatives, form, {
    onUploadProgress: (event) => {
      if (onProgress && event.total) onProgress(Math.round((event.loaded / event.total) * 100));
    },
  });
  return mapCreativeFromApi(response.data?.data);
};

export const updateCreative = async (id: string, body: CreativeCopyFields) => {
  const response = await Axios.patch(`${apiRoutes.adCreatives}/${id}`, body);
  return mapCreativeFromApi(response.data?.data);
};

export const deleteCreative = async (id: string) => {
  await Axios.delete(`${apiRoutes.adCreatives}/${id}`);
};

// A signed link works for minutes and lets anyone holding it download the file,
// so it is asked for when a preview is actually needed and never stored in
// Redux or written anywhere lasting. The grid keeps it in component state only
// for as long as the card is on screen.
export const fetchPreviewUrl = async (creativeId: string, cardId?: string | null) => {
  const path = cardId
    ? `${apiRoutes.adCreatives}/${creativeId}/cards/${cardId}/preview`
    : `${apiRoutes.adCreatives}/${creativeId}/preview`;
  const response = await Axios.get(path);
  const data = response.data?.data ?? {};
  return { url: data.url as string, expiresAt: data.expires_at as string, mime: data.mime as string };
};
