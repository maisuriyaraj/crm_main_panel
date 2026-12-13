// The invoices this organization sends its own clients (SRS 7.3, BI-C1 to BI-C8).
// `lib/invoices/mappers.ts` turns the API's snake_case wire format into the
// camelCase shapes here, and `lib/invoices/calc.ts` works out what a draft comes
// to while someone is still typing.
//
// Not the OrbitOps invoices this organization receives — those are
// `lib/store/slices/billingSlice` and `/settings/billing`. Two different
// documents that both call themselves an invoice, which is why the API paths are
// `/app/billing/invoices` (received) and `/app/billing-invoices` (sent).

import { formatMinor, formatMinorShort } from "@/lib/clients/types";
import type { ClientAddress, ClientPaymentTerms } from "@/lib/clients/types";
import type { ProductUnit } from "@/lib/products/types";

export { formatMinor, formatMinorShort };

// ─── Statuses ────────────────────────────────────────────────────────────────

export type InvoiceStatus =
  | "draft"
  | "pending_approval"
  | "sent"
  | "paid"
  | "overdue"
  | "void";

// "Partial" is reported by the list and the summary but is not a stored status: the
// server works it out from the balance on every read (issued, something paid, something
// still owed) so it can never drift from the payments. A badge can show it; nothing
// should ever try to set it.
//
// The SRS's badge list also names "Viewed". It is deliberately absent here, not
// forgotten: nothing in the product knows when a client opened an invoice, so the
// server cannot report it. A badge that can never appear, or a filter that always comes
// back empty, is worse than one that is simply not offered — it needs its own
// open-tracking feature first.
// Neither is a stored status: both are worked out on every read from the balance and
// the credit notes, so they cannot drift from the figures they describe. `credited`
// wins over `partial` when the credit has settled the invoice outright — "there is
// nothing left to pay, and a credit note is why" says more than "partly paid". The
// server applies that precedence; the panel only draws what it is given.
export type InvoiceDerivedStatus = "partial" | "credited";
export type InvoiceDisplayStatus = InvoiceStatus | InvoiceDerivedStatus;

export type InvoiceStatusFilter = InvoiceDisplayStatus | "all";

// What each status is called on screen, and what it means.
export const INVOICE_STATUS_LABEL: Record<InvoiceDisplayStatus, string> = {
  draft: "Draft",
  pending_approval: "Waiting for approval",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
  void: "Voided",
  partial: "Partly paid",
  credited: "Credited",
};

export const INVOICE_STATUS_HELP: Record<InvoiceDisplayStatus, string> = {
  draft: "Yours to change. The client has not seen it.",
  pending_approval: "Someone with approval rights has to approve it before it goes out.",
  sent: "The client has it. Changes from here are recorded as a revision.",
  paid: "Paid in full. It can no longer be changed.",
  overdue: "Past its due date and still owed.",
  void: "Withdrawn. Kept for the record, and nothing more can be done to it.",
  partial: "Part of it has been paid and the rest is still owed.",
  credited: "A credit note has cancelled what was left owing, so there is nothing more to pay.",
};

// How each status looks. Deliberately not `destructive` for void: withdrawing an
// invoice is a decision somebody made, not an error. Partly paid is the lighter
// form of paid, because that is where it is heading.
export const INVOICE_STATUS_VARIANT: Record<InvoiceDisplayStatus, "default" | "secondary" | "outline" | "warning" | "destructive" | "success"> = {
  draft: "outline",
  pending_approval: "warning",
  sent: "secondary",
  paid: "default",
  overdue: "destructive",
  void: "outline",
  partial: "success",
  // Not `success`: a credited invoice is settled, but no money came in, so it must not
  // look like a payment. Not `destructive` either — crediting is a decision, not a fault.
  credited: "secondary",
};

