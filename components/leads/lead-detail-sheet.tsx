"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  ArrowRightLeft,
  Building,
  CalendarClock,
  FileText,
  Loader2,
  Mail,
  MessageSquare,
  Monitor,
  Pencil,
  Phone,
  Receipt,
  StickyNote,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";

import {
  CALL_STATUS_LABEL,
  LIFECYCLE_LABEL,
  OUTCOME_LABEL,
  hasNoName,
  leadDisplayName,
  resolveOwnerName,
  stageOutcome,
  type Lead,
  type LeadActivity,
  type LeadActivityType,
  type LeadCallStatus,
  type LeadCustomFieldDefinition,
  type LeadInlinePatch,
  type LeadNote,
  type LeadOwner,
  type LeadPriority,
  type LeadStage,
  type LeadTemperature,
} from "@/lib/leads/types";
import { TIMELINE_KIND_LABEL, buildTimeline, type TimelineKind } from "@/lib/leads/timeline";
// The invoice badge and the money formatter are the invoice feature's own, so a
// status and an amount read the same here as they do on the invoice screens.
import { formatMinor, type InvoiceStatus } from "@/lib/invoices/types";
import { InvoiceStatusBadge } from "@/components/billing/invoice-status-badge";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Truncated } from "@/components/shared/field-help";
import { LeadAttachments } from "@/components/leads/lead-attachments";
import { LeadFollowups } from "@/components/leads/lead-followups";
import { InlinePicker } from "@/components/leads/inline-picker";
import { InlineText } from "@/components/leads/inline-text";
import { TagInput } from "@/components/leads/tag-input";
import { LeadOriginLine } from "@/components/leads/lead-origin";

const ACTIVITY_TYPES: LeadActivityType[] = ["call", "email", "meeting", "note", "whatsapp", "sms", "demo"];

// The outcomes a call can be logged with. "Never called" is not one of them: it
// is what a lead reads before anyone has called it, not something to record.
const CALL_OUTCOMES: Exclude<LeadCallStatus, "none">[] = ["answered", "not_answered", "follow_up"];

const PRIORITIES: LeadPriority[] = ["low", "medium", "high", "urgent"];
const TEMPERATURES: LeadTemperature[] = ["cold", "warm", "hot"];

const DATE_TIME = { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } as const;

const asDate = (value?: string) => (value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : null);
const asMoment = (value?: string) => (value ? new Date(value).toLocaleString("en-IN", DATE_TIME) : null);

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

// A different icon per kind of timeline entry, so the feed can be skimmed
// without reading every line.
const TIMELINE_ICON: Record<TimelineKind, typeof Phone> = {
  stage: ArrowRightLeft,
  owner: Users,
  task: CalendarClock,
  call: Phone,
  email: Mail,
  meeting: Users,
  whatsapp: MessageSquare,
  sms: MessageSquare,
  demo: Monitor,
  note: StickyNote,
  invoice: Receipt,
};

// One lead's value for a tenant-defined field, read as the kind of thing that
// field holds, so a yes/no reads "Yes" and not "true".
const customValueText = (definition: LeadCustomFieldDefinition, value: unknown): string => {
  if (definition.fieldType === "checkbox") return value === true ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "—";
  if (definition.fieldType === "date") return asDate(String(value)) ?? "—";
  return String(value);
};

