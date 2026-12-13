// Wire format in, panel shapes out. The same split the invoices, clients, products and
// credit-notes mappers use: snake_case on the wire, camelCase in the panel, converted in
// exactly one place so no component ever reads a raw API field.

import { TEMPLATE_FONTS } from "./types";
import type {
  InvoiceTemplate,
  TemplateDesign,
  TemplateDesignInput,
  TemplateListMeta,
} from "./types";

type Row = Record<string, any>;

const text = (value: any): string | null => (value === undefined || value === "" ? null : value ?? null);
const idOrNull = (value: any): string | null =>
  value === null || value === undefined ? null : String(value);

// The server sends a complete design on every template, so these fallbacks only matter
// for a response from an older build. They repeat the server's own defaults rather than
// inventing new ones: a form that opened on different values from the ones the PDF will
// draw with would be worse than one that failed to open.
const FALLBACK: TemplateDesign = {
  accentColor: "#000000",
  mutedColor: "#555555",
  lineColor: "#cccccc",
  headingFont: "helvetica",
  bodyFont: "helvetica",
  showLogo: true,
  showBankDetails: true,
  showNotes: true,
  showTerms: true,
  showHsnColumn: true,
  showSignatureLine: false,
  footerText: null,
};

const hex = (value: any, fallback: string): string =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim().toLowerCase() : fallback;

const font = (value: any, fallback: string): string =>
  typeof value === "string" && (TEMPLATE_FONTS as readonly string[]).includes(value) ? value : fallback;

// A missing toggle takes the server's default rather than reading as "off": a response
// that omitted `show_notes` would otherwise turn the notes block off in the form and
// then save that back.
const flag = (value: any, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);

export const mapTemplateDesignFromApi = (raw: Row = {}): TemplateDesign => ({
  accentColor: hex(raw.accent_color, FALLBACK.accentColor),
  mutedColor: hex(raw.muted_color, FALLBACK.mutedColor),
  lineColor: hex(raw.line_color, FALLBACK.lineColor),
  headingFont: font(raw.heading_font, FALLBACK.headingFont),
  bodyFont: font(raw.body_font, FALLBACK.bodyFont),
  showLogo: flag(raw.show_logo, FALLBACK.showLogo),
  showBankDetails: flag(raw.show_bank_details, FALLBACK.showBankDetails),
  showNotes: flag(raw.show_notes, FALLBACK.showNotes),
  showTerms: flag(raw.show_terms, FALLBACK.showTerms),
  showHsnColumn: flag(raw.show_hsn_column, FALLBACK.showHsnColumn),
  showSignatureLine: flag(raw.show_signature_line, FALLBACK.showSignatureLine),
  footerText: text(raw.footer_text),
});

export const mapTemplateFromApi = (raw: Row = {}): InvoiceTemplate => ({
  id: String(raw.id),
  publicId: idOrNull(raw.public_id),
  name: raw.name ?? "",
  isDefault: raw.is_default === true,
  hasLogo: raw.has_logo === true,
  design: mapTemplateDesignFromApi(raw.design),
  createdAt: text(raw.created_at),
  updatedAt: text(raw.updated_at),
});

export const mapTemplateListMetaFromApi = (raw: Row = {}): TemplateListMeta => ({
  // Five today. Read from the response so the button's limit and the server's are never
  // two separate numbers that can disagree.
  maxTemplates: Number.isFinite(Number(raw.max_templates)) ? Number(raw.max_templates) : 5,
  designDefaults: raw.design_defaults ? mapTemplateDesignFromApi(raw.design_defaults) : null,
  fonts: Array.isArray(raw.fonts) && raw.fonts.length ? raw.fonts.map(String) : [...TEMPLATE_FONTS],
});

// ─── Panel shapes out, wire format in ───────────────────────────────────────

// Only what the form actually holds. Sent on create and on update alike: the server
// merges a design on update, so a partial object is the normal thing to send and
// nothing has to be re-sent to keep its value.
export const templateDesignToApi = (design: TemplateDesign): TemplateDesignInput => ({
  accent_color: design.accentColor,
  muted_color: design.mutedColor,
  line_color: design.lineColor,
  heading_font: design.headingFont,
  body_font: design.bodyFont,
  show_logo: design.showLogo,
  show_bank_details: design.showBankDetails,
  show_notes: design.showNotes,
  show_terms: design.showTerms,
  show_hsn_column: design.showHsnColumn,
  show_signature_line: design.showSignatureLine,
  // A footer of spaces is not something anyone means to print, so blank clears it.
  footer_text: design.footerText && design.footerText.trim() ? design.footerText.trim() : null,
});