// The status dropdown's options. These must stay the statuses the server can actually
// return and filter on — it publishes the list as `status_filters` on every list
// response. Nothing here is hardcoded from the SRS's badge list: an option the server
// cannot answer would simply come back empty.
//
// `credited` is deliberately NOT here. The server sends it as a badge value on a row,
// but it is not one of the statuses the list endpoint will filter on, so offering it
// would be a dropdown option that always returns nothing.
export const INVOICE_STATUS_FILTERS: Array<{ value: InvoiceStatusFilter; label: string }> = [
  { value: "all", label: "All invoices" },
  { value: "draft", label: "Drafts" },
  { value: "pending_approval", label: "Waiting for approval" },
  { value: "sent", label: "Sent" },
  { value: "partial", label: "Partly paid" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
  { value: "void", label: "Voided" },
];

export const INVOICE_SORT_FIELDS = [
  "issue_date",
  "due_date",
  "total_minor",
  "invoice_number",
  "created_at",
  "updated_at",
] as const;

// ─── GST (BI-C6) ─────────────────────────────────────────────────────────────

export type InvoiceTaxMode = "none" | "cgst_sgst" | "igst" | "export";

// What the totals panel calls each mode, and the one line of explanation under
// it. These are the four answers the server's own rule can give.
export const TAX_MODE_LABEL: Record<InvoiceTaxMode, string> = {
  none: "No tax",
  cgst_sgst: "CGST + SGST",
  igst: "IGST",
  export: "Export / out of scope",
};

export const TAX_MODE_HELP: Record<InvoiceTaxMode, string> = {
  none: "No tax is being charged on this invoice.",
  cgst_sgst: "The client is in your own state, so the rate is split half as CGST and half as SGST.",
  igst: "The client is in another state, so the whole rate is charged as IGST.",
  export: "The client is outside India, so no GST is charged.",
};

// One tax row as the invoice prints it: per tax and per rate slab, because an
// invoice with 18% and 5% items shows each separately.
export interface InvoiceTaxLine {
  tax: string;
  rateBp: number;
  ratePercent: number;
  taxableMinor: number;
  amountMinor: number;
}

export interface InvoiceTax {
  mode: InvoiceTaxMode;
  lines: InvoiceTaxLine[];
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  sellerStateCode: string | null;
  sellerStateName: string | null;
  placeOfSupplyCountry: string | null;
  placeOfSupplyStateCode: string | null;
  placeOfSupplyStateName: string | null;
}

// Why the GST cannot be decided yet. A blocking one stops the invoice going out,
// so the form says what to fix rather than letting someone find out on send.
export interface InvoiceWarning {
  code: string;
  blocking: boolean;
  message: string;
  field: string | null;
}

// Where the place of supply came from, so the panel can say it rather than just
// assert the tax.
export type PlaceOfSupplySource = "client_gstin" | "billing_address" | null;

export const PLACE_OF_SUPPLY_SOURCE_LABEL: Record<"client_gstin" | "billing_address", string> = {
  client_gstin: "from the client's GSTIN",
  billing_address: "from the client's billing address",
};

// ─── Lines (BI-C4) ───────────────────────────────────────────────────────────

export type InvoiceLineUnit = ProductUnit;

export interface InvoiceLineItem {
  id: string | null;
  // A back-link for reporting only. Nothing on the line is read from it: the
  // line keeps its own copy of everything, which is why editing an item in the
  // catalogue never changes an invoice already raised.
  productId: string | null;
  description: string;
  hsnSacCode: string | null;
  quantity: number;
  unit: InvoiceLineUnit;
  rateMinor: number;
  discountMinor: number;
  taxRateBp: number | null;
  taxRatePercent: number | null;
  taxRateName: string | null;
  taxRateId: string | null;
  lineTotalMinor: number;
  sortOrder: number;
}

// ─── The client on an invoice ────────────────────────────────────────────────

export interface InvoiceClient {
  id: string;
  companyName: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  billingAddress: ClientAddress | null;
  shippingAddress: ClientAddress | null;
  paymentTerms: ClientPaymentTerms | null;
  status: "active" | "inactive";
  taxExempt: boolean;
  // The route back to the client, built by the API so neither side has to know
  // the other's URLs. It is an app path, not a full URL.
  path: string | null;
}

// What a list row carries about its client, which is less than the detail does.
export interface InvoiceRowClient {
  id: string;
  companyName: string;
  email: string | null;
  status: "active" | "inactive";
}

// ─── Payments, versions, attachments ─────────────────────────────────────────

export type InvoicePaymentMethod =
  | "cash"
  | "cheque"
  | "bank_transfer"
  | "upi"
  | "card"
  | "online"
  | "other";

export const PAYMENT_METHODS: Array<{ value: InvoicePaymentMethod; label: string }> = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "cheque", label: "Cheque" },
  { value: "card", label: "Card" },
  { value: "online", label: "Online" },
  { value: "other", label: "Something else" },
];

export const PAYMENT_METHOD_LABEL: Record<InvoicePaymentMethod, string> = {
  cash: "Cash",
  cheque: "Cheque",
  bank_transfer: "Bank transfer",
  upi: "UPI",
  card: "Card",
  online: "Online",
  other: "Other",
};

export interface InvoicePayment {
  id: string;
  amountMinor: number;
  method: InvoicePaymentMethod;
  paidOn: string | null;
  reference: string | null;
  note: string | null;
  status: "recorded" | "reversed";
  recordedBy: { id: string; fullName: string } | null;
  createdAt: string | null;
}

// BI-C8's version history: one entry per change made after the invoice was sent.
// A draft edit writes none, because nobody outside the organization has seen it.
export interface InvoiceVersion {
  id: string;
  version: number;
  changedFields: Record<string, { from: unknown; to: unknown }> | null;
  changedBy: { id: string; fullName: string } | null;
  changedAt: string | null;
}

export interface InvoiceAttachment {
  id: string;
  fileName: string;
  fileType: string | null;
  bytes: number | null;
  mime: string | null;
  uploadedBy: { id: string; fullName: string } | null;
  createdAt: string | null;
}

