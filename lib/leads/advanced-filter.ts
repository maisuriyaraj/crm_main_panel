// The advanced filter: a condition tree the member builds in a dialog and the
// API translates into a query. The shape here is exactly the shape the API
// takes, so nothing is reshaped on the way out — the tree is serialised as the
// `filter` query value and travels with every other filter, which is also how a
// saved view keeps it.
//
// Which fields exist, which operators each one allows and what a choice list's
// options are all come from the API (`/leads/filter-fields`), so the dialog can
// never offer a combination the server would refuse and a new field needs no
// release here.

export type FilterOperator =
  | "is"
  | "is_not"
  | "contains"
  | "before"
  | "after"
  | "between"
  | "empty";

export const OPERATOR_LABEL: Record<FilterOperator, string> = {
  is: "is",
  is_not: "is not",
  contains: "contains",
  before: "is before",
  after: "is after",
  between: "is between",
  empty: "is empty",
};

export type FilterFieldType =
  | "text"
  | "number"
  | "date"
  | "datetime"
  | "enum"
  | "reference"
  | "boolean"
  | "tags"
  | "lifecycle";

// One field the builder may name, as the API describes it.
export interface FilterFieldOption {
  field: string;
  label: string;
  type: FilterFieldType;
  operators: FilterOperator[];
  // Fixed choices, for an enum, a picklist or lifecycle. Null when the value is
  // typed in or picked from one of the screen's own lists.
  values: string[] | null;
  // Which of the screen's own lists fills the value picker for a reference
  // field: "status", "pipeline", "source", "channel", "assigned_to", "ad_campaign".
  reference: string | null;
}

export interface FilterFieldCatalog {
  fields: FilterFieldOption[];
  limits: { maxDepth: number; maxConditions: number };
}

export const mapFilterFieldsFromApi = (raw: any): FilterFieldCatalog => ({
  fields: (raw?.fields ?? []).map((field: any) => ({
    field: String(field.field),
    label: String(field.label ?? field.field),
    type: field.type as FilterFieldType,
    operators: (field.operators ?? []) as FilterOperator[],
    values: Array.isArray(field.values) && field.values.length ? field.values.map(String) : null,
    reference: field.reference ?? null,
  })),
  limits: {
    maxDepth: Number(raw?.limits?.max_depth ?? 5),
    maxConditions: Number(raw?.limits?.max_conditions ?? 20),
  },
});

export type FilterValue = string | number | boolean | (string | number)[] | null;

export interface FilterCondition {
  // Only for React keys and drag-free editing; never sent.
  uid: string;
  field: string;
  op: FilterOperator;
  value: FilterValue;
}

export interface FilterGroup {
  uid: string;
  operator: "and" | "or";
  conditions: FilterNode[];
}

export type FilterNode = FilterCondition | FilterGroup;

export const isGroup = (node: FilterNode): node is FilterGroup =>
  Array.isArray((node as FilterGroup).conditions);

let counter = 0;
const uid = () => `f${(counter += 1)}`;

export const newCondition = (field = "full_name", op: FilterOperator = "contains"): FilterCondition => ({
  uid: uid(),
  field,
  op,
  value: "",
});

export const newGroup = (operator: "and" | "or" = "and"): FilterGroup => ({
  uid: uid(),
  operator,
  conditions: [newCondition()],
});

// How many leaf conditions a tree holds, so the dialog can stop at the API's cap
// rather than letting the member build something that is refused on Apply.
export const countConditions = (node: FilterNode): number =>
  isGroup(node) ? node.conditions.reduce((sum, child) => sum + countConditions(child), 0) : 1;

export const depthOf = (node: FilterNode): number =>
  isGroup(node) ? 1 + Math.max(0, ...node.conditions.map(depthOf)) : 0;

// A date range needs two values; everything else needs one. `empty` needs none.
export const valueSlots = (op: FilterOperator): 0 | 1 | 2 => {
  if (op === "empty") return 0;
  if (op === "between") return 2;
  return 1;
};

// Whether a condition is complete enough to send. An incomplete one is dropped
// rather than refused, so a half-typed row does not block Apply.
const conditionReady = (condition: FilterCondition): boolean => {
  const slots = valueSlots(condition.op);
  if (slots === 0) return true;
  if (slots === 2) {
    const pair = Array.isArray(condition.value) ? condition.value : [];
    return pair.length === 2 && pair.every((part) => part !== "" && part !== null && part !== undefined);
  }
  if (typeof condition.value === "boolean") return true;
  return condition.value !== "" && condition.value !== null && condition.value !== undefined;
};

// The tree as the API takes it: the editor's own ids dropped, half-finished rows
// dropped, and an empty group dropped with them. Null when nothing is left,
// which is how the dialog's "clear" ends up sending no filter at all.
export const treeToApi = (node: FilterNode): any => {
  if (!isGroup(node)) return conditionReady(node) ? { field: node.field, op: node.op, value: node.value } : null;
  const conditions = node.conditions.map(treeToApi).filter(Boolean);
  if (!conditions.length) return null;
  return { operator: node.operator, conditions };
};

// The value the `filter` query parameter carries, or undefined when the tree is
// empty. A saved view stores exactly this string.
export const treeToQuery = (node: FilterNode | null): string | undefined => {
  if (!node) return undefined;
  const api = treeToApi(node);
  return api ? JSON.stringify(api) : undefined;
};

// The other direction: a saved view's stored JSON back into an editable tree.
// Anything unreadable is treated as no filter rather than throwing, because a
// view saved by an older release must not break the screen.
export const treeFromQuery = (raw: string | undefined | null): FilterGroup | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const read = (node: any): FilterNode | null => {
      if (!node || typeof node !== "object") return null;
      if (Array.isArray(node.conditions)) {
        const conditions = node.conditions.map(read).filter(Boolean) as FilterNode[];
        if (!conditions.length) return null;
        return { uid: uid(), operator: node.operator === "or" ? "or" : "and", conditions };
      }
      if (typeof node.field !== "string" || typeof node.op !== "string") return null;
      return { uid: uid(), field: node.field, op: node.op as FilterOperator, value: node.value ?? "" };
    };
    const tree = read(parsed);
    if (!tree || !isGroup(tree)) return null;
    return tree;
  } catch {
    return null;
  }
};

// A one-line summary for the chip beside the Filters button, so the member can
// see a filter is on without opening the dialog.
export const describeTree = (node: FilterNode | null, labelOf: (field: string) => string): string => {
  if (!node) return "";
  const count = countConditions(node);
  if (!isGroup(node)) return `${labelOf(node.field)} ${OPERATOR_LABEL[node.op]}`;
  if (count === 1) {
    const only = node.conditions[0];
    if (only && !isGroup(only)) return `${labelOf(only.field)} ${OPERATOR_LABEL[only.op]}`;
  }
  return `${count} conditions`;
};
