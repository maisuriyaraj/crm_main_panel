// SRS 7.6 (BI-X3): how an organization's invoices look.
//
// A template is PRESENTATION ONLY: a logo, three colours, two fonts, and which optional
// blocks are drawn. It carries no company identity — the legal name, address, tax id and
// bank details live in the billing settings and are copied onto the invoice when it is
// sent. Nothing here changes what an invoice says, only how it reads.
//
// The API's snake_case shapes are converted to camelCase in `mappers.ts`, the same way
// the invoices, clients, products and credit-notes libraries do it.

// Only the fonts a PDF can use without embedding or licensing anything. The server
// sends this list with the template list, so a font added there reaches the form
// without a panel change; this is the fallback for a response that omits it.
export const TEMPLATE_FONTS = ["helvetica", "times", "courier"] as const;

export type TemplateFont = (typeof TEMPLATE_FONTS)[number];

export const TEMPLATE_FONT_LABEL: Record<string, string> = {
  helvetica: "Helvetica — plain and modern",
  times: "Times — traditional, with serifs",
  courier: "Courier — typewriter, fixed width",
};

// Every setting a template's `design` can carry. The server always answers with all of
// them filled in, so a screen never has to repeat the fallback rules — which is why
// none of these is optional on the way out.
export interface TemplateDesign {
  accentColor: string;
  mutedColor: string;
  lineColor: string;
  headingFont: string;
  bodyFont: string;
  showLogo: boolean;
  showBankDetails: boolean;
  showNotes: boolean;
  showTerms: boolean;
  showHsnColumn: boolean;
  showSignatureLine: boolean;
  footerText: string | null;
}

export interface InvoiceTemplate {
  // A string like every other id in the panel, so nothing loses precision on a big one.
  id: string;
  publicId: string | null;
  name: string;
  isDefault: boolean;
  // Whether a logo is stored, not the logo itself. The file is only ever reached
  // through a short-lived signed link, never a stored URL.
  hasLogo: boolean;
  design: TemplateDesign;
  createdAt: string | null;
  updatedAt: string | null;
}

// What the list endpoint sends alongside the rows. The cap and the defaults come from
// the server so the form is built from what it accepts rather than a second copy here
// that could drift from it.
export interface TemplateListMeta {
  maxTemplates: number;
  designDefaults: TemplateDesign | null;
  fonts: string[];
}

// ─── What goes to the API ────────────────────────────────────────────────────

// The design patch, in the API's own snake_case. Sent partial on an update: the server
// MERGES it into the stored design, so changing one colour leaves the others alone.
export interface TemplateDesignInput {
  accent_color?: string;
  muted_color?: string;
  line_color?: string;
  heading_font?: string;
  body_font?: string;
  show_logo?: boolean;
  show_bank_details?: boolean;
  show_notes?: boolean;
  show_terms?: boolean;
  show_hsn_column?: boolean;
  show_signature_line?: boolean;
  // Null clears it. A blank string is treated as clearing it too.
  footer_text?: string | null;
}

export interface TemplateInput {
  name?: string;
  design?: TemplateDesignInput;
  is_default?: boolean;
}

// ─── Error codes, in plain words ─────────────────────────────────────────────

export const TEMPLATE_ERROR = {
  notFound: "INVOICE_TEMPLATE_NOT_FOUND",
  nameTaken: "INVOICE_TEMPLATE_NAME_TAKEN",
  limitReached: "INVOICE_TEMPLATE_LIMIT_REACHED",
  // Turning the default flag off directly, with no replacement named.
  defaultRequired: "INVOICE_TEMPLATE_DEFAULT_REQUIRED",
  // Deleting the default while others remain: one of them has to take over.
  replacementRequired: "INVOICE_TEMPLATE_DEFAULT_REPLACEMENT_REQUIRED",
  replacementInvalid: "INVOICE_TEMPLATE_REPLACEMENT_INVALID",
  // Two people moved the default at the same moment. Not a failure: ordinary
  // contention that succeeds on a second try.
  defaultBusy: "INVOICE_TEMPLATE_DEFAULT_BUSY",
  logoNotImage: "LOGO_NOT_IMAGE",
  logoNotFound: "LOGO_NOT_FOUND",
  fileRequired: "FILE_REQUIRED",
  fileTooLarge: "FILE_TOO_LARGE",
} as const;