// ─── Credit limit (BI-CL3) ───────────────────────────────────────────────────

// The server's own working, so the invoice screen and the client screen can
// never disagree about whether a limit is exceeded.
export interface InvoiceCredit {
  // The currency these figures are in — this invoice's own, not the organization's.
  currency: string | null;
  hasLimit: boolean;
  limitMinor: number | null;
  // What the client owes IN THAT CURRENCY. Never a sum across currencies: what someone
  // owes in dollars is not part of what they owe in rupees, and adding the two gives a
  // figure in neither.
  outstandingMinor: number | null;
  availableMinor: number | null;
  afterMinor: number | null;
  exceeds: boolean | null;
  overByMinor: number;
  warning: string | null;
  // True when this client has invoices in other currencies that these figures leave
  // out. A screen must say so rather than present one bucket as the whole picture.
  isPartialView: boolean;
  excludedCurrencies: string[];
}

// ─── What may be done next ───────────────────────────────────────────────────

// Worked out by the server in one place, so every screen agrees and no button is
// offered that the API would refuse.
export interface InvoiceActions {
  edit: boolean;
  editWritesVersion: boolean;
  delete: boolean;
  assignNumber: boolean;
  submit: boolean;
  approve: boolean;
  recordPayment: boolean;
  void: boolean;
  downloadPdf: boolean;
  attachFiles: boolean;
  // Always true: the copy is a fresh draft, so even a paid or void invoice can be
  // the template for the next one.
  duplicate: boolean;
  // Only a paid invoice has a receipt. Anything else would be a document saying
  // money arrived when it has not.
  convertToReceipt: boolean;
  // BI-P4. True only when a gateway is switched on AND the invoice has been sent AND
  // something is still owed — the same four conditions the API refuses on, so the
  // button and the route cannot disagree.
  createPaymentLink: boolean;
}

// ─── BI-P4: an online payment link ───────────────────────────────────────────

// One attempt to collect one invoice through one gateway. An attempt is not a payment:
// a client may be sent several links over weeks and pay on the last, and only a
// verified webhook from the gateway ever turns one into a receipt.
export type PaymentAttemptStatus = "created" | "paid" | "failed" | "cancelled" | "expired";
export type PaymentProvider = "razorpay" | "stripe" | "paypal";

export interface InvoicePaymentAttempt {
  id: string;
  provider: PaymentProvider;
  status: PaymentAttemptStatus;
  amountMinor: number;
  currency: string;
  // Pre-formatted by the server, which owns the money-formatting rules.
  amount: string;
  // The gateway's own id for this attempt — the one printed on its dashboard, so it is
  // what somebody reconciling a payment there searches for.
  providerReference: string | null;
  // Present ONLY in the response that created the link. Never in a list: anyone holding
  // this URL can pay the invoice.
  paymentUrl?: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  // Why a failed attempt failed, in the gateway's words. Also carries the note when a
  // gateway reported more than the invoice owed.
  failureReason: string | null;
  createdAt: string | null;
}

// ─── BI-P6: a late fee ───────────────────────────────────────────────────────

export interface InvoiceLateFee {
  id: string;
  amountMinor: number;
  amount: string;
  currency: string;
  chargedOn: string;
  // `once`, a day (`2027-02-11`) or a month (`2027-02`): which period this charge
  // covers, and the key that stops the nightly job charging it twice.
  period: string;
  mode: "flat" | "percent";
  percentBp: number | null;
  // What a percentage was taken of, so the arithmetic can be checked.
  basisMinor: number | null;
  daysOverdue: number | null;
  // A fee charged wrongly is waived, never deleted: what was charged to a client stays
  // on the record.
  waived: boolean;
  waivedAt: string | null;
  waiverReason: string | null;
}

// ─── BI-P5: a reminder that went out ─────────────────────────────────────────

export interface InvoiceReminderSent {
  id: string;
  // `before_due:3`, `on_due:0`, `after_due:7`.
  moment: string;
  channel: "email" | "sms";
  sentOn: string;
  sentAt: string | null;
  // The moment in words, from the server, so every screen says the same thing about it.
  description: string;
}

// ─── The invoice ─────────────────────────────────────────────────────────────

