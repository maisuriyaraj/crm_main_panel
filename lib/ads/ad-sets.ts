// Ad sets: the shapes the API sends, the words the screen shows, and the budget
// arithmetic the form has to do while someone is still typing.
//
// Two rules run through all of it, both taken from the API rather than invented:
// an ad set exists in OrbitOps before it exists at an ad platform, so a draft is
// safe to change and delete; and a figure the API says it cannot know is shown
// as words, never as zero.

export type AdSetStatus = "draft" | "pending_publish" | "published" | "paused" | "error";
export type AdSetBudgetMode = "daily" | "lifetime";
export type AdSetGender = "all" | "male" | "female";
export type AdSetLocationType = "country" | "region" | "city";

export interface AdSetLocation {
  type: AdSetLocationType;
  // The platform's own key for the place: a two-letter country code, or the key
  // Meta gives a region or a city. It is kept so publishing sends back exactly
  // what was chosen instead of matching a name again.
  key: string;
  name?: string | null;
}

export interface AdSetInterest {
  id: string;
  name: string;
}

export interface AdSetTargeting {
  locations: AdSetLocation[];
  age_min: number;
  // Null is the "65+" end of the slider: no upper bound at all, which is a
  // different thing from "up to 65".
  age_max: number | null;
  gender: AdSetGender;
  interests: AdSetInterest[];
  languages: string[];
}

export interface AdSetBudget {
  mode: AdSetBudgetMode;
  daily_budget_minor: number | null;
  lifetime_budget_minor: number | null;
  // Which of the two the person actually set; the other is worked out.
  set_figure: AdSetBudgetMode;
  days: number | null;
}

export interface AdSet {
  id: string;
  campaign_id: string;
  campaign: {
    id: string;
    name: string | null;
    provider: "meta" | "google";
    provider_name: string;
    objective: string | null;
    external_id: string;
  } | null;
  name: string;
  status: AdSetStatus;
  status_label: string;
  external_ad_set_id: string | null;
  live_at_platform: boolean;
  targeting: AdSetTargeting;
  age_label: string;
  budget: AdSetBudget;
  currency: string | null;
  start_date: string;
  end_date: string | null;
  open_ended: boolean;
  error: string | null;
  can_edit: boolean;
  can_publish: boolean;
  can_delete: boolean;
  created_by: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdSetAudienceEstimate {
  provider: "meta" | "google";
  provider_name: string;
  available: boolean;
  unavailable_reason: string | null;
  message: string | null;
  lower: number | null;
  upper: number | null;
  label: string | null;
  source_field?: string | null;
  estimate_ready?: boolean | null;
  cached?: boolean;
  account?: { id: string; name: string | null } | null;
}

export interface AdSetInterestResult extends AdSetInterest {
  path: string[];
  audience_lower: number | null;
  audience_upper: number | null;
  audience_label: string | null;
}

// ─── The status badge ───────────────────────────────────────────────────────

// Each status gets its own colour, and the word always travels with it: the
// difference between a draft that costs nothing and a published ad set that is
// spending money must never be carried by colour alone.
export const AD_SET_BADGE: Record<AdSetStatus, { label: string; className: string; hint: string }> = {
  draft: {
    label: "Draft",
    className: "border-transparent bg-chart-1/15 text-chart-1",
    hint: "Saved in OrbitOps only. Nothing has been sent to an ad platform, so this is costing nothing.",
  },
  pending_publish: {
    label: "Publishing",
    className: "border-transparent bg-chart-5/15 text-chart-5",
    hint: "Waiting for the ad platform to confirm it has created this ad set.",
  },
  published: {
    label: "Published",
    className: "border-transparent bg-chart-2/15 text-chart-2",
    hint: "This ad set exists at the ad platform. Change it there, not here.",
  },
  paused: {
    label: "Paused",
    className: "border-transparent bg-chart-4/15 text-chart-4",
    hint: "This ad set exists at the ad platform and is paused there.",
  },
  error: {
    label: "Error",
    className: "border-transparent bg-destructive/15 text-destructive",
    hint: "The last attempt to publish this ad set failed. Nothing is live unless the message says otherwise.",
  },
};

// ─── Error codes in plain words ─────────────────────────────────────────────

// The API's message is already plain English, so it is always shown. These add
// the one thing a message cannot say: what to do next.
export const AD_SET_ERROR_ADVICE: Record<string, string> = {
  PUBLISH_NOT_SUPPORTED_FOR_PROVIDER:
    "Create this ad group in Google Ads itself. The draft stays here so you have a record of what was planned.",
  PUBLISH_NOT_CONFIRMED:
    "Open the ad platform and check whether the ad set was created before trying again, so you don't end up with two.",
  PUBLISH_TOO_SOON: "Wait a few seconds and try again.",
  PUBLISH_IN_PROGRESS: "A publish is already running for this ad set.",
  RECONNECT_REQUIRED: "Connect the platform again in Ads Manager, then try again.",
  NOT_CONNECTED: "Connect the platform in Ads Manager, then try again.",
  PROVIDER_NOT_CONFIGURED: "OrbitOps hasn't finished setting this platform up yet. The draft is saved either way.",
  FEATURE_DISABLED: "An owner or admin can contact OrbitOps to add this platform to the plan.",
  AD_SET_PUBLISHED: "A published ad set is changed in the ad platform, not here.",
  AD_SET_ALREADY_PUBLISHED: "This ad set already exists at the ad platform.",
  PROVIDER_REFUSED: "The ad platform refused it, so nothing was created.",
};

// Why a live lookup could not answer, in the member's own terms. The API sends
// its own message too; these are the fallback when it doesn't.
export const AD_SET_UNAVAILABLE_TEXT: Record<string, string> = {
  not_configured: "OrbitOps hasn't finished setting this ad platform up yet.",
  not_connected: "Connect this ad platform in Ads Manager to see this.",
  reconnect_required: "This ad platform needs connecting again.",
  feature_disabled: "This ad platform isn't part of your plan.",
  no_account: "There's no ad account on this connection to ask.",
  provider_unavailable: "The ad platform couldn't be reached. The ad set can still be saved.",
  not_supported_by_platform: "This ad platform doesn't report an audience size for an ad set's targeting.",
  estimate_not_ready: "The ad platform doesn't have an estimate for this account yet.",
};

// ─── Money ──────────────────────────────────────────────────────────────────

// The API holds money in the currency's smallest unit (paise, cents) as a whole
// number, which is what a person never types. These two convert at the edge of
// the form so nothing in between has to think about it.
export const minorFromInput = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 100);
};