// One sentence per code, so the list, the dialog and the delete prompt all say the same
// thing about the same refusal. Anything unrecognised falls back to the caller's own
// wording rather than showing a raw server message.
const TEMPLATE_ERROR_MESSAGE: Record<string, string> = {
  [TEMPLATE_ERROR.notFound]: "That template no longer exists. Reload the list and try again.",
  [TEMPLATE_ERROR.nameTaken]: "You already have a template with this name. Choose another name.",
  [TEMPLATE_ERROR.defaultRequired]:
    "Make another template the default instead. Once you have templates, one of them has to be the default.",
  [TEMPLATE_ERROR.replacementInvalid]:
    "The template taking over as default can't be the one you're deleting. Pick a different one.",
  // Two people moved the default at the same moment and the server broke the tie.
  // Nothing is broken and nothing was half-done, so this asks rather than reports.
  [TEMPLATE_ERROR.defaultBusy]:
    "Somebody else was changing the default template just now. Please try again.",
  [TEMPLATE_ERROR.logoNotImage]: "The logo must be an image: JPG, PNG, GIF or WebP.",
  [TEMPLATE_ERROR.logoNotFound]: "This template has no logo yet.",
  [TEMPLATE_ERROR.fileRequired]: "Choose an image to upload.",
  [TEMPLATE_ERROR.fileTooLarge]: "That image is too large. Choose a smaller one.",
};

type ApiError = {
  response?: { status?: number; data?: { code?: string; message?: string; data?: unknown } };
};

export const templateErrorCode = (error: unknown): string | undefined =>
  (error as ApiError | undefined)?.response?.data?.code;

// The figures a refusal carries — how many templates there are, how many would be left.
// Published by the server so a screen can say something useful rather than repeat the
// message.
export const templateErrorData = <T>(error: unknown): T | undefined =>
  (error as ApiError | undefined)?.response?.data?.data as T | undefined;

export const templateErrorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError | undefined;
  if (!err?.response) return "Can't reach the server. Check your connection and try again.";
  const code = err.response.data?.code;
  if (code && TEMPLATE_ERROR_MESSAGE[code]) return TEMPLATE_ERROR_MESSAGE[code];
  // The cap and the replacement refusal both carry numbers, so the server's own
  // sentence is better than a generic one here.
  if (code === TEMPLATE_ERROR.limitReached || code === TEMPLATE_ERROR.replacementRequired) {
    return err.response.data?.message || fallback;
  }
  if (err.response.status && err.response.status >= 500) {
    return "Something went wrong on our side. Please try again.";
  }
  return fallback;
};

// ─── Which template an invoice uses ──────────────────────────────────────────

// The three answers an invoice can give, which a picker has to keep apart. The first
// two both leave `templateId` null on the invoice, and telling them apart is the whole
// reason the server keeps `template_cleared` beside the id.
export type TemplateChoice =
  // Nothing has been decided: the organization's default is used when the invoice is
  // sent, whatever that default happens to be by then.
  | { kind: "default" }
  // The built-in look, deliberately, even though a default exists.
  | { kind: "none" }
  | { kind: "template"; id: string };

// The value the invoice form's select holds. A real id is used as-is, so these two
// cannot collide with one: the server's ids are digits.
export const TEMPLATE_CHOICE_DEFAULT = "__default__";
export const TEMPLATE_CHOICE_NONE = "__none__";

export const templateChoiceOf = (templateId: string | null, templateCleared: boolean): TemplateChoice => {
  if (templateId) return { kind: "template", id: templateId };
  return templateCleared ? { kind: "none" } : { kind: "default" };
};

// What `template_id` must be on the wire for each answer. `undefined` means "leave the
// field out altogether", which is how "no choice made" is said — sending null instead
// would tell the server the built-in look was chosen on purpose.
export const templateIdForApi = (choice: TemplateChoice): number | null | undefined => {
  if (choice.kind === "default") return undefined;
  if (choice.kind === "none") return null;
  return Number(choice.id);
};