export interface Invoice {
  id: string;
  // BI-C2: null while the invoice is an unnumbered draft. A draft burns no
  // number, so an abandoned one leaves no gap in the series.
  invoiceNumber: string | null;
  financialYear: string | null;
  numberedAt: string | null;
  clientId: string;
  status: InvoiceStatus;
  // Stored form (YYYY-MM-DD) and the DD-MM-YYYY the screens show (BI-C3).
  issueDate: string | null;
  dueDate: string | null;
  issueDateDisplay: string | null;
  dueDateDisplay: string | null;
  currency: string;
  // How many units of the organization's OWN currency one unit of this invoice's
  // currency is worth, as it stood the day the invoice was raised. Null when the
  // invoice is already in the organization's currency, where there is nothing to
  // convert. Reporting metadata only: no total, tax or balance is worked out from it,
  // on the server or here.
  exchangeRate: number | null;
  // The total in the organization's own currency, locked at the moment the invoice was
  // sent. Null for an unsent invoice and for one already in that currency. A snapshot
  // for reporting, never a live figure — it is not recalculated if a sent invoice is
  // later revised, so a screen should show it as "when sent", not as "now".
  baseTotalMinor: number | null;
  // Which template draws this invoice (BI-X3). Null has two meanings, which is why the
  // flag below sits beside it: nothing chosen, so the organization's default is used
  // when the invoice is sent, versus the built-in look chosen on purpose.
  templateId: string | null;
  // The name of the template as it was when the invoice was SENT, read off that
  // invoice's own frozen copy rather than a live join — so it still answers after the
  // template has been renamed or deleted. Null on a draft.
  templateName: string | null;
  // True when the template was deliberately taken off this invoice. Set by the server
  // from a `template_id` of null; it is never sent from here.
  templateCleared: boolean;
  subtotalMinor: number;
  discountMinor: number;
  shippingMinor: number;
  taxTotalMinor: number;
  roundOffApplied: boolean;
  roundOffMinor: number;
  totalMinor: number;
  tax: InvoiceTax;
  notes: string | null;
  terms: string | null;
  amountPaidMinor: number;
  // The total less the receipts recorded against it. Credit notes never touch this —
  // they are taken off beside it, which is why a screen showing what is left to pay
  // shows `effectiveBalanceMinor` instead.
  balanceMinor: number;
  partlyPaid: boolean;
  // ─── What credit notes have taken off (BI-X2) ───
  // All worked out by the server on every read, so the panel never subtracts these
  // itself: four screens need the same figure and by-hand arithmetic would let them
  // disagree about what a client owes.
  creditedMinor: number;
  // What is actually left to pay, once the issued credit notes are off. Never negative.
  effectiveBalanceMinor: number;
  // The credits have settled the invoice outright. This is what the `credited` badge
  // and the overdue sweep both turn on.
  fullyCredited: boolean;
  // ─── What late fees have added (BI-P6) ───
  // The mirror image of the credits above, and worked out by the server for the same
  // reason. The three figures compose in one direction:
  //   balanceMinor           the invoice less the receipts
  //   effectiveBalanceMinor  that, less the credit notes
  //   totalDueMinor          that, plus the unwaived late fees
  // A screen showing "what is owed" shows the last one.
  lateFeeMinor: number;
  totalDueMinor: number;
  hasLateFees: boolean;
  // Something has been credited, but not enough to settle it. Said plainly by the
  // server so a screen can show the credit without comparing two numbers itself.
  partlyCredited: boolean;
  version: number;
  submittedAt: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  lastEmailedAt: string | null;
  // When the client first opened the emailed link. Null means there is no record
  // of a view — which is also every invoice sent before this was tracked, so it
  // must not be read as "they ignored it".
  viewedAt: string | null;
  viewed: boolean;
  paidAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  creditLimitOverriddenAt: string | null;
  pdfStoredAt: string | null;
  pdfReady: boolean;
  editable: boolean;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string | null;
  updatedAt: string | null;
}

// A row in the list: the invoice, plus the little its client needs to show.
//
// `status` here is the display status, so it may be `partial`, which the stored column
// never is. `statusStored` is what the column actually says, for anything that has to
// reason about the lifecycle rather than draw a badge.
export interface InvoiceRow extends Omit<Invoice, "status"> {
  status: InvoiceDisplayStatus;
  statusStored: InvoiceStatus;
  client: InvoiceRowClient | null;
}

