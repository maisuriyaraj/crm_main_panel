"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleAlert, FileInput, Link2, RefreshCw, Trash2 } from "lucide-react";

import { apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { describeAgo } from "@/lib/ads/format";
import {
  mappedCount,
  statusIsTheirs,
  statusNote,
  WATCH_HELP,
  WATCH_LABEL,
  WATCH_VARIANT,
  type LeadForm,
  type LeadFormsPage,
} from "@/lib/ads/lead-forms";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import {
  reqToGetAdLeadForms,
  reqToRemoveAdLeadFormMapping,
  reqToSetAdLeadFormWatch,
} from "@/lib/store/slices/adLeadFormsSlice";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { LeadFormMappingDialog } from "@/components/ads/lead-form-mapping-dialog";

// The Lead forms tab: every lead form on each connected Meta and Google account, which
// of them are feeding the CRM, and the screen that matches a form's questions to lead
// fields.
//
// Reading the list calls Meta or Google, so it is the slowest thing here and it can come
// back with a state rather than forms: not part of your plan, not set up by OrbitOps yet,
// not connected, or connect again. Each of those is said in the same words the rest of
// the Ad Manager uses, with whatever is already mapped still listed underneath — a
// platform being unreachable is no reason to hide the work somebody already did.

export function AdLeadFormsPanel() {
  const dispatch = useAppDispatch();
  const features = useAppSelector((state) => state.features);
  const { pages, loaded, errors, loading } = useAppSelector((state) => state.adLeadForms);

  const adsOn = isFeatureOn(features, "ads_enabled");
  const shown: AdProvider[] = [
    ...(adsOn && isFeatureOn(features, "ads_meta") ? (["meta"] as AdProvider[]) : []),
    ...(adsOn && isFeatureOn(features, "ads_google") ? (["google"] as AdProvider[]) : []),
  ];

  useEffect(() => {
    // Asked for once per provider. The list is a call to an ad platform, so it is never
    // re-read on its own: the Reload button on each card is how it is asked again.
    shown.forEach((provider) => {
      if (!loaded[provider]) dispatch(reqToGetAdLeadForms({ data: { provider } }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, shown.join(","), loaded.meta, loaded.google]);

  if (!features.isLoaded) return <Skeleton className="h-48 w-full" />;

  if (!shown.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so there are no lead forms to collect from.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <Alert role="note">
        <AlertDescription>
          A lead form collects nothing until you match its questions to your lead fields — a form
          can word its questions however it likes, so nothing is guessed. Once a form is watched,
          every new submission becomes a lead straight away, de-duplicated against the people you
          already have and handed to whoever your assignment rules say.
        </AlertDescription>
      </Alert>
      {shown.map((provider) => (
        <ProviderForms
          key={provider}
          provider={provider}
          page={pages[provider]}
          error={errors[provider] ?? null}
          isLoading={loading === provider}
          hasLoaded={!!loaded[provider]}
        />
      ))}
    </div>
  );
}

function ProviderForms({
  provider,
  page,
  error,
  isLoading,
  hasLoaded,
}: {
  provider: AdProvider;
  page: LeadFormsPage | undefined;
  error: string | null;
  isLoading: boolean;
  hasLoaded: boolean;
}) {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  // Choosing which forms feed the CRM settles where every future lead from them lands,
  // and it reaches the ad platform, so the API asks for both of these. Without them the
  // list is read-only.
  const { canAll } = useAuth();
  const canManage = canAll(["ads.manage", "organization.settings.manage"]);
  const name = page?.name ?? (provider === "meta" ? "Meta" : "Google");
  const connectionsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManager);

  const reload = () => dispatch(reqToGetAdLeadForms({ data: { provider } }));

  if (!hasLoaded && isLoading) {
    return (
      <Card aria-busy="true">
        <CardHeader>
          <CardTitle className="text-lg">{name} lead forms</CardTitle>
          <CardDescription>Reading your forms from {name}…</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </CardContent>
      </Card>
    );
  }

  const note = page ? statusNote(page) : error;
  const forms = page?.forms ?? [];
  const realForms = forms.filter((form) => form.external_form_id);
  const unreadable = forms.filter((form) => !form.external_form_id);
  const watching = realForms.filter((form) => form.watch_state === "watching").length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          {name} lead forms
          {page?.status === "ok" && (
            <Badge variant={watching ? "secondary" : "outline"}>
              {watching ? `${watching} watched` : "None watched yet"}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          {provider === "meta"
            ? "Instant forms on your Facebook and Instagram pages."
            : "Lead forms attached to your Google Ads campaigns."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {note && (
          <Alert variant={page && page.status !== "ok" && statusIsTheirs(page.status) ? "default" : "destructive"} role="status">
            <AlertDescription className="space-y-2">
              <span className="block">{note}</span>
              {page && statusIsTheirs(page.status) && (
                <Link className="inline-block underline" href={connectionsHref}>
                  Go to Connections
                </Link>
              )}
            </AlertDescription>
          </Alert>
        )}

        {unreadable.map((form) => (
          <p
            key={`unreadable-${form.external_page_id ?? form.external_account_id}`}
            className="flex items-start gap-2 text-sm text-muted-foreground"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <span className="font-medium text-foreground">
                {form.external_page_name || form.external_account_name || form.external_page_id || form.external_account_id}
              </span>
              : {form.unavailable}
            </span>
          </p>
        ))}

        {realForms.length === 0 ? (
          page?.status === "ok" && (
            <p className="text-sm text-muted-foreground">
              There are no lead forms on your {name} accounts yet. Create one at {name} and it will
              show up here.
            </p>
          )
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {realForms.map((form) => (
              <FormRow
                key={`${provider}-${form.external_form_id}`}
                provider={provider}
                providerName={name}
                form={form}
                leadFields={page?.lead_fields ?? []}
                canManage={canManage}
              />
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={reload} disabled={isLoading}>
            <RefreshCw aria-hidden /> {isLoading ? "Reading…" : "Reload forms"}
          </Button>
          {!canManage && (
            <p className="text-xs text-muted-foreground">
              You can see these forms but not change them. Ask an owner or admin to match a
              form&apos;s questions or switch one on.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function FormRow({
  provider,
  providerName,
  form,
  leadFields,
  canManage,
}: {
  provider: AdProvider;
  providerName: string;
  form: LeadForm;
  leadFields: Array<import("@/lib/ads/lead-forms").LeadFieldTarget>;
  canManage: boolean;
}) {
  const dispatch = useAppDispatch();
  const busy = useAppSelector((state) => state.adLeadForms.saving) === form.external_form_id;
  const [mapOpen, setMapOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  const formId = form.external_form_id as string;
  const mapped = mappedCount(form);
  const questionCount = form.questions?.length ?? form.mapping?.questions.length ?? 0;

  const setWatching = (active: boolean) => {
    setRowError(null);
    dispatch(
      reqToSetAdLeadFormWatch({
        data: { provider, formId, active },
        onSuccess: () =>
          notify(
            active
              ? `New leads from ${form.external_form_name || "this form"} will now come into your CRM.`
              : `Stopped watching ${form.external_form_name || "this form"}. Its mapping is kept.`,
            { type: "success" },
          ),
        onFailure: (failure) => setRowError(apiErrorMessage(failure, "Couldn't change this form.")),
      }),
    );
  };

  const remove = () => {
    setRowError(null);
    dispatch(
      reqToRemoveAdLeadFormMapping({
        data: { provider, formId },
        onSuccess: () => {
          setConfirmRemove(false);
          notify("This form is no longer watched and its matching is gone. The leads it already brought in are untouched.", { type: "success" });
        },
        onFailure: (failure) => {
          setConfirmRemove(false);
          setRowError(apiErrorMessage(failure, "Couldn't stop watching this form."));
        },
      }),
    );
  };

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {form.external_form_name || formId}
            <Badge variant={WATCH_VARIANT[form.watch_state]}>{WATCH_LABEL[form.watch_state]}</Badge>
            {form.missing_at_provider && <Badge variant="destructive">Gone from {providerName}</Badge>}
          </p>
          <p className="text-xs text-muted-foreground">
            {[
              form.external_page_name || form.external_account_name,
              formId,
              questionCount ? `${mapped} of ${questionCount} questions matched` : null,
              form.mapping ? `last lead ${describeAgo(form.mapping.last_lead_at)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="text-xs text-muted-foreground">{WATCH_HELP[form.watch_state]}</p>
          {form.mapping?.last_error && (
            <p className="flex items-start gap-1.5 text-xs text-destructive">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {form.mapping.last_error}
            </p>
          )}
          {form.missing_at_provider && (
            <p className="text-xs text-muted-foreground">
              {providerName} no longer lists this form. The leads it brought in are still here; stop
              watching it to tidy the list.
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {form.mapping && canManage && (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch
                checked={form.mapping.active}
                disabled={busy || form.missing_at_provider}
                onCheckedChange={setWatching}
                aria-label={`Watch ${form.external_form_name || formId}`}
              />
              Watch
            </label>
          )}
          {canManage && (
            <Button
              size="sm"
              variant={form.mapping ? "outline" : "default"}
              onClick={() => setMapOpen(true)}
              disabled={busy}
            >
              {form.mapping ? <FileInput aria-hidden /> : <Link2 aria-hidden />}
              {form.mapping ? "Edit matching" : "Match questions"}
            </Button>
          )}
          {form.mapping && canManage && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setConfirmRemove(true)}
              disabled={busy}
              aria-label={`Stop watching ${form.external_form_name || formId}`}
            >
              <Trash2 aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {rowError && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{rowError}</AlertDescription>
        </Alert>
      )}

      {mapOpen && (
        <LeadFormMappingDialog
          provider={provider}
          providerName={providerName}
          form={form}
          leadFields={leadFields}
          open={mapOpen}
          onOpenChange={setMapOpen}
        />
      )}

      <AlertDialog open={confirmRemove} onOpenChange={(open) => !open && !busy && setConfirmRemove(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop watching this form?</AlertDialogTitle>
            <AlertDialogDescription>
              OrbitOps forgets how this form&apos;s questions were matched and takes no more leads
              from it. The leads it already brought in stay exactly as they are. You can match it
              again at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                remove();
              }}
            >
              {busy ? "Removing…" : "Stop watching"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