interface LeadDetailSheetProps {
  lead: Lead | null;
  activities: LeadActivity[];
  notes: LeadNote[];
  statuses: LeadStage[];
  owners: LeadOwner[];
  // The organization's own fields, so the values on the lead can be labelled.
  customFields?: LeadCustomFieldDefinition[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Every write is optional: the caller passes only what the user's
  // permissions allow, and each control is hidden when its handler is absent.
  onEdit?: (lead: Lead) => void;
  onAddActivity?: (
    leadId: string,
    values: { activityType: LeadActivityType; subject: string; description?: string; callStatus?: LeadCallStatus },
  ) => void;
  onAddNote?: (leadId: string, note: string) => void;
  onUpdateNote?: (noteId: string, note: string) => void;
  onDeleteNote?: (noteId: string) => void;
  onConvert?: (lead: Lead) => void;
  // SRS 5.5 (LD-A7): turn this lead into a client of the Billing module.
  // Absent unless the member may manage clients and billing is on for the
  // organization, so the button never offers what the API would refuse.
  onConvertToClient?: (lead: Lead) => void;
  // True while that request is in flight, so the button cannot be pressed
  // twice: a second client for one lead is refused, which reads as an error
  // for something the member did not mean to do.
  convertingToClient?: boolean;
  // Absent when the storage feature is off for the organization: the tab is hidden.
  attachments?: { canUpload: boolean; canDelete: boolean };

  // Editing one field in place. The stage and the owner go through their own
  // handlers, because the caller routes a stage that asks for a reason to the
  // dialog that can take one, and both have their own messages when they fail.
  // Absent means read-only, and then every field draws as plain text.
  onInlineStageChange?: (lead: Lead, statusId: string) => void;
  onInlineOwnerChange?: (lead: Lead, ownerId: string) => void;
  onInlineFieldSave?: (lead: Lead, patch: LeadInlinePatch, label: string) => void;
  // Which field is being saved, so only that one shows a spinner.
  inlineSavingField?: string | null;

  // The lead's follow-up tasks. Absent when the member may only read them, in
  // which case the tab still shows but offers nothing to change.
  followups?: { canManage: boolean; onChanged?: () => void };
  // A link to the client this lead became. The route needs the organization in
  // it, which only the page knows.
  clientHref?: (clientId: string) => string;
  // The same, for one of that client's invoices. Absent when the member may not
  // read invoices, and then the numbers show as plain text rather than as links
  // to a page they would be turned away from.
  invoiceHref?: (invoiceId: string) => string;
}

export function LeadDetailSheet({
  lead,
  activities,
  notes,
  statuses,
  owners,
  customFields = [],
  open,
  onOpenChange,
  onEdit,
  onAddActivity,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onConvert,
  onConvertToClient,
  convertingToClient = false,
  attachments,
  onInlineStageChange,
  onInlineOwnerChange,
  onInlineFieldSave,
  inlineSavingField = null,
  followups,
  clientHref,
  invoiceHref,
}: LeadDetailSheetProps) {
  const [activityType, setActivityType] = useState<LeadActivityType>("call");
  const [activitySubject, setActivitySubject] = useState("");
  const [activityDescription, setActivityDescription] = useState("");
  // Only a call carries an outcome, which is also what sets the lead's last
  // call status; anything else is logged without one.
  const [callStatus, setCallStatus] = useState<LeadCallStatus>("answered");

  const [draftNote, setDraftNote] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");

  const [editingTags, setEditingTags] = useState(false);
  const [draftTags, setDraftTags] = useState<string[]>([]);

  if (!lead) return null;

  const stage = statuses.find((s) => s.id === lead.statusId);
  const outcome = stageOutcome(stage);

  const handleLogActivity = () => {
    if (!activitySubject.trim() || !onAddActivity) return;
    onAddActivity(lead.id, {
      activityType,
      subject: activitySubject.trim(),
      description: activityDescription.trim() || undefined,
      // The API refuses an outcome on anything but a call, so it only rides
      // along with one.
      callStatus: activityType === "call" ? callStatus : undefined,
    });
    setActivitySubject("");
    setActivityDescription("");
  };

  const handleAddNote = () => {
    if (!draftNote.trim() || !onAddNote) return;
    onAddNote(lead.id, draftNote.trim());
    setDraftNote("");
  };

  // The one feed LD-D1 asks for: stage changes, owner changes, calls, notes,
  // follow-ups and invoices together, newest first.
  const timeline = buildTimeline({ activities, notes, lead });
  const sortedNotes = [...notes].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  const canEditFields = !!onInlineFieldSave;
  const saveField = (patch: LeadInlinePatch, label: string) => onInlineFieldSave?.(lead, patch, label);

  // An empty box clears the field rather than saving a 0 — those are different
  // things for an expected value — and anything that is not a number is dropped,
  // so the field keeps what it had.
  const saveNumber = (raw: string, key: "value" | "probability", label: string) => {
    let next: number | null;
    if (raw === "") {
      next = null;
    } else {
      const parsed = Number(raw);
      if (Number.isNaN(parsed)) return;
      next = parsed;
    }
    saveField(key === "value" ? { value: next } : { probability: next }, label);
  };

  const billing = lead.billing;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Still a slide-over, not a page: the lead stays in front of the list it
          was opened from, so a member working a queue keeps their place. It is
          a little wider than before to hold four tabs. */}
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          {/* A lead needs only one of a name, an email or a mobile, so some
              have no name at all. Saying so beats showing an email as a name. */}
          <SheetTitle className={cn(hasNoName(lead) && "text-muted-foreground")}>{leadDisplayName(lead)}</SheetTitle>
          <SheetDescription>
            {lead.companyName ? <Truncated value={lead.companyName} width="max-w-full" /> : "No company on file"}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 px-4 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {/* Stage and owner are edited in place, the same way the table's
                rows are and through the same route. A stage that asks for a
                reason is routed to the dialog that can take one. */}
            <InlinePicker
              label="stage"
              value={lead.statusId}
              disabled={!onInlineStageChange}
              saving={inlineSavingField === "status_id"}
              placeholder="No stage"
              searchPlaceholder="Search stages…"
              emptyText="No stages on this pipeline"
              options={statuses.map((candidate) => ({
                value: candidate.id,
                label: candidate.name,
                color: candidate.color,
              }))}
              onSelect={(statusId) => onInlineStageChange?.(lead, statusId)}
            >
              {stage ? (
                <Badge variant="outline" style={{ borderColor: stage.color, color: stage.color }}>
                  {stage.name}
                </Badge>
              ) : (
                <Badge variant="outline">No stage</Badge>
              )}
            </InlinePicker>