// The whole detail read, which is one call: everything a screen needs about an
// invoice arrives together.
export interface InvoiceDetail extends Invoice {
  // The badge's status, with the credited/partial precedence the server applies — the
  // same value the list row carries, so the two screens cannot say different things
  // about one invoice. `status` stays the stored column, for anything reasoning about
  // the lifecycle rather than drawing a badge.
  displayStatus: InvoiceDisplayStatus;
  // The organization's own currency, for labelling the converted snapshot. Equal to
  // `currency` on an ordinary invoice, which is most of them.
  baseCurrency: string;
  client: InvoiceClient | null;
  lineItems: InvoiceLineItem[];
  credit: InvoiceCredit | null;
  // What the number would be if it were taken now. Asking does not take it.
  numberPreview: string | null;
  warnings: InvoiceWarning[];
  taxNotes: string[];
  placeOfSupplySource: PlaceOfSupplySource;
  // Null for anything that is not a draft: nothing is re-costed once an invoice
  // has gone out.
  readyToIssue: boolean | null;
  // BI-C8: whether submitting sends the invoice or queues it for approval. The
  // organization's setting, so the screen is told rather than guessing.
  requiresApproval: boolean;
  attachments: InvoiceAttachment[];
  payments: InvoicePayment[];
  paymentsSummary: {
    amountPaidMinor: number;
    balanceMinor: number;
    partlyPaid: boolean;
    count: number;
  };
  versions: InvoiceVersion[];
  actions: InvoiceActions;
  // Both answered by the API as facts about THIS organization, not about whether the
  // feature exists: since BI-P4, `paymentGatewayAvailable` means "a gateway is switched
  // on", so a screen can explain the real dead end — go and set one up — instead of a
  // permanent one.
  creditNotesAvailable: boolean;
  paymentGatewayAvailable: boolean;
  // ─── BI-P4: the online payment links asked for against this invoice ───
  // Newest first. The URL is deliberately absent from every one of these: anyone
  // holding it can pay the invoice, so it is answered only to whoever has just created
  // the link, in that one response.
  paymentAttempts: InvoicePaymentAttempt[];
  // ─── BI-P6: what has been charged for lateness ───
  // Waived fees included, because the point of the list is the history.
  lateFees: InvoiceLateFee[];
  chargedMinor: number;
  // ─── BI-P5: which reminders have already gone out ───
  reminders: InvoiceReminderSent[];
  // Set by submit, approve, void and record-payment, which answer the whole
  // invoice plus what just happened to it.
  outcome?: InvoiceOutcome | null;
}

// What a lifecycle call reports back, so the screen can say what it did rather
// than inferring it from the new status.
export interface InvoiceOutcome {
  status?: InvoiceStatus;
  sent?: boolean;
  requiresApproval?: boolean;
  creditLimitOverridden?: boolean;
  revised?: boolean;
  version?: number;
  emailed?: boolean;
  [key: string]: unknown;
}

// ─── The four cards (BI-D1) ──────────────────────────────────────────────────

// Over everything the filters match, not over the page: a total that changed
// when you turned the page would be no use to anybody.
// BI-D1's figures for one currency.
//
// There is one of these per currency actually present, never one for the whole list:
// two invoices in different currencies are two different quantities, and adding a
// $1,000 invoice to a ₹1,000 one would give 2,000 of nothing. The cards are drawn per
// row, so an organization that only ever bills in rupees sees exactly one set and one
// that bills abroad sees each currency kept apart.
export interface InvoiceSummary {
  currency: string;
  billedMinor: number;
  // What has actually been received, including part payments — not the total of
  // invoices marked paid.
  paidMinor: number;
  pendingMinor: number;
  overdueMinor: number;
  // What is still owed on invoices that have been part paid.
  partialMinor: number;
  draftMinor: number;
  // What credit notes have given back, on its own line. A credit is not a receipt, so
  // folding it into `paidMinor` would overstate the money that actually came in — but
  // Pending and Overdue above ARE net of it, because those are what is owed.
  creditedMinor: number;
  counts: {
    total: number;
    draft: number;
    pendingApproval: number;
    sent: number;
    paid: number;
    overdue: number;
    // Counted beside the stored statuses, not instead of them: a part-paid sent
    // invoice is one `sent` and one `partial`. A fully credited one counts as
    // `credited` and not also as `partial`, the same precedence the badge uses.
    partial: number;
    credited: number;
    void: number;
  };
  // ─── Only on the single summary row, never on a per-currency one (BI-X4) ───
  // True when this one row is one currency's figures while the organization has
  // invoices in others. `summaryByCurrency` is the source of truth; a screen showing
  // this row without saying what it excludes presents an incomplete total as a
  // complete one, which is worse than showing no total at all.
  isPartialView: boolean;
  excludedCurrencies: string[];
}

// ─── What the form sends ─────────────────────────────────────────────────────

export interface InvoiceLineInput {
  product_id?: number | null;
  description?: string;
  hsn_sac_code?: string | null;
  quantity?: number;
  unit?: InvoiceLineUnit;
  rate_minor?: number;
  discount_minor?: number;
  tax_rate_id?: number | null;
}

export interface InvoiceInput {
  client_id?: number;
  issue_date?: string;
  due_date?: string;
  invoice_number?: string | null;
  // Left out, the server uses the organization's own currency. A currency other than
  // that one must bring `exchange_rate` with it, and sending a rate WITH the
  // organization's own currency is refused rather than ignored. Both are fixed once
  // the invoice has been sent.
  currency?: string;
  exchange_rate?: number;
  line_items?: InvoiceLineInput[];
  discount_minor?: number;
  shipping_minor?: number;
  round_off_applied?: boolean;
  notes?: string | null;
  terms?: string | null;
  // BI-X3. Which template draws this invoice. Three different things, and the
  // difference between the last two is the whole point:
  //   left out  — no choice made, so the organization's default is used at send time
  //   null      — the built-in look, deliberately, even though a default exists
  //   a number  — that template
  // The server works out `template_cleared` from this; sending that flag is refused.
  template_id?: number | null;
}

