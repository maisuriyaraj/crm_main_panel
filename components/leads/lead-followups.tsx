"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  AlarmClock,
  CalendarClock,
  Check,
  Loader2,
  Pencil,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToCreateLeadFollowup,
  reqToDeleteLeadFollowup,
  reqToGetLeadFollowups,
  reqToUpdateLeadFollowup,
} from "@/lib/store/slices/leadFollowupsSlice";
import {
  FOLLOWUP_STATUS_LABEL,
  FOLLOWUP_TYPES,
  FOLLOWUP_TYPE_LABEL,
  countFollowups,
  describeFollowupError,
  isDueToday,
  isOverdue,
  isoToLocalInput,
  localInputToIso,
  sortFollowups,
  type FollowupPayload,
  type FollowupType,
  type LeadFollowup,
} from "@/lib/leads/followups";
import { resolveOwnerName, type LeadOwner } from "@/lib/leads/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

interface LeadFollowupsProps {
  leadId: string;
  owners: LeadOwner[];
  // The lead's own owner, so a new task defaults to whoever holds the lead,
  // which is what the API would have chosen anyway.
  leadOwnerId?: string;
  canManage: boolean;
  // Told whenever a task changes, because closing or moving one also changes the
  // lead's "next follow-up" and its timeline.
  onChanged?: () => void;
}

const NO_TYPE = "none";
const DATE_TIME = "dd MMM yyyy, HH:mm";

// A task's own line: when, what kind, who, and the remark under it.
const whenText = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : format(date, DATE_TIME);
};