            {/* A won or lost stage closes the lead. It is a label, not a lock:
                the lead can still be edited and moved back out. */}
            {outcome && (
              <Badge variant={outcome === "won" ? "default" : "destructive"}>{OUTCOME_LABEL[outcome]}</Badge>
            )}
            {/* Active / Closed / Dead. It follows the stage, so it is shown
                beside it rather than offered as something to set. */}
            {lead.lifecycle && (
              <Badge variant={lead.lifecycle === "active" ? "outline" : lead.lifecycle === "closed" ? "default" : "destructive"}>
                {LIFECYCLE_LABEL[lead.lifecycle]}
              </Badge>
            )}

            <InlinePicker
              label="priority"
              value={lead.priority}
              disabled={!canEditFields}
              saving={inlineSavingField === "priority"}
              searchPlaceholder="Search…"
              options={PRIORITIES.map((value) => ({ value, label: titleCase(value) }))}
              onSelect={(value) => saveField({ priority: value as LeadPriority }, "priority")}
            >
              <Badge variant="secondary" className="capitalize">{lead.priority}</Badge>
            </InlinePicker>

            <InlinePicker
              label="temperature"
              value={lead.temperature}
              disabled={!canEditFields}
              saving={inlineSavingField === "temperature"}
              searchPlaceholder="Search…"
              options={TEMPERATURES.map((value) => ({ value, label: titleCase(value) }))}
              onSelect={(value) => saveField({ temperature: value as LeadTemperature }, "temperature")}
            >
              <Badge variant="secondary" className="capitalize">{lead.temperature}</Badge>
            </InlinePicker>

            <InlinePicker
              label="owner"
              value={lead.assignedTo}
              disabled={!onInlineOwnerChange}
              saving={inlineSavingField === "assigned_to"}
              placeholder="Unassigned"
              searchPlaceholder="Search members…"
              emptyText="No members to choose"
              options={owners.map((owner) => ({ value: owner.id, label: owner.fullName }))}
              onSelect={(ownerId) => onInlineOwnerChange?.(lead, ownerId)}
            >
              <Badge variant="outline">
                {lead.assignedTo ? resolveOwnerName(owners, lead.assignedTo) : "Unassigned"}
              </Badge>
            </InlinePicker>
          </div>

          <div className="grid grid-cols-2 gap-2 text-sm">
            {lead.email && <p className="text-muted-foreground">Email: <span className="text-foreground">{lead.email}</span></p>}
            {lead.mobile && (
              <p className="text-muted-foreground">
                Mobile: <a href={`tel:${lead.mobile}`} className="text-foreground hover:underline">{lead.mobile}</a>
              </p>
            )}
            {lead.alternateMobile && (
              <p className="text-muted-foreground">
                Alternate: <a href={`tel:${lead.alternateMobile}`} className="text-foreground hover:underline">{lead.alternateMobile}</a>
              </p>
            )}
            {lead.sourceName && <p className="text-muted-foreground">Source: <span className="text-foreground">{lead.sourceName}</span></p>}
            {lead.channelName && <p className="text-muted-foreground">Channel: <span className="text-foreground">{lead.channelName}</span></p>}