// ─── Error codes, in plain words ─────────────────────────────────────────────

// Every code the invoice routes can answer with. Turned into something a person
// can act on, in one place, so the list, the form, the detail and the approval
// queue all say the same thing about the same code. Anything else falls back to
// the API's own message, which is already written for a reader.
export const INVOICE_ERROR = {
  notFound: "INVOICE_NOT_FOUND",
  notEditable: "INVOICE_NOT_EDITABLE",
  locked: "INVOICE_LOCKED",
  duplicateNumber: "DUPLICATE_INVOICE_NUMBER",
  numberFixed: "INVOICE_NUMBER_FIXED",
  numberAssigned: "INVOICE_NUMBER_ASSIGNED",
  alreadyNumbered: "INVOICE_ALREADY_NUMBERED",
  numberTooLong: "INVOICE_NUMBER_TOO_LONG",
  notDeletable: "INVOICE_NOT_DELETABLE",
  clientInactive: "CLIENT_INACTIVE",
  clientNotFound: "CLIENT_NOT_FOUND",
  productNotFound: "PRODUCT_NOT_FOUND",
  productInactive: "PRODUCT_INACTIVE",
  taxRateNotFound: "TAX_RATE_NOT_FOUND",
  taxRateInactive: "TAX_RATE_INACTIVE",
  taxRateTooHigh: "TAX_RATE_TOO_HIGH",
  placeOfSupplyUnknown: "PLACE_OF_SUPPLY_UNKNOWN",
  sellerStateMissing: "SELLER_STATE_MISSING",
  sellerCountryMissing: "SELLER_COUNTRY_MISSING",
  dueBeforeIssue: "DUE_BEFORE_ISSUE",
  lineDiscountTooLarge: "LINE_DISCOUNT_TOO_LARGE",
  lineDescriptionRequired: "LINE_DESCRIPTION_REQUIRED",
  totalNegative: "INVOICE_TOTAL_NEGATIVE",
  noLines: "INVOICE_HAS_NO_LINES",
  notPositive: "INVOICE_NOT_POSITIVE",
  taxNotReady: "INVOICE_TAX_NOT_READY",
  notSubmittable: "INVOICE_NOT_SUBMITTABLE",
  notPendingApproval: "INVOICE_NOT_PENDING_APPROVAL",
  creditLimitExceeded: "CREDIT_LIMIT_EXCEEDED",
  // BI-X4's three. The first two are the form's own validation answered by the server;
  // the third is the locked-after-send rule.
  currencyUnsupported: "INVOICE_CURRENCY_UNSUPPORTED",
  exchangeRateRequired: "INVOICE_EXCHANGE_RATE_REQUIRED",
  exchangeRateNotNeeded: "INVOICE_EXCHANGE_RATE_NOT_NEEDED",
  currencyFixed: "INVOICE_CURRENCY_FIXED",
  alreadyVoid: "INVOICE_ALREADY_VOID",
  hasPayments: "INVOICE_HAS_PAYMENTS",
  invoiceVoid: "INVOICE_VOID",
  notPayable: "INVOICE_NOT_PAYABLE",
  alreadyPaid: "INVOICE_ALREADY_PAID",
  paymentExceedsBalance: "PAYMENT_EXCEEDS_BALANCE",
  paymentDateInFuture: "PAYMENT_DATE_IN_FUTURE",
  pdfNotReady: "PDF_NOT_READY",
  attachmentNotFound: "ATTACHMENT_NOT_FOUND",
  fileRequired: "FILE_REQUIRED",
  fileTooLarge: "FILE_TOO_LARGE",
  storageQuotaExceeded: "STORAGE_QUOTA_EXCEEDED",
  invalidPerPage: "INVALID_PER_PAGE",
  invalidDateRange: "INVALID_DATE_RANGE",
  validationFailed: "VALIDATION_FAILED",
} as const;

export const invoiceErrorCodeOf = (error: any): string | undefined => error?.response?.data?.code;

export const invoiceErrorDataOf = (error: any): any => error?.response?.data?.data ?? null;

// The credit-limit refusal carries its own figures, which the confirm dialog
// shows rather than working them out again.
export interface CreditLimitRefusal {
  limitMinor: number | null;
  outstandingMinor: number;
  newTotalMinor: number;
  overByMinor: number;
  currency: string | null;
  confirmable: boolean;
}

export const creditLimitRefusalOf = (error: any): CreditLimitRefusal | null => {
  const data = invoiceErrorDataOf(error);
  if (!data || data.credit_limit_warning !== true) return null;
  return {
    limitMinor: data.limit === null || data.limit === undefined ? null : Number(data.limit),
    outstandingMinor: Number(data.outstanding ?? 0),
    newTotalMinor: Number(data.new_total ?? 0),
    overByMinor: Number(data.over_by_minor ?? 0),
    currency: data.currency ?? null,
    confirmable: data.confirmable !== false,
  };
};

