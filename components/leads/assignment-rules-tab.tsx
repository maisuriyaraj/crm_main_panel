"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { apiErrorCode, apiErrorMessage, apiFieldErrors } from "@/lib/auth/errors";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToCreateAssignmentRule,
  reqToDeleteAssignmentRule,
  reqToGetAssignmentRules,
  reqToReorderAssignmentRules,
  reqToUpdateAssignmentRule,
} from "@/lib/store/slices/leadsSlice";
import { reqToGetMemberOptions } from "@/lib/store/slices/orgUsersSlice";
import { reqToGetTeams } from "@/lib/store/slices/teamsSlice";
import {
  ASSIGNMENT_MODE_LABEL,
  ASSIGNMENT_TARGET_LABEL,
  type AssignmentMode,
  type AssignmentTargetType,
  type LeadAssignmentRule,
} from "@/lib/leads/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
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

// Who a new lead goes to when nobody picked an owner. The rules are tried from
// the top: a rule naming the lead's own source always beats one that matches
// any source, and the first rule with somebody active to hand to wins. That is
// why this screen is a list you can move rows in rather than a set of numbers.

// "Any source" is sent as null, but a Select cannot hold null as a value.
const ANY_SOURCE = "__any__";

const ERROR_WORDS: Record<string, string> = {
  NOT_FOUND: "That rule is no longer there. The list has been refreshed.",
  VALIDATION_FAILED: "Something in the rule is not right. Check the source, the target and the mode.",
  FORBIDDEN: "You do not have permission to change assignment rules.",
};

const plainError = (error: unknown, fallback: string): string => {
  const code = apiErrorCode(error);
  const fields = apiFieldErrors(error);
  if (fields.length) return fields.map((entry) => entry.message).join(" ");
  if (code && ERROR_WORDS[code]) return ERROR_WORDS[code];
  return apiErrorMessage(error, fallback);
};

interface RuleDraft {
  name: string;
  sourceId: string;
  targetType: AssignmentTargetType;
  targetUserId: string;
  targetTeamId: string;
  mode: AssignmentMode;
  isActive: boolean;
}

const emptyDraft: RuleDraft = {
  name: "",
  sourceId: ANY_SOURCE,
  targetType: "user",
  targetUserId: "",
  targetTeamId: "",
  mode: "fixed",
  isActive: true,
};

const draftOf = (rule: LeadAssignmentRule): RuleDraft => ({
  name: rule.name,
  sourceId: rule.sourceId ?? ANY_SOURCE,
  targetType: rule.targetType,
  targetUserId: rule.targetUserId ?? "",
  targetTeamId: rule.targetTeamId ?? "",
  mode: rule.mode,
  isActive: rule.isActive,
});

// What the rule does, in one line, for the list row.
const targetWords = (rule: LeadAssignmentRule): string => {
  if (rule.targetType === "user") return rule.targetUser?.fullName || "A member who is no longer active";
  if (rule.targetType === "team") {
    if (!rule.targetTeam) return "A team that no longer exists";
    const count = rule.targetTeam.memberCount;
    return `${rule.targetTeam.name} (${count} ${count === 1 ? "member" : "members"})`;
  }
  return "Everyone who can see leads";
};

