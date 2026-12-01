// What the global search dialog works with, and how an API answer becomes it.
// The API leaves out every group the member may not read and every group that
// matched nothing, so the dialog renders what came back and checks no permission
// of its own.

export type SearchGroupKey = "leads" | "contacts" | "clients" | "campaigns" | "invoices";

export type SearchResult = {
  id: string;
  title: string;
  subtitle: string | null;
  // A path inside the workspace, without the organization slug. The dialog puts
  // the slug in front of it, the way every other link in the panel is built.
  url: string;
};

export type SearchGroup = {
  key: SearchGroupKey;
  label: string;
  results: SearchResult[];
  // Everything matching, not just what was returned, so a capped group can offer
  // "See all N results".
  totalMatching: number;
};

export type SearchAnswer = {
  query: string;
  limit: number;
  groups: SearchGroup[];
};

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw => (value && typeof value === "object" ? (value as Raw) : {});
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const GROUP_KEYS: SearchGroupKey[] = ["leads", "contacts", "clients", "campaigns", "invoices"];

const isGroupKey = (value: unknown): value is SearchGroupKey =>
  typeof value === "string" && (GROUP_KEYS as string[]).includes(value);

const resultFrom = (raw: unknown): SearchResult | null => {
  const row = obj(raw);
  const id = str(row.id);
  const url = str(row.url);
  // A result with no id or nowhere to go is not clickable, so it is dropped
  // rather than rendered as a dead row.
  if (!id || !url) return null;
  return { id, title: str(row.title) || "Untitled", subtitle: str(row.subtitle), url };
};

export const mapSearchFromApi = (raw: unknown): SearchAnswer => {
  const data = obj(raw);
  const groups = Array.isArray(data.groups) ? data.groups : [];
  return {
    query: str(data.query) || "",
    limit: num(data.limit),
    groups: groups
      .map((entry) => {
        const group = obj(entry);
        if (!isGroupKey(group.key)) return null;
        const results = (Array.isArray(group.results) ? group.results : [])
          .map(resultFrom)
          .filter((result): result is SearchResult => result !== null);
        return {
          key: group.key,
          label: str(group.label) || group.key,
          results,
          totalMatching: num(group.total_matching),
        };
      })
      .filter((group): group is SearchGroup => group !== null && group.results.length > 0),
  };
};
