"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleAlert } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useAdManagerQuery, type AdPlatformKey } from "@/hooks/useAdManagerQuery";
import { useServerList } from "@/hooks/useServerList";
import { apiRoutes, buildOrgRoute, pageRoutes } from "@/lib/constants";
import { describeAgo, formatCount, formatMoneyMinor, formatPercent } from "@/lib/ads/format";
import { exportSelectionParams } from "@/lib/exports";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  adCampaignTableParams,
  reqToGetAdCampaignTable,
  type AdCampaignProviderState,
  type AdProvider,
} from "@/lib/store/slices/adIntegrationsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ExportButton } from "@/components/shared/export-button";
import { AdCampaignsTable } from "@/components/ads/campaigns-table";
import { AdRefreshButton } from "@/components/ads/refresh-button";

const LIST_KEY = "ad_campaigns";
const ALL = "__all__";

// The Campaigns tab: the table of campaigns with the range's figures, the on/off
// switch, the column chooser and the export.
//
// Which platform, which date range and which search term come from the Ad
// Manager header through the URL, so this tab and the header can never be
// showing different things. Everything on screen comes from what the hourly sync
// already stored, so no ad platform is called to draw the page — only the on/off
// switch reaches one, and only when it is clicked.
export function AdCampaignsView({ platforms }: { platforms: { provider: AdProvider; name: string }[] }) {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const { can, canAll } = useAuth();
  const canRefresh = canAll(["ads.manage", "organization.settings.manage"]);
  const canManage = can("ads.manage");
  const { table, tableLoading, tableError, platformStates } = useAppSelector((state) => state.adIntegrations);
  const { platform, range, search, ids, clearIds, page: urlPage, setPage: setUrlPage } = useAdManagerQuery();

  // Both filters belong to one platform: an ad account id means nothing to
  // another platform, and a status is the platform's own word, so Google's
  // "enabled" would match no Meta campaign. They are therefore remembered
  // together with the platform they were chosen for, and read back as "any"
  // once the platform has moved on.
  const [chosen, setChosen] = useState<{ platform: AdPlatformKey; accountId: string; status: string }>({
    platform,
    accountId: ALL,
    status: ALL,
  });
  const mine = chosen.platform === platform;
  const accountId = mine ? chosen.accountId : ALL;
  const status = mine ? chosen.status : ALL;

  // WhatsApp is not a connection of its own: Click-to-WhatsApp ads are Meta ads,
  // so choosing it reads the Meta figures and says so.
  const scope: AdProvider | undefined = platform === "all" ? undefined : platform === "whatsapp" ? "meta" : platform;
  const combined = scope === undefined;

  // The filters in the API's own query names, which is what the list hook, the
  // export and a saved view all need.
  const filters = useMemo(
    () => ({
      platform: scope,
      from: range.from,
      to: range.to,
      account_id: combined || accountId === ALL ? undefined : accountId,
      status: status === ALL ? undefined : status,
      search: search || undefined,
    }),
    [scope, combined, range.from, range.to, accountId, status, search],
  );

  // Landing on particular campaigns is kept out of `filters` on purpose. Those
  // go to the list hook, which is what a saved view would store, and "the one
  // campaign I was sent to" is never a view worth keeping. It is sent with the
  // fetch and the export instead, which is where it actually has to match.
  const chosenIds = ids || undefined;

  // The date range is always set, so it does not count as narrowing the list:
  // only a platform, an account, a status, a search or a list of ids does.
  const hasFilters = !!(scope || filters.account_id || filters.status || filters.search || chosenIds);

  const applyFilters = useCallback((next: Record<string, string>) => {
    setChosen((current) => ({
      platform: current.platform,
      accountId: next.account_id ?? ALL,
      status: next.status ?? ALL,
    }));
  }, []);

  const list = useServerList({
    listKey: LIST_KEY,
    filters,
    hasFilters,
    onApplyFilters: applyFilters,
    defaultSort: { sortBy: "name", sortDir: "ASC" },
  });

  // The page lives in the URL, like the platform and the range, so a reloaded or
  // shared link opens on the same rows.
  const page = urlPage;
  const setPage = useCallback(
    (next: number) => {
      setUrlPage(next);
      list.clearSelection();
    },
    [setUrlPage, list],
  );

  const choose = (change: { accountId?: string; status?: string }) => {
    setChosen({ platform, accountId, status, ...change });
    setPage(1);
  };

  const load = useCallback(() => {
    dispatch(
      reqToGetAdCampaignTable({
        data: {
          platform: scope,
          from: range.from,
          to: range.to,
          accountId: filters.account_id,
          status: filters.status,
          search: filters.search,
          ids: chosenIds,
          page,
          perPage: list.perPage,
          sortBy: list.sort.sortBy,
          sortDir: list.sort.sortDir,
        },
      }),
    );
  }, [dispatch, scope, range.from, range.to, filters.account_id, filters.status, filters.search, chosenIds, page, list.perPage, list.sort.sortBy, list.sort.sortDir]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = table?.rows ?? [];
  const totals = table?.totals ?? [];
  const lastSyncedAt = table?.lastSyncedAt ?? null;

  const platformName = combined
    ? "All platforms"
    : platform === "whatsapp"
      ? "WhatsApp"
      : platforms.find((entry) => entry.provider === scope)?.name ?? scope;

  // The table's own states arrive with the rows; before they do, the switcher's
  // own check is what we have.
  const states: AdCampaignProviderState[] = table?.providers.length ? table.providers : platformStates;
  const broken = states.filter((entry) => entry.connection_status === "expired" || entry.connection_status === "error");
  const connectedCount = states.filter((entry) => entry.connection_status === "connected").length;
  const thisPlatform = scope ? states.find((entry) => entry.provider === scope) : undefined;

  // The filters are built from the rows on the page, which is all the API offers
  // here; an account with no campaigns in the range simply isn't listed.
  const accountOptions = useMemo(() => {
    const seen = new Map<string, string>();
    rows.forEach((row) => {
      if (row.account) seen.set(row.account.id, row.account.name || row.account.id);
    });
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [rows]);

  const statusOptions = useMemo(
    () => [...new Set(rows.map((row) => row.provider_status).filter((value): value is string => !!value))],
    [rows],
  );

  const connectionsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManager);
  const singleNeedsReconnect =
    !combined && (thisPlatform?.connection_status === "expired" || thisPlatform?.connection_status === "error");

  const clearFilters = () => {
    setChosen({ platform, accountId: ALL, status: ALL });
    // Landing on one campaign is a filter like any other, so Clear filters has to
    // undo it too — otherwise the table would keep showing one row and look broken.
    clearIds();
    setPage(1);
  };

  return (
    <div className="space-y-5">
      {platform === "whatsapp" && (
        <Alert role="status">
          <AlertDescription>
            <p>
              Click-to-WhatsApp ads are Meta ads, so these are your Meta campaigns. OrbitOps can&apos;t
              yet tell which of them send people to WhatsApp — that comes with the WhatsApp ads feature.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {singleNeedsReconnect && (
        <Alert variant="destructive" role="status">
          <CircleAlert aria-hidden />
          <AlertTitle>{platformName} needs connecting again</AlertTitle>
          <AlertDescription>
            <p>
              These figures are the last ones OrbitOps could fetch, and no new ones will arrive — and
              campaigns can&apos;t be paused or resumed — until the platform is connected again.{" "}
              <Link className="underline" href={connectionsHref}>
                Connect again in Ads Manager
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* On the combined list a broken platform is one of several, so it is
          named: the rest of the figures on screen are still current. */}
      {combined && broken.length > 0 && (
        <Alert variant="destructive" role="status">
          <CircleAlert aria-hidden />
          <AlertTitle>
            {broken.map((entry) => entry.provider_name).join(" and ")} {broken.length > 1 ? "need" : "needs"} connecting again
          </AlertTitle>
          <AlertDescription>
            <p>
              Those platforms&apos; figures are the last ones OrbitOps could fetch. The others are up to
              date.{" "}
              <Link className="underline" href={connectionsHref}>
                Connect again in Ads Manager
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}

      {!combined && thisPlatform?.connection_status === "not_connected" && (
        <Alert role="status">
          <AlertDescription>
            <p>
              {platformName} isn&apos;t connected yet, so there are no campaigns to show.{" "}
              <Link className="underline" href={connectionsHref}>
                Connect it in Ads Manager
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}

      {combined && connectedCount === 0 && states.length > 0 && (
        <Alert role="status">
          <AlertDescription>
            <p>
              No ad platform is connected yet, so there are no campaigns to show.{" "}
              <Link className="underline" href={connectionsHref}>
                Connect one in Ads Manager
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* The heading the Campaigns tab is asked for. The API builds it, so the
          range and the platform name are worded in one place. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{table?.title ?? "Campaigns"}</h2>
          <p className="text-xs text-muted-foreground">
            Figures last updated {describeAgo(lastSyncedAt)} · updated automatically every hour.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {combined ? (
            states
              .filter(
                (entry) =>
                  entry.connection_status !== "not_enabled" &&
                  entry.connection_status !== "not_connected" &&
                  entry.connection_status !== "not_configured",
              )
              .map((entry) => (
                <AdRefreshButton
                  key={entry.provider}
                  provider={entry.provider}
                  name={entry.provider_name}
                  lastSyncedAt={entry.last_synced_at}
                  canRefresh={canRefresh}
                  onSynced={load}
                />
              ))
          ) : (
            <AdRefreshButton
              provider={scope as AdProvider}
              name={platformName}
              lastSyncedAt={lastSyncedAt}
              canRefresh={canRefresh}
              onSynced={load}
            />
          )}
        </div>
      </div>

      {/* Only worth showing when the accounts bill in more than one currency.
          With a single currency the KPI cards above already say the same thing;
          with several, these are the untouched native figures, which the
          converted cards above cannot show. */}
      {totals.length > 1 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {totals.map((entry) => (
              <Card key={entry.currency}>
                <CardContent className="space-y-1 pt-6 text-sm">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    {entry.campaigns} campaign{entry.campaigns === 1 ? "" : "s"} · {entry.currency}
                  </p>
                  <p className="text-xl font-semibold">{formatMoneyMinor(entry.spend_minor, entry.currency)}</p>
                  <p className="text-muted-foreground">
                    {formatCount(entry.impressions)} impressions · {formatCount(entry.clicks)} clicks · CTR{" "}
                    {formatPercent(entry.ctr)}
                    {entry.leads !== null && ` · ${formatCount(entry.leads)} leads`}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {combined
              ? "These platforms bill in different currencies, so the figures are kept apart rather than added together."
              : "Your ad accounts bill in different currencies, so the figures are kept apart rather than added together."}
          </p>
        </>
      )}

      {tableError ? (
        <div className="space-y-3">
          <Alert variant="destructive" role="status">
            <AlertDescription>{tableError}</AlertDescription>
          </Alert>
          <Button variant="outline" onClick={load}>
            Try again
          </Button>
        </div>
      ) : (
        <AdCampaignsTable
          table={table}
          isLoading={tableLoading}
          canManage={canManage}
          showPlatformColumn={combined}
          page={page}
          perPage={list.perPage}
          sort={list.sort}
          onPageChange={setPage}
          onPerPageChange={(next) => {
            list.setPerPage(next);
            setPage(1);
          }}
          onSortChange={(sortBy, sortDir) => {
            list.setSort(sortBy, sortDir);
            setPage(1);
          }}
          columnChoices={list.columns}
          columnHelp={list.fieldHelp}
          onColumnsChange={list.saveColumns}
          onColumnsReset={list.resetColumns}
          hasFilters={hasFilters}
          onClearFilters={clearFilters}
          onRowChanged={load}
          toolbarStart={
            <div className="flex flex-wrap items-end gap-3">
              {!combined && accountOptions.length > 1 && (
                <div className="space-y-1">
                  <Label htmlFor="ads-account">Ad account</Label>
                  <Select value={accountId} onValueChange={(value) => choose({ accountId: value })}>
                    <SelectTrigger id="ads-account" className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>All accounts</SelectItem>
                      {accountOptions.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          {account.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {statusOptions.length > 1 && (
                <div className="space-y-1">
                  <Label htmlFor="ads-status">Status</Label>
                  <Select value={status} onValueChange={(value) => choose({ status: value })}>
                    <SelectTrigger id="ads-status" className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>Any status</SelectItem>
                      {statusOptions.map((value) => (
                        <SelectItem key={value} value={value}>
                          {value.replace(/_/g, " ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {search && (
                <p className="pb-2 text-xs text-muted-foreground">
                  Showing campaigns matching &ldquo;{search}&rdquo;.
                </p>
              )}
              {/* Arrived from a link that points at particular campaigns — a
                  just-published one, say. Said plainly and with a way out, so a
                  table showing one row never looks like a table that lost the
                  rest. */}
              {ids && (
                <p className="flex flex-wrap items-center gap-2 pb-2 text-xs text-muted-foreground">
                  Showing only the {ids.split(",").filter(Boolean).length === 1 ? "campaign" : "campaigns"} you
                  came here for.
                  <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={clearIds}>
                    Show all campaigns
                  </Button>
                </p>
              )}
            </div>
          }
          toolbarEnd={
            <ExportButton
              path={apiRoutes.adCampaignExport}
              // The same filters and range the table is showing, so the file can
              // never cover a different set of campaigns than the screen.
              params={{
                ...adCampaignTableParams({
                  platform: scope,
                  from: range.from,
                  to: range.to,
                  accountId: filters.account_id,
                  status: filters.status,
                  search: filters.search,
                  ids: chosenIds,
                  sortBy: list.sort.sortBy,
                  sortDir: list.sort.sortDir,
                }),
                // Ticked rows are the more deliberate choice, so they override
                // the ids the screen was opened with.
                ...exportSelectionParams(list.selection),
              }}
              fileName="campaigns"
              scopeLabel="Every campaign matching the current platform, date range and filters."
            />
          }
        />
      )}

      {/* Why two of the columns read "Not available". The API supplies the
          wording, so the reason is stated the same way here and on the cards. */}
      {(table?.notes.length ?? 0) > 0 && (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {table!.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