export function AssignmentRulesTab({ onChanged }: { onChanged: () => void }) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const rules = useAppSelector((state) => state.leads.assignmentRules);
  const busy = useAppSelector((state) => state.leads.assignmentRulesLoading);
  const sources = useAppSelector((state) => state.leads.sources);
  const members = useAppSelector((state) => state.orgUsers.memberOptions);
  const teams = useAppSelector((state) => state.teams.teams);

  const canSeeTeams = can("team.view");

  const [editing, setEditing] = useState<LeadAssignmentRule | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<RuleDraft>(emptyDraft);
  const [toRemove, setToRemove] = useState<LeadAssignmentRule | null>(null);
  // The API's refusal, kept on the screen rather than in a toast that goes away
  // before anyone has read which field it was about.
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    dispatch(reqToGetAssignmentRules({ data: null }));
    dispatch(reqToGetMemberOptions({ data: null }));
    if (canSeeTeams) dispatch(reqToGetTeams());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reload = () => {
    dispatch(reqToGetAssignmentRules({ data: null }));
    onChanged();
  };

  const activeSources = useMemo(
    () => sources.filter((source) => source.isActive || rules.some((rule) => rule.sourceId === source.id)),
    [sources, rules],
  );

  const openNew = () => {
    setEditing(null);
    setDraft(emptyDraft);
    setProblem(null);
    setFormOpen(true);
  };

  const openEdit = (rule: LeadAssignmentRule) => {
    setEditing(rule);
    setDraft(draftOf(rule));
    setProblem(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setProblem(null);
  };

  // A rule naming one person can only ever hand leads to that person, so the
  // mode follows the target instead of being asked for twice.
  const setTargetType = (next: AssignmentTargetType) =>
    setDraft((current) => ({
      ...current,
      targetType: next,
      mode: next === "user" ? "fixed" : current.mode === "fixed" ? "round_robin" : current.mode,
    }));

  const save = () => {
    const name = draft.name.trim();
    if (!name) {
      setProblem("Give the rule a name, so the list says what it is for.");
      return;
    }
    if (draft.targetType === "user" && !draft.targetUserId) {
      setProblem("Pick the person this rule hands leads to.");
      return;
    }
    if (draft.targetType === "team" && !draft.targetTeamId) {
      setProblem("Pick the team this rule hands leads to.");
      return;
    }

    const body = {
      name,
      source_id: draft.sourceId === ANY_SOURCE ? null : draft.sourceId,
      target_type: draft.targetType,
      target_user_id: draft.targetType === "user" ? draft.targetUserId : null,
      target_team_id: draft.targetType === "team" ? draft.targetTeamId : null,
      assignment_mode: draft.targetType === "user" ? "fixed" : draft.mode,
      is_active: draft.isActive,
    };

    const onFailure = (error: unknown) =>
      setProblem(plainError(error, "Couldn't save this rule. Please try again."));

    if (editing) {
      dispatch(
        reqToUpdateAssignmentRule({
          data: { id: editing.id, ...body },
          onSuccess: () => {
            notify(`${name} saved.`, { type: "success" });
            closeForm();
            reload();
          },
          onFailure,
        }),
      );
      return;
    }

    dispatch(
      reqToCreateAssignmentRule({
        data: body,
        onSuccess: () => {
          notify(`${name} added.`, { type: "success" });
          closeForm();
          reload();
        },
        onFailure,
      }),
    );
  };

  const setActive = (rule: LeadAssignmentRule, isActive: boolean) => {
    dispatch(
      reqToUpdateAssignmentRule({
        data: { id: rule.id, is_active: isActive },
        onSuccess: reload,
        onFailure: (error: unknown) => setProblem(plainError(error, "Couldn't change this rule. Please try again.")),
      }),
    );
  };

  // Moving a row sends the whole order back, which is what the API takes.
  const move = (index: number, direction: -1 | 1) => {
    const next = [...rules];
    const swapWith = index + direction;
    if (swapWith < 0 || swapWith >= next.length) return;
    [next[index], next[swapWith]] = [next[swapWith], next[index]];

    dispatch(
      reqToReorderAssignmentRules({
        data: { ids: next.map((rule) => rule.id) },
        onSuccess: onChanged,
        onFailure: (error: unknown) => {
          setProblem(plainError(error, "Couldn't change the order. Please try again."));
          reload();
        },
      }),
    );
  };

  const remove = (rule: LeadAssignmentRule) => {
    dispatch(
      reqToDeleteAssignmentRule({
        data: { id: rule.id },
        onSuccess: () => {
          setToRemove(null);
          notify(`${rule.name} removed.`, { type: "success" });
          reload();
        },
        onFailure: (error: unknown) => {
          setToRemove(null);
          setProblem(plainError(error, "Couldn't remove this rule. Please try again."));
          reload();
        },
      }),
    );
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        When a lead arrives with no owner — typed in, imported, or sent by one of your integrations — these rules
        decide who gets it. They are tried from the top, and a rule that names the lead&apos;s own source is always
        tried before one that matches any source. The first rule with an active member to hand to wins.
      </p>

      <div className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">A rule beats &ldquo;assigned to me&rdquo;</p>
        <p>
          If you only see your own leads, a lead you create without picking an owner normally becomes yours. A matching
          rule here wins instead, because somebody set it up on purpose — so a lead you create can go to the person or
          team the rule names, and then you may no longer see it. An owner you pick yourself is never overridden.
        </p>
      </div>

      {problem && (
        <div className="rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm">
          <p>{problem}</p>
          <Button variant="ghost" size="sm" className="mt-1 px-0" onClick={() => setProblem(null)}>
            Got it
          </Button>
        </div>
      )}

      {!formOpen && (
        <Button onClick={openNew} disabled={busy}>
          <Plus className="h-4 w-4" /> Add rule
        </Button>
      )}

      {formOpen && (
        <div className="space-y-3 rounded-md border border-border p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="rule-name">Name</Label>
              <Input
                id="rule-name"
                value={draft.name}
                onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                placeholder="Website leads to the inside team"
              />
            </div>

            <div className="space-y-1">
              <Label>Source</Label>
              <Select
                value={draft.sourceId}
                onValueChange={(next) => setDraft((current) => ({ ...current, sourceId: next }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_SOURCE}>Any source (catch-all)</SelectItem>
                  {activeSources.map((source) => (
                    <SelectItem key={source.id} value={source.id}>
                      {source.name}
                      {source.isActive ? "" : " (switched off)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Give the lead to</Label>
              <Select value={draft.targetType} onValueChange={(next) => setTargetType(next as AssignmentTargetType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">{ASSIGNMENT_TARGET_LABEL.user}</SelectItem>
                  <SelectItem value="team" disabled={!canSeeTeams}>{ASSIGNMENT_TARGET_LABEL.team}</SelectItem>
                  <SelectItem value="all_members">{ASSIGNMENT_TARGET_LABEL.all_members}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {draft.targetType === "user" && (
              <div className="space-y-1">
                <Label>Person</Label>
                <Select
                  value={draft.targetUserId}
                  onValueChange={(next) => setDraft((current) => ({ ...current, targetUserId: next }))}
                >
                  <SelectTrigger><SelectValue placeholder="Pick a member" /></SelectTrigger>
                  <SelectContent>
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>{member.fullName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {draft.targetType === "team" && (
              <div className="space-y-1">
                <Label>Team</Label>
                <Select
                  value={draft.targetTeamId}
                  onValueChange={(next) => setDraft((current) => ({ ...current, targetTeamId: next }))}
                >
                  <SelectTrigger><SelectValue placeholder="Pick a team" /></SelectTrigger>
                  <SelectContent>
                    {teams.map((team) => (
                      <SelectItem key={team.id} value={team.id}>
                        {team.name} ({team.memberCount} {team.memberCount === 1 ? "member" : "members"})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {teams.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    No teams yet. Create one in Settings &rsaquo; Team first.
                  </p>
                )}
              </div>
            )}

            {draft.targetType !== "user" && (
              <div className="space-y-1">
                <Label>How</Label>
                <Select
                  value={draft.mode}
                  onValueChange={(next) => setDraft((current) => ({ ...current, mode: next as AssignmentMode }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="round_robin">{ASSIGNMENT_MODE_LABEL.round_robin}</SelectItem>
                    <SelectItem value="fixed">{ASSIGNMENT_MODE_LABEL.fixed}</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  In turn shares new leads out one after another. Always the same person sends them all to the first
                  member of the group.
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-6">
              <Switch
                id="rule-active"
                checked={draft.isActive}
                onCheckedChange={(checked) => setDraft((current) => ({ ...current, isActive: checked }))}
              />
              <Label htmlFor="rule-active" className="font-normal">On</Label>
            </div>
          </div>

          <div className="flex gap-2">
            <Button onClick={save} disabled={busy}>{editing ? "Save rule" : "Add rule"}</Button>
            <Button variant="ghost" onClick={closeForm}>Cancel</Button>
          </div>
        </div>
      )}

      <ul className="divide-y divide-border rounded-md border border-border">
        {rules.map((rule, index) => (
          <li key={rule.id} className="space-y-1 p-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">{index + 1}</span>
              <span className="text-sm font-medium">{rule.name}</span>
              <Badge variant={rule.source ? "secondary" : "outline"} className="text-xs">
                {rule.source ? rule.source.name : "Any source"}
              </Badge>
              <Badge variant="outline" className="text-xs">
                {rule.targetType === "user" ? "Fixed" : ASSIGNMENT_MODE_LABEL[rule.mode]}
              </Badge>
              {!rule.isActive && <Badge variant="outline" className="text-xs">Off</Badge>}

              <div className="ml-auto flex items-center gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label={`Move ${rule.name} up`}
                  disabled={index === 0 || busy}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label={`Move ${rule.name} down`}
                  disabled={index === rules.length - 1 || busy}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Switch
                  checked={rule.isActive}
                  onCheckedChange={(checked) => setActive(rule, checked)}
                  aria-label={`Use ${rule.name} on new leads`}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label={`Edit ${rule.name}`}
                  onClick={() => openEdit(rule)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label={`Remove ${rule.name}`}
                  onClick={() => setToRemove(rule)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Goes to: {targetWords(rule)}</p>
          </li>
        ))}
        {rules.length === 0 && (
          <li className="p-3 text-sm text-muted-foreground">
            No rules yet. Without one, a new lead with no owner stays unassigned — unless you only see your own leads,
            in which case it becomes yours.
          </li>
        )}
      </ul>

      <AlertDialog open={!!toRemove} onOpenChange={(next) => !next && setToRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {toRemove?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              New leads will stop being handed out by this rule. Leads it has already given to somebody keep their
              owner. To stop it for a while instead, switch it off.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => toRemove && remove(toRemove)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