export const inputFromMinor = (minor: number | null | undefined): string =>
  minor === null || minor === undefined ? "" : String(Number(minor) / 100);

// ─── The budget arithmetic (the same rule the API uses) ─────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;

// Both ends included, which is how a person reads "the 1st to the 7th".
export const daysBetween = (start: string, end: string | null): number | null => {
  if (!start || !end) return null;
  const from = new Date(`${start}T00:00:00Z`).getTime();
  const to = new Date(`${end}T00:00:00Z`).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.round((to - from) / DAY_MS) + 1;
};

// The figure the person did not type, worked out so the form can show it while
// they are still typing. The API does the same sum when it saves, so the number
// on screen is the number that will be stored — this is not a second rule, it is
// the same one shown earlier.
export const impliedBudgetMinor = ({
  mode,
  amountMinor,
  startDate,
  endDate,
}: {
  mode: AdSetBudgetMode;
  amountMinor: number | null;
  startDate: string;
  endDate: string | null;
}): { minor: number | null; days: number | null } => {
  const days = daysBetween(startDate, endDate);
  if (amountMinor === null || days === null || days <= 0) return { minor: null, days };
  return { minor: mode === "daily" ? amountMinor * days : Math.round(amountMinor / days), days };
};

// ─── The age slider ─────────────────────────────────────────────────────────

export const AD_SET_MIN_AGE = 18;
export const AD_SET_MAX_AGE = 65;

// The top of the slider means "65 and over", so it is shown as "65+" and sent as
// null. Sending 65 would quietly cut out everybody older.
export const ageLabel = (min: number, max: number | null) =>
  `${min} – ${max === null ? `${AD_SET_MAX_AGE}+` : max}`;

export const ageMaxFromSlider = (value: number): number | null => (value >= AD_SET_MAX_AGE ? null : value);
export const sliderFromAgeMax = (value: number | null) => (value === null ? AD_SET_MAX_AGE : value);

// ─── Reading what the person chose, in one line ─────────────────────────────

export const GENDER_LABELS: Record<AdSetGender, string> = {
  all: "All genders",
  male: "Men",
  female: "Women",
};