export const isCreditLimitRefusal = (error: any): boolean =>
  invoiceErrorCodeOf(error) === INVOICE_ERROR.creditLimitExceeded;

export const invoiceErrorMessage = (error: any, fallback: string): string => {
  const data = error?.response?.data;
  switch (data?.code) {
    case INVOICE_ERROR.notFound:
      return "That invoice no longer exists. It may have been removed while this page was open.";
    case INVOICE_ERROR.locked:
      return "This invoice is paid or voided, so it can't be changed. To correct a paid invoice, raise a credit note against it.";
    case INVOICE_ERROR.notEditable:
      return "This invoice can't be changed in the state it's in.";
    case INVOICE_ERROR.duplicateNumber:
      return "Another invoice already uses that number. Invoice numbers have to be unique, so pick a different one.";
    case INVOICE_ERROR.numberFixed:
      return "This invoice has already gone to the client, so its number can't change — it's their reference for this document.";
    case INVOICE_ERROR.numberAssigned:
      return "This draft already has a number, so it can't be deleted — deleting it would leave a hole in your invoice numbers. Void it instead.";
    case INVOICE_ERROR.alreadyNumbered:
      return "This invoice already has a number.";
    case INVOICE_ERROR.numberTooLong:
      return "That invoice number is too long. The most it can be is 32 characters.";
    case INVOICE_ERROR.notDeletable:
      return "Only a draft that has no number yet can be deleted. Anything else is voided, so the record stays.";
    case INVOICE_ERROR.clientInactive:
      return "That client is inactive, so a new invoice can't be raised for them. Make them active again on their client page — their old invoices are untouched either way.";
    case INVOICE_ERROR.clientNotFound:
      return "That client no longer exists.";
    case INVOICE_ERROR.productInactive:
      return "One of the items on this invoice is inactive, so it can't go on a new line. Pick another item, or make that one active again.";
    case INVOICE_ERROR.productNotFound:
      return "One of the items on this invoice no longer exists. Pick another, or type the line in by hand.";
    case INVOICE_ERROR.taxRateInactive:
      return "That tax rate has been turned off. Pick an active rate, or turn it back on in Invoice settings.";
    case INVOICE_ERROR.taxRateNotFound:
      return "That tax rate no longer exists. Pick another one, or add it in Invoice settings.";
    case INVOICE_ERROR.taxRateTooHigh:
      return "That tax rate is higher than 100%, which cannot be right. Fix the rate in Invoice settings.";
    case INVOICE_ERROR.placeOfSupplyUnknown:
      return "There is no state on this client's billing address, so the tax can't be worked out — it decides whether this is CGST and SGST or IGST. Add a state to the client, or to the shipping address on this invoice.";
    case INVOICE_ERROR.sellerStateMissing:
      return "Your own business address has no state on it, so the tax can't be worked out. Add it under Invoice settings → Company details.";
    case INVOICE_ERROR.sellerCountryMissing:
      return "Your own business address has no country on it, so the tax can't be worked out. Add it under Invoice settings → Company details.";
    case INVOICE_ERROR.dueBeforeIssue:
      return "The due date is before the issue date. Check both dates.";
    case INVOICE_ERROR.lineDiscountTooLarge:
      return "A line's discount is more than the line itself comes to. Lower the discount.";
    case INVOICE_ERROR.lineDescriptionRequired:
      return "Every line needs something in it. Pick an item, or type what the line is for.";
    case INVOICE_ERROR.totalNegative:
      return "This invoice comes to less than nothing. That would be a credit note, not an invoice — lower the discount instead.";
    case INVOICE_ERROR.noLines:
      return "This invoice has no lines, so there is nothing to send. Add at least one line.";
    case INVOICE_ERROR.notPositive:
      return "This invoice comes to nothing, so there is nothing to send.";
    case INVOICE_ERROR.taxNotReady:
      return "The GST on this invoice can't be worked out yet, so it can't be sent. The warning on the invoice says what's missing — usually your own GST state in Invoice settings, or the client's state.";
    case INVOICE_ERROR.notSubmittable:
      return "Only a draft can be sent or submitted for approval.";
    case INVOICE_ERROR.notPendingApproval:
      return "This invoice isn't waiting for approval. Someone may have approved it already.";
    case INVOICE_ERROR.alreadyVoid:
      return "This invoice has already been voided.";
    case INVOICE_ERROR.hasPayments:
      return "Something has been paid against this invoice, so it can't be voided — the payment would be left pointing at a withdrawn invoice. Reversing a payment isn't built yet, so this one can't be voided in OrbitOps.";
    case INVOICE_ERROR.invoiceVoid:
      return "This invoice has been voided, so nothing more can be done to it.";
    case INVOICE_ERROR.notPayable:
      return "A payment can only be recorded once the invoice has been sent.";
    case INVOICE_ERROR.alreadyPaid:
      return "This invoice is already paid in full.";
    case INVOICE_ERROR.paymentExceedsBalance:
      return "That's more than is still owed on this invoice. Enter the balance or less — OrbitOps doesn't hold a client's credit.";
    case INVOICE_ERROR.paymentDateInFuture:
      return "A payment can't be dated in the future.";
    case INVOICE_ERROR.pdfNotReady:
      return "The PDF isn't ready yet. It's made in the background a moment after an invoice is sent — try again shortly.";
    case INVOICE_ERROR.attachmentNotFound:
      return "That file is no longer attached to this invoice.";
    case INVOICE_ERROR.fileRequired:
      return "Pick a file to attach.";
    case INVOICE_ERROR.fileTooLarge:
      return "That file is too large to attach.";
    case INVOICE_ERROR.storageQuotaExceeded:
      return "Your plan's storage is full, so the file wasn't attached. Remove some files, or ask about a bigger plan.";
    case INVOICE_ERROR.invalidDateRange:
      return "That date range reads backwards — the 'from' date is after the 'to' date.";
    case INVOICE_ERROR.currencyUnsupported:
      return "That currency isn't one OrbitOps can invoice in. Pick one of the currencies in the list.";
    case INVOICE_ERROR.exchangeRateRequired:
      return "An invoice in another currency needs an exchange rate — how much one unit of it is worth in your own currency.";
    case INVOICE_ERROR.exchangeRateNotNeeded:
      return "This invoice is already in your own currency, so it doesn't take an exchange rate.";
    case INVOICE_ERROR.currencyFixed:
      return "This invoice has gone to the client, so its currency and exchange rate are fixed — they're part of what the client is holding. To bill in a different currency, void this one and raise a new invoice.";
    default:
      return data?.message ?? fallback;
  }
};