            <p className="flex items-center gap-1 text-muted-foreground">
              Value:
              <InlineText
                label="value"
                type="number"
                value={lead.value ?? ""}
                disabled={!canEditFields}
                saving={inlineSavingField === "value"}
                onSave={(raw) => saveNumber(raw, "value", "value")}
              >
                <span className="text-foreground">
                  {typeof lead.value === "number" ? `₹${lead.value.toLocaleString("en-IN")}` : "—"}
                </span>
              </InlineText>
            </p>

            <p className="flex items-center gap-1 text-muted-foreground">
              Probability:
              <InlineText
                label="probability"
                type="number"
                value={lead.probability ?? ""}
                disabled={!canEditFields}
                saving={inlineSavingField === "probability"}
                onSave={(raw) => saveNumber(raw, "probability", "probability")}
              >
                <span className="text-foreground">
                  {typeof lead.probability === "number" ? `${lead.probability}%` : "—"}
                </span>
              </InlineText>
            </p>

            {lead.expectedCloseDate && (
              <p className="text-muted-foreground">Expected close: <span className="text-foreground">{asDate(lead.expectedCloseDate)}</span></p>
            )}
            {/* This is the earliest follow-up still to be done, kept in step by
                the Follow-ups tab, which is also what the reminder watches. */}
            {lead.nextFollowupAt && (
              <p className="text-muted-foreground">Next follow-up: <span className="text-foreground">{asMoment(lead.nextFollowupAt)}</span></p>
            )}
            <p className="text-muted-foreground">
              Last call: <span className="text-foreground">{CALL_STATUS_LABEL[lead.lastCallStatus ?? "none"]}</span>
            </p>
            {/* Read-only: both the platform's form and the campaign are written
                when the lead arrives, and the campaign links to that platform's
                campaigns for anyone who may read the Ads module. */}
            <LeadOriginLine lead={lead} />
            <p className="text-muted-foreground">Created: <span className="text-foreground">{asMoment(lead.createdAt)}</span></p>
            <p className="text-muted-foreground">Updated: <span className="text-foreground">{asMoment(lead.updatedAt)}</span></p>
          </div>

          {(lead.address || lead.city || lead.state || lead.country || lead.pincode) && (
            <p className="text-sm text-muted-foreground">
              Address:{" "}
              <span className="text-foreground">
                {[lead.address, lead.city, lead.state, lead.country, lead.pincode].filter(Boolean).join(", ")}
              </span>
            </p>
          )}

          {/* `customFields` is undefined on a lead read from a list page and an
              object on one read on its own, so an empty object really means
              "nothing filled in", not "not loaded". */}
          {lead.customFields && customFields.length > 0 && (
            <div className="grid grid-cols-2 gap-2 text-sm">
              {customFields
                .filter((definition) => definition.active || lead.customFields?.[definition.key] !== undefined)
                .map((definition) => (
                  <p key={definition.id} className="text-muted-foreground">
                    {definition.label}:{" "}
                    <span className="text-foreground">
                      {customValueText(definition, lead.customFields?.[definition.key])}
                    </span>
                  </p>
                ))}
            </div>
          )}

          {lead.description && <p className="text-sm text-muted-foreground">{lead.description}</p>}