export function LeadFollowups({ leadId, owners, leadOwnerId, canManage, onChanged }: LeadFollowupsProps) {
  const dispatch = useAppDispatch();
  const { items, isLoading, error, leadId: loadedLeadId } = useAppSelector((state) => state.leadFollowups);

  const [showForm, setShowForm] = React.useState(false);
  const [draftWhen, setDraftWhen] = React.useState("");
  const [draftType, setDraftType] = React.useState<string>("call");
  const [draftOwner, setDraftOwner] = React.useState<string>("");
  const [draftRemarks, setDraftRemarks] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editWhen, setEditWhen] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<LeadFollowup | null>(null);

  const load = React.useCallback(() => {
    dispatch(reqToGetLeadFollowups({ data: { leadId } }));
  }, [dispatch, leadId]);

  React.useEffect(() => {
    load();
  }, [load]);

  // Another lead's tasks must never show under this one, even if its answer
  // arrives late.
  const rows = loadedLeadId === leadId ? items : [];
  const sorted = sortFollowups(rows);
  const counts = countFollowups(rows);

  const resetForm = () => {
    setDraftWhen("");
    setDraftType("call");
    setDraftOwner("");
    setDraftRemarks("");
  };

  const failed = (fallback: string) => (cause: unknown) => {
    notify(describeFollowupError(cause, fallback), { type: "error" });
  };

  const handleAdd = () => {
    const iso = localInputToIso(draftWhen);
    if (!iso) {
      notify("Pick the date and time this follow-up is due.", { type: "error" });
      return;
    }
    setSaving(true);
    dispatch(
      reqToCreateLeadFollowup({
        data: {
          leadId,
          payload: {
            followup_date: iso,
            followup_type: draftType === NO_TYPE ? null : (draftType as FollowupType),
            remarks: draftRemarks.trim() || null,
            // Left out, the API gives it to the lead's owner; naming it only
            // when the member picked somebody keeps those two the same rule.
            ...(draftOwner ? { assigned_to: draftOwner } : {}),
          },
        },
        onSuccess: () => {
          setSaving(false);
          setShowForm(false);
          resetForm();
          notify("Follow-up added.", { type: "success" });
          onChanged?.();
        },
        onFailure: (err: unknown) => {
          setSaving(false);
          failed("The follow-up could not be added.")(err);
        },
      }),
    );
  };

  const patch = (followup: LeadFollowup, payload: FollowupPayload, fallback: string, done?: () => void) => {
    setBusyId(followup.id);
    dispatch(
      reqToUpdateLeadFollowup({
        data: { leadId, followupId: followup.id, payload },
        onSuccess: () => {
          setBusyId(null);
          done?.();
          onChanged?.();
        },
        onFailure: (err: unknown) => {
          setBusyId(null);
          // The list is read again, so what is on screen comes from the server
          // rather than from a guess kept here.
          load();
          failed(fallback)(err);
        },
      }),
    );
  };

  const handleReschedule = (followup: LeadFollowup) => {
    const iso = localInputToIso(editWhen);
    if (!iso) {
      notify("Pick the new date and time.", { type: "error" });
      return;
    }
    patch(followup, { followup_date: iso }, "The follow-up could not be moved.", () => setEditingId(null));
  };

  const handleDelete = () => {
    const followup = confirmDelete;
    if (!followup) return;
    setConfirmDelete(null);
    setBusyId(followup.id);
    dispatch(
      reqToDeleteLeadFollowup({
        data: { leadId, followupId: followup.id },
        onSuccess: () => {
          setBusyId(null);
          notify("Follow-up deleted.", { type: "success" });
          onChanged?.();
        },
        onFailure: (err: unknown) => {
          setBusyId(null);
          load();
          failed("The follow-up could not be deleted.")(err);
        },
      }),
    );
  };

  return (
    <div className="space-y-3">
      {canManage && !showForm && (
        <Button size="sm" variant="outline" onClick={() => setShowForm(true)}>
          <CalendarClock className="h-3.5 w-3.5" /> Add follow-up
        </Button>
      )}

      {canManage && showForm && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <div className="flex flex-wrap gap-2">
            <Input
              type="datetime-local"
              value={draftWhen}
              onChange={(e) => setDraftWhen(e.target.value)}
              aria-label="Due date and time"
              className="flex-1"
            />
            <Select value={draftType} onValueChange={setDraftType}>
              <SelectTrigger className="w-32" aria-label="Follow-up type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FOLLOWUP_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>{FOLLOWUP_TYPE_LABEL[type]}</SelectItem>
                ))}
                <SelectItem value={NO_TYPE}>No type</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Select value={draftOwner || leadOwnerId || ""} onValueChange={setDraftOwner}>
            <SelectTrigger aria-label="Who it is for">
              <SelectValue placeholder="Whoever owns the lead" />
            </SelectTrigger>
            <SelectContent>
              {owners.map((owner) => (
                <SelectItem key={owner.id} value={owner.id}>{owner.fullName}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Textarea
            value={draftRemarks}
            onChange={(e) => setDraftRemarks(e.target.value)}
            placeholder="What needs doing? (optional)"
            rows={2}
          />

          {/* Saying so here, because a member otherwise has no way to know a
              task is what makes the bell remind them. */}
          <p className="text-xs text-muted-foreground">
            The person it is for gets a reminder in their notifications on the day it is due. Marking it done or
            moving it changes what they are reminded about.
          </p>

          <div className="flex gap-2">
            <Button size="sm" onClick={handleAdd} disabled={saving || !draftWhen}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {saving ? "Saving..." : "Add follow-up"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span>{counts.pending} to do</span>
          <span>·</span>
          <span>{counts.completed} done</span>
          {counts.cancelled > 0 && (
            <>
              <span>·</span>
              <span>{counts.cancelled} cancelled</span>
            </>
          )}
        </div>
      )}

      {isLoading && rows.length === 0 && (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {error && !isLoading && (
        <div className="space-y-2 rounded-md border border-destructive/40 p-3">
          <p className="text-sm text-destructive">{error}</p>
          <Button size="sm" variant="outline" onClick={load}>Try again</Button>
        </div>
      )}

      {!isLoading && !error && sorted.length === 0 && (
        <p className="text-sm text-muted-foreground">No follow-ups yet.</p>
      )}

      <ul className="space-y-2">
        {sorted.map((followup) => {
          const overdue = isOverdue(followup);
          const today = isDueToday(followup);
          const closed = followup.status !== "pending";
          const busy = busyId === followup.id;

          return (
            <li
              key={followup.id}
              className={cn(
                "rounded-md border border-border p-3",
                overdue && "border-destructive/50",
                closed && "opacity-70",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                {followup.followupType && (
                  <Badge variant="secondary">{FOLLOWUP_TYPE_LABEL[followup.followupType]}</Badge>
                )}
                <span className={cn("text-sm font-medium", overdue && "text-destructive")}>
                  {whenText(followup.followupDate)}
                </span>
                {overdue && (
                  <Badge variant="destructive" className="gap-1">
                    <AlarmClock className="h-3 w-3" /> Overdue
                  </Badge>
                )}
                {today && !overdue && <Badge variant="default">Due today</Badge>}
                {closed && <Badge variant="outline">{FOLLOWUP_STATUS_LABEL[followup.status]}</Badge>}
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
              </div>

              <p className="mt-1 text-xs text-muted-foreground">
                For {followup.assigneeName ?? resolveOwnerName(owners, followup.assignedTo)}
              </p>

              {followup.remarks && <p className="mt-1 text-sm">{followup.remarks}</p>}

              {editingId === followup.id ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Input
                    type="datetime-local"
                    value={editWhen}
                    onChange={(e) => setEditWhen(e.target.value)}
                    aria-label="New date and time"
                    className="flex-1"
                  />
                  <Button size="sm" onClick={() => handleReschedule(followup)} disabled={busy || !editWhen}>
                    Save
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                canManage && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {followup.status === "pending" ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => patch(followup, { status: "completed" }, "The follow-up could not be marked done.")}
                        >
                          <Check className="h-3.5 w-3.5" /> Mark done
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => {
                            setEditingId(followup.id);
                            setEditWhen(isoToLocalInput(followup.followupDate));
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" /> Reschedule
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => patch(followup, { status: "cancelled" }, "The follow-up could not be cancelled.")}
                        >
                          <X className="h-3.5 w-3.5" /> Cancel it
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => patch(followup, { status: "pending" }, "The follow-up could not be reopened.")}
                      >
                        <Undo2 className="h-3.5 w-3.5" /> Reopen
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      aria-label="Delete follow-up"
                      disabled={busy}
                      onClick={() => setConfirmDelete(followup)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )
              )}
            </li>
          );
        })}
      </ul>

      <AlertDialog open={!!confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this follow-up?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed and nobody will be reminded about it. What has already happened stays on the
              lead&apos;s activity.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