// A one-line summary of the targeting, for a list row and for the publish
// confirmation. The confirmation has to say exactly what will go live, so this
// never shortens the location list down to "and 3 more" there — the caller
// decides, by passing `full`.
export const describeTargeting = (targeting: AdSetTargeting, { full = false } = {}): string => {
  // A country is named rather than shown as its two-letter code: "IN" is the
  // key the platform wants, not something to read on screen.
  const places = targeting.locations.map((location) =>
    location.type === "country" ? countryName(location.key) : location.name || location.key,
  );
  const locationText = full || places.length <= 3 ? places.join(", ") : `${places.slice(0, 3).join(", ")} and ${places.length - 3} more`;
  const parts = [
    locationText || "No location",
    `${ageLabel(targeting.age_min, targeting.age_max)} years`,
    GENDER_LABELS[targeting.gender],
  ];
  if (targeting.interests.length) {
    const names = targeting.interests.map((interest) => interest.name);
    parts.push(full || names.length <= 3 ? `Interests: ${names.join(", ")}` : `${names.length} interests`);
  }
  if (targeting.languages.length) parts.push(`${targeting.languages.length} language${targeting.languages.length === 1 ? "" : "s"}`);
  return parts.join(" · ");
};

// ─── Countries, for the location picker ─────────────────────────────────────

// Meta identifies a country by its two-letter ISO code, which is what this list
// holds, so a country chosen here needs no lookup at the platform. Regions and
// cities have no such universal code — they carry the platform's own key — so
// they are added by key instead, with the gap noted on screen.
export const COUNTRIES: { code: string; name: string }[] = [
  { code: "IN", name: "India" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "AU", name: "Australia" },
  { code: "BD", name: "Bangladesh" },
  { code: "BR", name: "Brazil" },
  { code: "CA", name: "Canada" },
  { code: "CH", name: "Switzerland" },
  { code: "DE", name: "Germany" },
  { code: "DK", name: "Denmark" },
  { code: "EG", name: "Egypt" },
  { code: "ES", name: "Spain" },
  { code: "FR", name: "France" },
  { code: "GB", name: "United Kingdom" },
  { code: "HK", name: "Hong Kong" },
  { code: "ID", name: "Indonesia" },
  { code: "IE", name: "Ireland" },
  { code: "IL", name: "Israel" },
  { code: "IT", name: "Italy" },
  { code: "JP", name: "Japan" },
  { code: "KE", name: "Kenya" },
  { code: "KR", name: "South Korea" },
  { code: "LK", name: "Sri Lanka" },
  { code: "MX", name: "Mexico" },
  { code: "MY", name: "Malaysia" },
  { code: "NG", name: "Nigeria" },
  { code: "NL", name: "Netherlands" },
  { code: "NP", name: "Nepal" },
  { code: "NZ", name: "New Zealand" },
  { code: "OM", name: "Oman" },
  { code: "PH", name: "Philippines" },
  { code: "PK", name: "Pakistan" },
  { code: "PL", name: "Poland" },
  { code: "PT", name: "Portugal" },
  { code: "QA", name: "Qatar" },
  { code: "SA", name: "Saudi Arabia" },
  { code: "SE", name: "Sweden" },
  { code: "SG", name: "Singapore" },
  { code: "TH", name: "Thailand" },
  { code: "TR", name: "Turkey" },
  { code: "US", name: "United States" },
  { code: "VN", name: "Vietnam" },
  { code: "ZA", name: "South Africa" },
];

export const countryName = (code: string) =>
  COUNTRIES.find((country) => country.code === code.toUpperCase())?.name ?? code.toUpperCase();

// ─── Reading an API failure ─────────────────────────────────────────────────

export const adSetErrorBody = (error: unknown) =>
  (error as { response?: { data?: { message?: string; code?: string; data?: Record<string, unknown> } } })?.response?.data;

// The message to show when something was refused: the API's own words first,
// then what to do about it.
export const describeAdSetError = (error: unknown, fallback = "That didn't work.") => {
  const body = adSetErrorBody(error);
  const code = body?.code;
  const advice = code ? AD_SET_ERROR_ADVICE[code] : undefined;
  const providerReason = body?.data?.provider_reason;
  return [
    body?.message ?? fallback,
    advice,
    providerReason ? `Platform reason: ${String(providerReason)}` : undefined,
  ]
    .filter(Boolean)
    .join(" ");
};
