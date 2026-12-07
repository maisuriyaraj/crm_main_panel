"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  OPERATOR_LABEL,
  countConditions,
  isGroup,
  newCondition,
  newGroup,
  treeToApi,
  valueSlots,
  type FilterCondition,
  type FilterFieldCatalog,
  type FilterFieldOption,
  type FilterGroup,
  type FilterNode,
  type FilterOperator,
} from "@/lib/leads/advanced-filter";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// The advanced filter builder (LD-F3): a condition tree of fields, operators and
// values, with AND/OR groups nested inside each other.
//
// The field list, the operators each field allows and a choice list's options
// all come from the API, so this dialog can only ever build something the server
// accepts. The value control follows the field's type — a date field gets a date
// input, a choice list gets its own options, a yes/no field gets a checkbox — so
// a value of the wrong kind cannot be typed in the first place.

// A value picker filled from one of the screen's own lists, because the API
// describes a reference field by what it points at, not by its rows.
// The API names a reference field by what it points at, with `_id` dropped, so
// each key here has to be that name: `ad_campaign_id` arrives as `ad_campaign`.
export interface ReferenceOptions {
  status: { id: string; name: string }[];
  pipeline: { id: string; name: string }[];
  source: { id: string; name: string }[];
  channel: { id: string; name: string }[];
  assigned_to: { id: string; name: string }[];
  // Filtering leads by the ad campaign they came from. The Leads screen holds no
  // campaign list of its own, so these are fetched when this dialog opens —
  // without them the Campaign field would offer nothing to choose.
  ad_campaign: { id: string; name: string }[];
}

interface AdvancedFilterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: FilterFieldCatalog | null;
  references: ReferenceOptions;
  // The tree currently applied, or null when no advanced filter is on.
  value: FilterGroup | null;
  onApply: (tree: FilterGroup | null) => void;
}

const CUSTOM_PREFIX = "custom_fields.";