          {/* Tags are edited as a set, not one at a time: the API replaces the
              whole list, so a half-finished edit would drop the rest. */}
          {editingTags ? (
            <div className="space-y-2">
              <TagInput value={draftTags} onChange={setDraftTags} />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingTags(false);
                    saveField({ tags: draftTags }, "tags");
                  }}
                >
                  Save tags
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditingTags(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              {lead.tags.map((tag) => (
                <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
              ))}
              {lead.tags.length === 0 && <span className="text-sm text-muted-foreground">No tags</span>}
              {canEditFields && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6"
                  aria-label="Change tags"
                  onClick={() => {
                    setDraftTags(lead.tags);
                    setEditingTags(true);
                  }}
                >
                  {inlineSavingField === "tags" ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Pencil className="h-3 w-3" />
                  )}
                </Button>
              )}
            </div>
          )}

          {/* LD-D1's linked invoices. Shown only when this lead became a client
              and the organization has Billing; otherwise there is no section at
              all, rather than an empty heading. */}
          {billing && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Invoices</p>
                {clientHref ? (
                  <a
                    href={clientHref(billing.client.id)}
                    className="text-sm text-primary hover:underline"
                  >
                    {billing.client.companyName || "View client"}
                  </a>
                ) : (
                  <span className="text-sm text-muted-foreground">{billing.client.companyName}</span>
                )}
              </div>

              {billing.invoicesAvailable ? (
                billing.invoices.length > 0 ? (
                  <>
                    <ul className="space-y-1">
                      {billing.invoices.map((invoice) => (
                        <li key={invoice.id} className="flex items-center justify-between gap-2 text-sm">
                          <span className="flex min-w-0 items-center gap-1">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            {/* An unnumbered draft reads as a draft, not as a
                                database id nobody recognises. */}
                            {invoiceHref ? (
                              <a href={invoiceHref(invoice.id)} className="truncate text-primary hover:underline">
                                {invoice.number ?? "Draft invoice"}
                              </a>
                            ) : (
                              <span className="truncate">{invoice.number ?? "Draft invoice"}</span>
                            )}
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            {invoice.status && (
                              <InvoiceStatusBadge status={invoice.status as InvoiceStatus} />
                            )}
                            {typeof invoice.totalMinor === "number" && (
                              <span className="tabular-nums text-foreground">
                                {formatMinor(invoice.totalMinor, invoice.currency || "INR")}
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {/* What is still owed, over all of this client's invoices —
                        the list above is capped, so the figure is not a sum of it. */}
                    {typeof billing.totals?.outstandingMinor === "number" && (
                      <p className="text-sm text-muted-foreground">
                        {billing.totals.outstandingMinor > 0
                          ? `${formatMinor(billing.totals.outstandingMinor, billing.totals.currency || "INR")} still owed across ${
                              billing.totals.invoiceCount === 1 ? "1 invoice" : `${billing.totals.invoiceCount} invoices`
                            }.`
                          : "Everything invoiced has been paid."}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">This client has not been invoiced yet.</p>
                )
              ) : (
                // The API's own wording for whatever is not available, rather
                // than a sentence reworded here that could go stale.
                <p className="text-sm text-muted-foreground">
                  {billing.messages[0] ?? "Invoices for this client cannot be listed right now."}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {onEdit && (
              <Button size="sm" variant="outline" onClick={() => onEdit(lead)}>
                <Pencil className="h-3.5 w-3.5" /> Edit Lead
              </Button>
            )}

            {onConvert &&
              (lead.convertedContactId ? (
                <Button size="sm" variant="ghost" disabled>
                  <UserCheck className="h-3.5 w-3.5" /> Already a contact
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => onConvert(lead)}>
                  <UserCheck className="h-3.5 w-3.5" /> Convert to Contact
                </Button>
              ))}

            {/* LD-A7. Separate from "Convert to Contact" above: a contact is a
                person in the CRM, a client is who an invoice is addressed to,
                and a lead can become both. */}
            {onConvertToClient && !billing && (
              <Button
                size="sm"
                variant="secondary"
                disabled={convertingToClient}
                onClick={() => onConvertToClient(lead)}
              >
                {convertingToClient ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Building className="h-3.5 w-3.5" />
                )}
                {convertingToClient ? "Creating client..." : "Convert to client"}
              </Button>
            )}
          </div>

          <Tabs defaultValue="timeline">
            <TabsList className="w-full">
              <TabsTrigger value="timeline" className="flex-1">Timeline</TabsTrigger>
              <TabsTrigger value="followups" className="flex-1">Follow-ups</TabsTrigger>
              <TabsTrigger value="notes" className="flex-1">Notes</TabsTrigger>
              {attachments && <TabsTrigger value="attachments" className="flex-1">Files</TabsTrigger>}
            </TabsList>

            <TabsContent value="timeline" className="space-y-3">
              {onAddActivity && (
                <div className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex gap-2">
                    <Select value={activityType} onValueChange={(v) => setActivityType(v as LeadActivityType)}>
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACTIVITY_TYPES.map((type) => (
                          <SelectItem key={type} value={type} className="capitalize">{type}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      value={activitySubject}
                      onChange={(e) => setActivitySubject(e.target.value)}
                      placeholder="Subject"
                      className="flex-1"
                    />
                  </div>
                  {/* Logging a call is also how the lead's last call status is
                      set, which is what colours its call indicator. */}
                  {activityType === "call" && (
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-foreground">How did it go?</span>
                      <Select value={callStatus} onValueChange={(v) => setCallStatus(v as LeadCallStatus)}>
                        <SelectTrigger className="w-44">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CALL_OUTCOMES.map((outcome) => (
                            <SelectItem key={outcome} value={outcome}>
                              {CALL_STATUS_LABEL[outcome]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <Textarea
                    value={activityDescription}
                    onChange={(e) => setActivityDescription(e.target.value)}
                    placeholder="Details (optional)"
                    rows={2}
                  />
                  <Button size="sm" onClick={handleLogActivity} disabled={!activitySubject.trim()}>
                    Log Activity
                  </Button>
                </div>
              )}

              <ul className="space-y-3">
                {timeline.map((entry) => {
                  const Icon = TIMELINE_ICON[entry.kind];
                  return (
                    <li key={entry.id} className="flex gap-2 border-l-2 border-border pl-3">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{TIMELINE_KIND_LABEL[entry.kind]}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(entry.at), { addSuffix: true })}
                          </span>
                        </div>
                        <p className="text-sm font-medium">{entry.title}</p>
                        {entry.detail && <p className="text-sm text-muted-foreground">{entry.detail}</p>}
                      </div>
                    </li>
                  );
                })}
                {timeline.length === 0 && (
                  <p className="text-sm text-muted-foreground">Nothing has happened on this lead yet.</p>
                )}
              </ul>
            </TabsContent>

            <TabsContent value="followups">
              <LeadFollowups
                key={lead.id}
                leadId={lead.id}
                owners={owners}
                leadOwnerId={lead.assignedTo}
                canManage={followups?.canManage === true}
                onChanged={followups?.onChanged}
              />
            </TabsContent>

            <TabsContent value="notes" className="space-y-3">
              {onAddNote && (
                <div className="space-y-2 rounded-md border border-border p-3">
                  <Textarea
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder="Write a note..."
                    rows={2}
                  />
                  <Button size="sm" onClick={handleAddNote} disabled={!draftNote.trim()}>
                    Add Note
                  </Button>
                </div>
              )}

              <ul className="space-y-3">
                {sortedNotes.map((note) => (
                  <li key={note.id} className="rounded-md border border-border p-2">
                    {editingNoteId === note.id ? (
                      <div className="space-y-2">
                        <Textarea
                          value={editingNoteText}
                          onChange={(e) => setEditingNoteText(e.target.value)}
                          rows={2}
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => {
                              onUpdateNote?.(note.id, editingNoteText.trim());
                              setEditingNoteId(null);
                            }}
                            disabled={!editingNoteText.trim()}
                          >
                            Save
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingNoteId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm">{note.note}</p>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(note.updatedAt), { addSuffix: true })}
                          </span>
                          <div className="flex gap-1">
                            {onUpdateNote && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6"
                                aria-label="Edit note"
                                onClick={() => {
                                  setEditingNoteId(note.id);
                                  setEditingNoteText(note.note);
                                }}
                              >
                                <Pencil className="h-3 w-3" />
                              </Button>
                            )}
                            {onDeleteNote && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6"
                                aria-label="Delete note"
                                onClick={() => onDeleteNote(note.id)}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </li>
                ))}
                {sortedNotes.length === 0 && (
                  <p className="text-sm text-muted-foreground">No notes yet.</p>
                )}
              </ul>
            </TabsContent>

            {attachments && (
              <TabsContent value="attachments">
                <LeadAttachments
                  key={lead.id}
                  leadId={lead.id}
                  owners={owners}
                  canUpload={attachments.canUpload}
                  canDelete={attachments.canDelete}
                />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
