"use client";

import { useState } from "react";
import { BellRing, Plus, Trash2 } from "lucide-react";

import { apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToCreateReminderRule,
  reqToDeleteReminderRule,
  reqToUpdateReminderRule,
  type ReminderKind,
  type ReminderRule,
} from "@/lib/store/slices/billingSettingsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

// SRS 7.5 (BI-P5). When this organization chases an invoice nobody has paid.
//
// The schedule belongs to the organization rather than to any one invoice, which is why
// it is edited here. What actually went out for a given invoice is shown on that
// invoice's own page.

const KIND_LABELS: Record<ReminderKind, string> = {
  before_due: "Before the due date",
  on_due: "On the due date",
  after_due: "After the due date",
};

// The moments a tenant is most likely to want, so adding one is a click rather than a
// form. The first three are the SRS's own example, which is what a new organization is
// given to begin with.
const SUGGESTIONS: Array<{ kind: ReminderKind; offsetDays: number; label: string }> = [
  { kind: "before_due", offsetDays: 3, label: "3 days before" },
  { kind: "on_due", offsetDays: 0, label: "On the due date" },
  { kind: "after_due", offsetDays: 7, label: "7 days after" },
  { kind: "before_due", offsetDays: 7, label: "7 days before" },
  { kind: "after_due", offsetDays: 14, label: "14 days after" },
  { kind: "after_due", offsetDays: 30, label: "30 days after" },
];

