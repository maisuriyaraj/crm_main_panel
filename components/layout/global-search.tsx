"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { MIN_SEARCH_LENGTH, useGlobalSearch } from "@/hooks/useGlobalSearch";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { navGroups, visibleNavGroups, type NavLink } from "@/lib/navigation";
import type { SearchGroupKey } from "@/lib/search/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";

// Where a group's "See all N results" goes, and whether that list can be opened
// with the term already in its search box. Leads and Contacts fill their search
// box from `?search=`; the Ad Manager reads `?q=` as part of its own URL state.
// Clients and Invoices keep their search in page state, so those just open the
// list — a parameter neither page reads would look like a link that did nothing.
const GROUP_DESTINATIONS: Record<SearchGroupKey, { href: string; searchParam: string | null }> = {
  leads: { href: pageRoutes.leads, searchParam: "search" },
  contacts: { href: pageRoutes.contacts, searchParam: "search" },
  clients: { href: pageRoutes.billingClients, searchParam: null },
  campaigns: { href: pageRoutes.adsManagerCampaigns, searchParam: "q" },
  invoices: { href: pageRoutes.settingsBilling, searchParam: null },
};

// The app's own pages, matched here and not at the API: the panel already knows
// its routes and which of them this member may open, and sending that list to
// the server would mean the API knowing the panel's URLs.
const matchPages = (items: NavLink[], term: string) => {
  const needle = term.trim().toLowerCase();
  if (needle.length < MIN_SEARCH_LENGTH) return [];
  return items.filter((item) => item.label.toLowerCase().includes(needle));
};

export function GlobalSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const params = useParams<{ orgnization: string }>();
  const { can, moduleOff } = useAuth();
  const orgSlug = params?.orgnization ?? "";

  const [term, setTerm] = useState("");
  const { groups, answered, isLoading, error } = useGlobalSearch(term, open);

  // Each visit starts clean: the previous search's term and results would read as
  // stale the moment the dialog reopens somewhere else in the app.
  useEffect(() => {
    if (!open) setTerm("");
  }, [open]);

  const pages = useMemo(
    () => matchPages(visibleNavGroups(navGroups, can, moduleOff).flatMap((group) => group.items), term),
    [can, moduleOff, term],
  );

  const go = useCallback(
    (href: string) => {
      onOpenChange(false);
      router.push(buildOrgRoute(orgSlug, href));
    },
    [onOpenChange, orgSlug, router],
  );

  const seeAll = (key: SearchGroupKey) => {
    const destination = GROUP_DESTINATIONS[key];
    const query = destination.searchParam ? `?${destination.searchParam}=${encodeURIComponent(answered)}` : "";
    go(`${destination.href}${query}`);
  };

  const trimmed = term.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < MIN_SEARCH_LENGTH;
  const hasAnything = groups.length > 0 || pages.length > 0;
  // "No results" is only honest once an answer is in for the term on screen.
  const showEmpty = !isLoading && !error && !tooShort && trimmed.length >= MIN_SEARCH_LENGTH && answered === trimmed && !hasAnything;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Search leads, contacts, clients, campaigns, invoices and pages. Use the arrow keys to move and Enter to open.
        </DialogDescription>
        {/* The API has already filtered; letting cmdk filter again would hide
            rows whose match is in a field the title doesn't show. It still gives
            arrow keys and Enter across the whole flat list. */}
        <Command shouldFilter={false} className="**:[[cmdk-group-heading]]:px-3 **:[[cmdk-item]]:px-3 **:[[cmdk-item]]:py-2">
          <CommandInput
            value={term}
            onValueChange={setTerm}
            placeholder="Search leads, contacts, clients, campaigns, invoices…"
            // The dialog's own close button sits at the top right, so the text
            // stops short of it rather than running underneath.
            className="pr-8"
          />
          <CommandList className="max-h-88">
            {trimmed.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                Search leads, contacts, clients, campaigns, invoices and pages.
              </p>
            )}

            {tooShort && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                Type at least {MIN_SEARCH_LENGTH} characters to search.
              </p>
            )}

            {isLoading && !hasAnything && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">Searching…</p>
            )}

            {error && <p className="px-3 py-6 text-center text-sm text-destructive">{error}</p>}

            {showEmpty && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                No results for &ldquo;{trimmed}&rdquo;.
              </p>
            )}

            {/* Only what the API sent: a group the member may not read never
                comes back, so there is no empty heading to hide here. */}
            {groups.map((group) => (
              <CommandGroup key={group.key} heading={group.label}>
                {group.results.map((result) => (
                  <CommandItem
                    key={`${group.key}-${result.id}`}
                    value={`${group.key}-${result.id}`}
                    onSelect={() => go(result.url)}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm">{result.title}</p>
                      {result.subtitle && (
                        <p className="truncate text-xs text-muted-foreground">{result.subtitle}</p>
                      )}
                    </div>
                  </CommandItem>
                ))}
                {group.totalMatching > group.results.length && (
                  <CommandItem
                    value={`${group.key}-see-all`}
                    onSelect={() => seeAll(group.key)}
                    className="text-muted-foreground"
                  >
                    <ArrowRight className="size-4" aria-hidden />
                    <span className="truncate text-xs">
                      See all {group.totalMatching} results in {group.label}
                    </span>
                  </CommandItem>
                )}
              </CommandGroup>
            ))}

            {pages.length > 0 && (
              <>
                {groups.length > 0 && <CommandSeparator />}
                <CommandGroup heading="Pages">
                  {pages.map((page) => (
                    <CommandItem key={page.href} value={`page-${page.href}`} onSelect={() => go(page.href)}>
                      <page.icon className="size-4" aria-hidden />
                      <span className="truncate text-sm">{page.label}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

// The search icon in the top bar. The dialog itself is mounted once by the
// workspace shell, so this only asks for it to open.
export function GlobalSearchTrigger({ onOpen }: { onOpen: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label="Search" title="Search (Ctrl+K)" onClick={onOpen}>
      <Search className="size-5" aria-hidden />
    </Button>
  );
}