// ─── Dates (BI-C3) ───────────────────────────────────────────────────────────

// Dates are shown through `useDateFormat`, the one place this panel decides a
// date's order — DD-MM-YYYY by default, which is what BI-C3 asks for, and
// whatever the organization chose if it chose something else. No second
// formatter is added here, and the API's own `issue_date_display` /
// `due_date_display` are deliberately **not** shown: they are always DD-MM-YYYY,
// so using them would ignore an organization that picked another order. They are
// still what the PDF prints, which is fixed by the invoice itself.

// How late an invoice is, in words, for the overdue rows. Positive days only:
// an invoice that is not yet due says nothing.
export const daysOverdue = (dueDate: string | null, today = new Date()): number => {
  if (!dueDate) return 0;
  const due = Date.parse(`${String(dueDate).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(due)) return 0;
  const now = Date.parse(`${today.toISOString().slice(0, 10)}T00:00:00Z`);
  return Math.max(0, Math.round((now - due) / 86400000));
};

// ─── Money in and out of an input ────────────────────────────────────────────

// The currencies an invoice may be raised in — the server's own list, and it refuses
// anything outside it. Every one has two decimal places, which is what lets the whole
// product keep money as whole minor units below.
export const PLAN_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD"] as const;

export type PlanCurrency = (typeof PLAN_CURRENCIES)[number];

export const PLAN_CURRENCY_LABEL: Record<PlanCurrency, string> = {
  INR: "Indian rupee",
  USD: "US dollar",
  EUR: "Euro",
  GBP: "Pound sterling",
  AED: "UAE dirham",
  SGD: "Singapore dollar",
};

// An amount typed into a form is major units ("25000.50"); everything stored and
// sent is whole minor units. These two are the only place the panel converts,
// so a stray multiplication cannot creep into a form field.
export const MINOR_UNITS_PER_MAJOR = 100;

export const majorToMinor = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined || value === "") return 0;
  const number = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * MINOR_UNITS_PER_MAJOR);
};

// For an input's value: a plain decimal with no currency symbol and no grouping,
// because a grouped number cannot be typed into.
export const minorToMajorInput = (minor: number | null | undefined): string => {
  if (minor === null || minor === undefined) return "";
  return (minor / MINOR_UNITS_PER_MAJOR).toFixed(2);
};

// A quantity as typed, to the three decimal places the API accepts.
export const parseQuantity = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined || value === "") return 0;
  const number = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.round(number * 1000) / 1000;
};

// A quantity for display: no trailing zeros, so 2 reads as "2" and 1.5 as "1.5".
export const formatQuantity = (quantity: number): string =>
  Number.isInteger(quantity) ? String(quantity) : String(Number(quantity.toFixed(3)));

// A tax rate in words for a line: "GST 18%", or "No tax", which is a real
// setting and must not read as a missing value.
export const lineTaxLabel = (line: Pick<InvoiceLineItem, "taxRateName" | "taxRatePercent">): string => {
  if (line.taxRatePercent === null || line.taxRatePercent === undefined) return "No tax";
  const name = line.taxRateName ?? "Tax";
  return `${name} (${line.taxRatePercent}%)`;
};