// Which input a value needs. A reference field is a dropdown of the screen's own
// list; a fixed choice list is a dropdown of the API's values.
const ValueInput = ({
  field,
  slot,
  value,
  references,
  onChange,
}: {
  field: FilterFieldOption | undefined;
  slot: 0 | 1;
  value: string;
  references: ReferenceOptions;
  onChange: (next: string) => void;
}) => {
  if (!field) return null;

  if (field.values?.length) {
    return (
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-44" aria-label={`${field.label} value`}>
          <SelectValue placeholder="Pick one" />
        </SelectTrigger>
        <SelectContent>
          {field.values.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (field.reference) {
    const options = references[field.reference as keyof ReferenceOptions] ?? [];
    return (
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-44" aria-label={`${field.label} value`}>
          <SelectValue placeholder="Pick one" />
        </SelectTrigger>
        <SelectContent>
          {options.length === 0 ? (
            <SelectItem value="none" disabled>
              Nothing to choose
            </SelectItem>
          ) : (
            options.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.name}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    );
  }

  if (field.type === "boolean") {
    return (
      <label className="flex h-9 items-center gap-2 text-sm">
        <Checkbox checked={value === "true"} onCheckedChange={(checked) => onChange(checked === true ? "true" : "false")} />
        {value === "true" ? "Yes" : "No"}
      </label>
    );
  }

  const inputType = field.type === "number" ? "number" : field.type === "date" || field.type === "datetime" ? "date" : "text";

  return (
    <Input
      type={inputType}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={slot === 0 ? "Value" : "and"}
      className="h-9 w-44"
      aria-label={`${field.label} value`}
    />
  );
};

// One leaf row: field, operator, and whatever value the operator needs.
const ConditionRow = ({
  condition,
  catalog,
  references,
  onChange,
  onRemove,
  canRemove,
}: {
  condition: FilterCondition;
  catalog: FilterFieldCatalog;
  references: ReferenceOptions;
  onChange: (next: FilterCondition) => void;
  onRemove: () => void;
  canRemove: boolean;
}) => {
  const field = catalog.fields.find((candidate) => candidate.field === condition.field);
  const slots = valueSlots(condition.op);
  const pair = Array.isArray(condition.value) ? condition.value.map(String) : ["", ""];
  const single = Array.isArray(condition.value) ? "" : condition.value === null || condition.value === undefined ? "" : String(condition.value);

  // Changing field can leave an operator the new field does not allow, so the
  // first operator it does allow is picked and the value is dropped: a date kept
  // in a text field would be refused on Apply.
  const changeField = (nextField: string) => {
    const next = catalog.fields.find((candidate) => candidate.field === nextField);
    const op = next && next.operators.includes(condition.op) ? condition.op : (next?.operators[0] ?? "is");
    onChange({ ...condition, field: nextField, op: op as FilterOperator, value: valueSlots(op as FilterOperator) === 2 ? ["", ""] : "" });
  };

  const changeOp = (nextOp: string) => {
    const op = nextOp as FilterOperator;
    onChange({ ...condition, op, value: valueSlots(op) === 2 ? ["", ""] : valueSlots(op) === 0 ? null : single });
  };

  // The tenant's own fields sit in their own group, so a long list stays
  // readable and it is obvious which fields this organization added.
  const own = catalog.fields.filter((candidate) => !candidate.field.startsWith(CUSTOM_PREFIX));
  const tenantOwn = catalog.fields.filter((candidate) => candidate.field.startsWith(CUSTOM_PREFIX));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={condition.field} onValueChange={changeField}>
        <SelectTrigger className="h-9 w-48" aria-label="Field"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Lead fields</SelectLabel>
            {own.map((option) => (
              <SelectItem key={option.field} value={option.field}>{option.label}</SelectItem>
            ))}
          </SelectGroup>
          {tenantOwn.length > 0 && (
            <SelectGroup>
              <SelectLabel>Your own fields</SelectLabel>
              {tenantOwn.map((option) => (
                <SelectItem key={option.field} value={option.field}>{option.label}</SelectItem>
              ))}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>

      <Select value={condition.op} onValueChange={changeOp}>
        <SelectTrigger className="h-9 w-36" aria-label="Operator"><SelectValue /></SelectTrigger>
        <SelectContent>
          {(field?.operators ?? []).map((op) => (
            <SelectItem key={op} value={op}>{OPERATOR_LABEL[op]}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {slots === 1 && (
        <ValueInput
          field={field}
          slot={0}
          value={single}
          references={references}
          onChange={(next) => onChange({ ...condition, value: next })}
        />
      )}

      {slots === 2 && (
        <>
          <ValueInput
            field={field}
            slot={0}
            value={pair[0] ?? ""}
            references={references}
            onChange={(next) => onChange({ ...condition, value: [next, pair[1] ?? ""] })}
          />
          <span className="text-sm text-muted-foreground">and</span>
          <ValueInput
            field={field}
            slot={1}
            value={pair[1] ?? ""}
            references={references}
            onChange={(next) => onChange({ ...condition, value: [pair[0] ?? "", next] })}
          />
        </>
      )}

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-9 w-9"
        onClick={onRemove}
        disabled={!canRemove}
        aria-label="Remove this condition"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
};

const GroupEditor = ({
  group,
  catalog,
  references,
  depth,
  maxDepth,
  canAddCondition,
  onChange,
  onRemove,
}: {
  group: FilterGroup;
  catalog: FilterFieldCatalog;
  references: ReferenceOptions;
  depth: number;
  maxDepth: number;
  canAddCondition: boolean;
  onChange: (next: FilterGroup) => void;
  onRemove?: () => void;
}) => {
  const replaceChild = (uid: string, next: FilterNode | null) => {
    const conditions = next
      ? group.conditions.map((child) => (child.uid === uid ? next : child))
      : group.conditions.filter((child) => child.uid !== uid);
    onChange({ ...group, conditions });
  };

  return (
    <div className={cn("space-y-2 rounded-lg border border-border p-3", depth > 1 && "bg-muted/30")}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Match</span>
          <Select value={group.operator} onValueChange={(value) => onChange({ ...group, operator: value as "and" | "or" })}>
            <SelectTrigger className="h-8 w-28" aria-label="Match all or any"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="and">all of these</SelectItem>
              <SelectItem value="or">any of these</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {onRemove && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            Remove group
          </Button>
        )}
      </div>

      {group.conditions.map((child) =>
        isGroup(child) ? (
          <GroupEditor
            key={child.uid}
            group={child}
            catalog={catalog}
            references={references}
            depth={depth + 1}
            maxDepth={maxDepth}
            canAddCondition={canAddCondition}
            onChange={(next) => replaceChild(child.uid, next)}
            onRemove={() => replaceChild(child.uid, null)}
          />
        ) : (
          <ConditionRow
            key={child.uid}
            condition={child}
            catalog={catalog}
            references={references}
            onChange={(next) => replaceChild(child.uid, next)}
            onRemove={() => replaceChild(child.uid, null)}
            canRemove={depth > 1 || group.conditions.length > 1}
          />
        ),
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canAddCondition}
          onClick={() => onChange({ ...group, conditions: [...group.conditions, newCondition()] })}
        >
          <Plus className="h-4 w-4" /> Condition
        </Button>
        {/* A group inside a group is where "A and (B or C)" comes from. The API
            refuses a tree deeper than its own limit, so the button stops first. */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!canAddCondition || depth >= maxDepth}
          onClick={() => onChange({ ...group, conditions: [...group.conditions, newGroup(group.operator === "and" ? "or" : "and")] })}
        >
          <Plus className="h-4 w-4" /> Group
        </Button>
      </div>
    </div>
  );
};

export function AdvancedFilterDialog({
  open,
  onOpenChange,
  catalog,
  references,
  value,
  onApply,
}: AdvancedFilterDialogProps) {
  // Edited as a copy, so closing without applying leaves the list as it was.
  const [draft, setDraft] = React.useState<FilterGroup>(() => value ?? newGroup());

  React.useEffect(() => {
    if (open) setDraft(value ?? newGroup());
  }, [open, value]);

  const conditionCount = countConditions(draft);
  const maxConditions = catalog?.limits.maxConditions ?? 20;
  const maxDepth = catalog?.limits.maxDepth ?? 5;
  const ready = !!treeToApi(draft);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Advanced filter</DialogTitle>
          <DialogDescription>
            Build a condition on any lead field, including the ones your organization added. Group conditions to say
            things like &quot;in Surat, and either hot or worth over ₹1,00,000&quot;.
          </DialogDescription>
        </DialogHeader>

        {!catalog ? (
          <p className="py-6 text-sm text-muted-foreground">Loading the fields you can filter on…</p>
        ) : (
          <div className="space-y-3">
            <GroupEditor
              group={draft}
              catalog={catalog}
              references={references}
              depth={1}
              maxDepth={maxDepth}
              canAddCondition={conditionCount < maxConditions}
              onChange={setDraft}
            />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {conditionCount} of {maxConditions} conditions, up to {maxDepth} groups deep.
              </span>
              {!ready && <span>Fill in a value to apply this filter.</span>}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {/* Clearing applies "no advanced filter" rather than closing quietly,
              so the list and this dialog never disagree about what is on. */}
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onApply(null);
              onOpenChange(false);
            }}
          >
            Clear advanced filter
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!ready}
              onClick={() => {
                onApply(draft);
                onOpenChange(false);
              }}
            >
              Apply
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// The field's own label, for the chip that says which filter is on without the
// member having to open this dialog.
export const filterFieldLabel = (catalog: FilterFieldCatalog | null, field: string): string =>
  catalog?.fields.find((candidate) => candidate.field === field)?.label ?? field;