export function InvoiceRemindersTab({ canManage }: { canManage: boolean }) {
  const dispatch = useAppDispatch();
  const { reminderRules, smsSupported, isSaving } = useAppSelector((state) => state.billingSettings);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<ReminderKind>("after_due");
  const [days, setDays] = useState("7");

  // Which moments already exist, so a suggestion that would clash is offered as
  // "added" rather than as a button that fails.
  const taken = new Set(reminderRules.map((rule) => rule.moment));
  const momentOf = (ruleKind: ReminderKind, offsetDays: number) =>
    `${ruleKind}:${ruleKind === "on_due" ? 0 : offsetDays}`;

  const sorted = [...reminderRules].sort((a, b) => {
    // Ordered the way the schedule actually runs: before the due date, then the day
    // itself, then after. A list ordered by id would read as noise.
    const weight = (rule: ReminderRule) =>
      rule.kind === "before_due" ? -rule.offsetDays : rule.kind === "on_due" ? 0 : rule.offsetDays;
    return weight(a) - weight(b);
  });

  const anyActive = reminderRules.some((rule) => rule.active && rule.deliverable);

  const add = async (ruleKind: ReminderKind, offsetDays: number) => {
    setError(null);
    const action = await dispatch(
      reqToCreateReminderRule({
        data: { kind: ruleKind, offset_days: ruleKind === "on_due" ? 0 : offsetDays, channel: "email", active: true },
        onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't add that reminder.")),
      })
    );
    if (reqToCreateReminderRule.fulfilled.match(action)) {
      notify("Reminder added.", { type: "success" });
      setAdding(false);
    }
  };

  const addTyped = async () => {
    const parsed = Number(days);
    if (kind !== "on_due" && (!Number.isInteger(parsed) || parsed < 1)) {
      setError("Enter a whole number of days, at least 1.");
      return;
    }
    await add(kind, parsed);
  };

  return (
    <div className="space-y-6">
      <Alert>
        <AlertTitle>How chasing works</AlertTitle>
        <AlertDescription>
          Once a day OrbitOps looks at every invoice you have sent that is still unpaid, and emails the client for
          each moment below that falls on that day — in your own wording from the Invoice emails tab, with the invoice
          attached. A client is emailed once per moment per invoice, so nobody is chased twice for the same thing.
          An invoice that has been paid, voided or settled by a credit note is never chased.
        </AlertDescription>
      </Alert>

      {!anyActive && reminderRules.length > 0 && (
        <Alert>
          <AlertTitle>Nothing is being chased</AlertTitle>
          <AlertDescription>
            Every reminder below is switched off, so no client is emailed about an unpaid invoice. Switch one on, or
            leave it as it is if you would rather chase people yourself.
          </AlertDescription>
        </Alert>
      )}

      {reminderRules.length === 0 && (
        <Alert>
          <AlertTitle>No reminders set</AlertTitle>
          <AlertDescription>
            No client is emailed about an unpaid invoice. Add a moment below to start chasing automatically.
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t save</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <BellRing className="size-5 text-primary" aria-hidden /> Your reminder schedule
          </CardTitle>
          <CardDescription>
            Counted from each invoice&apos;s own due date, in your organization&apos;s time zone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {sorted.map((rule) => (
                <ReminderRow key={rule.id} rule={rule} canManage={canManage} onError={setError} />
              ))}
            </ul>
          )}

          {canManage && (
            <>
              <Separator />
              {!adding ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">Add a moment:</p>
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTIONS.map((suggestion) => {
                      const already = taken.has(momentOf(suggestion.kind, suggestion.offsetDays));
                      return (
                        <Button
                          key={suggestion.label}
                          variant="outline"
                          size="sm"
                          disabled={already || isSaving}
                          onClick={() => add(suggestion.kind, suggestion.offsetDays)}
                        >
                          {already ? `${suggestion.label} — added` : suggestion.label}
                        </Button>
                      );
                    })}
                    <Button variant="ghost" size="sm" disabled={isSaving} onClick={() => setAdding(true)}>
                      <Plus className="size-4" aria-hidden /> Another moment
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 rounded-lg border p-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="reminder-kind">When</Label>
                      <Select value={kind} onValueChange={(value) => setKind(value as ReminderKind)}>
                        <SelectTrigger id="reminder-kind">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(KIND_LABELS) as ReminderKind[]).map((value) => (
                            <SelectItem key={value} value={value}>
                              {KIND_LABELS[value]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {/* Hidden for "on the due date", where a number of days would mean
                        nothing — and where 0 days before is the same moment said twice. */}
                    {kind !== "on_due" && (
                      <div className="space-y-2">
                        <Label htmlFor="reminder-days">How many days</Label>
                        <Input
                          id="reminder-days"
                          inputMode="numeric"
                          value={days}
                          disabled={isSaving}
                          onChange={(event) => setDays(event.target.value.replace(/[^0-9]/g, ""))}
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="outline" onClick={() => setAdding(false)} disabled={isSaving}>
                      Cancel
                    </Button>
                    <Button onClick={addTyped} disabled={isSaving}>
                      {isSaving ? "Adding…" : "Add reminder"}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Said once, at the bottom, rather than on every SMS rule: a tenant should hear
          plainly why a text reminder is not going out, and what to do about it, rather
          than discover it from a reminder that never arrives. */}
      {!smsSupported && (
        <Alert>
          <AlertTitle>Email only, until you add an SMS account</AlertTitle>
          <AlertDescription>
            Text reminders need your own SMS account details, which you add in the SMS tab. Until then reminders go
            out by email and any text rule here is skipped — nothing you set now will need redoing.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function ReminderRow({
  rule,
  canManage,
  onError,
}: {
  rule: ReminderRule;
  canManage: boolean;
  onError: (message: string | null) => void;
}) {
  const dispatch = useAppDispatch();
  const { isSaving } = useAppSelector((state) => state.billingSettings);
  const [removing, setRemoving] = useState(false);

  const toggle = async (checked: boolean) => {
    onError(null);
    const action = await dispatch(
      reqToUpdateReminderRule({
        data: { id: rule.id, active: checked },
        onFailure: (failure) => onError(apiErrorMessage(failure, "Couldn't change that reminder.")),
      })
    );
    if (reqToUpdateReminderRule.fulfilled.match(action)) {
      notify(checked ? "Reminder switched on." : "Reminder switched off.", { type: "success" });
    }
  };

  const remove = async () => {
    onError(null);
    const action = await dispatch(
      reqToDeleteReminderRule({
        data: { id: rule.id },
        onFailure: (failure) => onError(apiErrorMessage(failure, "Couldn't remove that reminder.")),
      })
    );
    if (reqToDeleteReminderRule.fulfilled.match(action)) {
      notify("Reminder removed.", { type: "success" });
    }
    setRemoving(false);
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          {rule.description}
          {rule.channel === "sms" && <Badge variant="outline">Text message</Badge>}
          {!rule.deliverable && <Badge variant="secondary">Not sent yet</Badge>}
        </p>
        {!rule.deliverable && rule.notDeliverableReason && (
          <p className="mt-1 text-xs text-muted-foreground">{rule.notDeliverableReason}</p>
        )}
      </div>

      <div className="flex items-center gap-3">
        <Switch
          checked={rule.active}
          disabled={!canManage || isSaving}
          aria-label={rule.active ? "Switch this reminder off" : "Switch this reminder on"}
          onCheckedChange={toggle}
        />
        {canManage && (
          <Button variant="ghost" size="sm" disabled={isSaving} onClick={() => setRemoving(true)}>
            <Trash2 className="size-4" aria-hidden />
            <span className="sr-only">Remove this reminder</span>
          </Button>
        )}
      </div>

      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this reminder?</AlertDialogTitle>
            <AlertDialogDescription>
              No client will be emailed {rule.description.toLowerCase()} any more. Reminders already sent stay on each
              invoice&apos;s record. You can add this moment back at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
