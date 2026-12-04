"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleAlert, FileUp, Loader2, ShieldCheck, Users } from "lucide-react";

import { cn } from "@/lib/utils";
import { notify } from "@/lib/commonFunctions";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { AD_SET_MIN_AGE, type AdSetTargeting } from "@/lib/ads/ad-sets";
import {
  COMMON_PIXEL_EVENTS,
  RETARGETING_WINDOW_MAX,
  RETARGETING_WINDOW_MIN,
  RETARGETING_WINDOW_PRESETS,
  audienceErrorCode,
  describeAudienceError,
  formatCount,
  type AdAudience,
  type AdAudienceType,
  type AdAudienceTypeOption,
} from "@/lib/ads/audiences";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { listSlotOf, reqToGetSavedViews } from "@/lib/store/slices/listViewsSlice";
import { reqToGetAdTrackingSources } from "@/lib/store/slices/adAudiencesSlice";
import {
  audienceDialogClosed,
  reqToCreateAdAudience,
  reqToPreviewAudienceUpload,
  reqToPreviewCrmAudience,
  type AdAudienceCreateBody,
} from "@/lib/store/slices/adAudiencesSlice";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdSetTargetingFields } from "@/components/ads/ad-set-targeting-fields";

// "+ New audience": the type picker, then whatever that type needs.
//
// The five types ask for genuinely different things, so the dialog is two steps:
// choose the kind, then fill it in. Rebuilding them as one long form would show
// everybody four sections they are not using.
//
// Nothing here reaches an ad platform. Creating an audience hands the building to
// the background, which is why the dialog closes on a saved audience that has no
// size yet rather than waiting for one.

const emptyTargeting = (): AdSetTargeting => ({
  locations: [],
  age_min: AD_SET_MIN_AGE,
  // Null is the "65+" end of the slider: no upper limit is the sensible start.
  age_max: null,
  gender: "all",
  interests: [],
  languages: [],
});

// Said wherever a person is about to send their own customers' details to an ad
// platform — which is to say, before both custom kinds. The API sends the same
// promise in its own words; this is the version that has to be readable before
// anything is uploaded.
function PrivacyNote({ children }: { children: React.ReactNode }) {
  return (
    <Alert>
      <ShieldCheck aria-hidden />
      <AlertTitle>Only hashed, anonymised identifiers are sent</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

// Which platform can build which kind. Google removed similar audiences in 2023,
// and a Google remarketing list is defined inside Google Ads from the Google tag,
// so the API refuses both there. Said here, before the form is filled in, rather
// than as a refusal at the end.
const UNSUPPORTED: Partial<Record<AdProvider, Partial<Record<AdAudienceType, string>>>> = {
  google: {
    lookalike: "Google removed similar audiences in 2023, so a lookalike can only be built on Meta.",
    retargeting:
      "A Google remarketing list is defined inside Google Ads from your Google tag, so OrbitOps can't create one. Build it there and target it from there.",
  },
};

function TypeCard({
  option,
  selected,
  onSelect,
}: {
  option: AdAudienceTypeOption;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "w-full rounded-lg border p-3 text-left transition-colors",
        selected ? "border-primary bg-accent/40" : "border-border hover:bg-accent/20",
      )}
    >
      <span className="block text-sm font-medium">{option.label}</span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{option.help}</span>
      {!option.reaches_platform && (
        <span className="mt-1 block text-xs text-muted-foreground">
          Kept in OrbitOps only — nothing is sent to an ad platform.
        </span>
      )}
    </button>
  );
}

export function AdAudienceCreateDialog({
  open,
  onOpenChange,
  types,
  platforms,
  audiences,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  types: AdAudienceTypeOption[];
  platforms: { provider: AdProvider; name: string }[];
  // The audiences already built, for a lookalike to be modelled on one.
  audiences: AdAudience[];
  onCreated: (audience: AdAudience) => void;
}) {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const org = params?.orgnization ?? "";

  const {
    isSaving,
    crmPreview,
    crmPreviewLoading,
    crmPreviewError,
    upload,
    uploadLoading,
    uploadError,
    trackingSources,
  } = useAppSelector((state) => state.adAudiences);
  const leadViews = useAppSelector((state) => listSlotOf(state.listViews as never, "leads"));

  const [step, setStep] = useState<"type" | "details">("type");
  const [type, setType] = useState<AdAudienceType | null>(null);
  const [provider, setProvider] = useState<AdProvider>(platforms[0]?.provider ?? "meta");
  const [name, setName] = useState("");

  const [targeting, setTargeting] = useState<AdSetTargeting>(emptyTargeting);
  const [savedViewId, setSavedViewId] = useState("");
  const [sourceAudienceId, setSourceAudienceId] = useState("");
  const [event, setEvent] = useState("");
  const [windowDays, setWindowDays] = useState(30);
  const [trackingSourceId, setTrackingSourceId] = useState("");
  const [file, setFile] = useState<File | null>(null);

  // Everything resets on open, so one audience's choices never carry into the
  // next — and the hashed upload parcel from a wizard somebody abandoned is
  // dropped from the page as well.
  useEffect(() => {
    if (!open) {
      dispatch(audienceDialogClosed());
      return;
    }
    setStep("type");
    setType(null);
    setProvider(platforms[0]?.provider ?? "meta");
    setName("");
    setTargeting(emptyTargeting());
    setSavedViewId("");
    setSourceAudienceId("");
    setEvent("");
    setWindowDays(30);
    setTrackingSourceId("");
    setFile(null);
  }, [open, dispatch, platforms]);

  // The saved lead views and the tracking sources are what two of the five types
  // are built from, so they are fetched when the dialog opens rather than on
  // every visit to the tab.
  useEffect(() => {
    if (!open) return;
    dispatch(reqToGetSavedViews({ data: { listKey: "leads" } }));
    dispatch(reqToGetAdTrackingSources({ data: null }));
  }, [open, dispatch]);

  // The count follows the chosen view, so the number on screen is always the
  // number that view would send.
  useEffect(() => {
    if (!open || type !== "custom_crm" || !savedViewId) return;
    dispatch(reqToPreviewCrmAudience({ data: { savedViewId } }));
  }, [open, type, savedViewId, dispatch]);

  const unsupportedReason = type ? UNSUPPORTED[provider]?.[type] : undefined;

  const lookalikeSources = useMemo(
    () => audiences.filter((item) => item.provider === provider && item.type !== "lookalike" && item.live_at_platform),
    [audiences, provider],
  );

  const providerTrackingSources = useMemo(
    () => trackingSources.filter((item) => item.provider === provider),
    [trackingSources, provider],
  );

  // The events the chosen pixel reports. When it reports none — because nothing
  // has checked it yet — the common ones are offered instead, which is what the
  // API accepts in that case.
  const eventOptions = useMemo(() => {
    const chosen = providerTrackingSources.find((item) => item.id === trackingSourceId) ?? providerTrackingSources[0];
    return chosen && chosen.events_tracked.length ? chosen.events_tracked : COMMON_PIXEL_EVENTS;
  }, [providerTrackingSources, trackingSourceId]);

  const readFile = () => {
    if (!file) {
      notify("Choose a CSV or Excel file first", { type: "error" });
      return;
    }
    dispatch(
      reqToPreviewAudienceUpload({
        data: { file },
        onFailure: (error) => notify(describeAudienceError(error, "Couldn't read that file"), { type: "error" }),
      }),
    );
  };

  const submit = () => {
    if (!type) return;
    const trimmed = name.trim();
    if (!trimmed) {
      notify("Give this audience a name", { type: "error" });
      return;
    }

    const body: AdAudienceCreateBody = { name: trimmed, type, provider };

    if (type === "saved_targeting") {
      if (!targeting.locations.length) {
        notify("Choose at least one location", { type: "error" });
        return;
      }
      body.targeting = targeting;
    }
    if (type === "custom_crm") {
      if (!savedViewId) {
        notify("Choose a saved lead view", { type: "error" });
        return;
      }
      body.source = { saved_view_id: savedViewId };
    }
    if (type === "custom_upload") {
      if (!upload) {
        notify("Upload and check your file first", { type: "error" });
        return;
      }
      body.upload_id = upload.upload_id;
    }
    if (type === "lookalike") {
      if (!sourceAudienceId) {
        notify("Choose the audience to model this one on", { type: "error" });
        return;
      }
      body.source_audience_id = sourceAudienceId;
    }
    if (type === "retargeting") {
      if (!event.trim()) {
        notify("Choose the event to retarget on", { type: "error" });
        return;
      }
      body.retargeting = {
        event: event.trim(),
        window_days: windowDays,
        ...(trackingSourceId ? { tracking_source_id: trackingSourceId } : {}),
      };
    }

    dispatch(
      reqToCreateAdAudience({
        data: body,
        onSuccess: (created) => {
          notify(created.next || "Audience saved");
          onOpenChange(false);
          onCreated(created);
        },
        onFailure: (error) => {
          const code = audienceErrorCode(error);
          notify(describeAudienceError(error, "Couldn't save the audience"), { type: "error" });
          // A missing tracking source is the one refusal with somewhere to go,
          // so the dialog stays open on the retargeting form with the link to
          // Tracking sources in view.
          if (code === "NO_TRACKING_SOURCE") setStep("details");
        },
      }),
    );
  };

  const chosenType = types.find((item) => item.value === type);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{step === "type" ? "New audience" : (chosenType?.label ?? "New audience")}</DialogTitle>
          <DialogDescription>
            {step === "type"
              ? "Audiences are the groups of people your ads are shown to. Pick the kind you want to build."
              : (chosenType?.help ?? "")}
          </DialogDescription>
        </DialogHeader>

        {step === "type" && (
          <div className="grid gap-2 sm:grid-cols-2">
            {types.map((option) => (
              <TypeCard
                key={option.value}
                option={option}
                selected={type === option.value}
                onSelect={() => setType(option.value)}
              />
            ))}
          </div>
        )}

        {step === "details" && type && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="audience-name">Name</Label>
                <Input
                  id="audience-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Buyers who enquired this quarter"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="audience-provider">Ad platform</Label>
                <Select value={provider} onValueChange={(value) => setProvider(value as AdProvider)}>
                  <SelectTrigger id="audience-provider">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {platforms.map((item) => (
                      <SelectItem key={item.provider} value={item.provider}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {unsupportedReason && (
              <Alert variant="destructive">
                <CircleAlert aria-hidden />
                <AlertTitle>Not possible on this platform</AlertTitle>
                <AlertDescription>{unsupportedReason}</AlertDescription>
              </Alert>
            )}

            {type === "saved_targeting" && (
              <AdSetTargetingFields
                targeting={targeting}
                onChange={setTargeting}
                provider={provider === "google" ? "google" : "meta"}
              />
            )}

            {type === "custom_crm" && (
              <div className="space-y-4">
                <PrivacyNote>
                  Each lead is sent as a one-way hash (SHA-256) of its email address or mobile number, so the platform
                  can recognise someone it already knows without OrbitOps telling it who they are. Names, companies,
                  addresses and raw contact details are never sent, and the hashes are not kept once the audience is
                  built.
                </PrivacyNote>

                <div className="space-y-1.5">
                  <Label htmlFor="audience-view">Saved lead view</Label>
                  <Select value={savedViewId} onValueChange={setSavedViewId}>
                    <SelectTrigger id="audience-view">
                      <SelectValue placeholder={leadViews.views.length ? "Choose a saved view" : "No saved views yet"} />
                    </SelectTrigger>
                    <SelectContent>
                      {leadViews.views.map((view) => (
                        <SelectItem key={view.id} value={view.id}>
                          {view.name}
                          {view.visibility === "shared" ? " (shared)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!leadViews.views.length && !leadViews.isLoading && (
                    <p className="text-xs text-muted-foreground">
                      Save a filter on the{" "}
                      <Link className="underline" href={buildOrgRoute(org, pageRoutes.leads)}>
                        Leads
                      </Link>{" "}
                      list first, then build an audience from it.
                    </p>
                  )}
                </div>

                {crmPreviewLoading && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Counting the leads in that view…
                  </p>
                )}

                {crmPreviewError && (
                  <Alert variant="destructive">
                    <CircleAlert aria-hidden />
                    <AlertTitle>Couldn&apos;t count that view</AlertTitle>
                    <AlertDescription>{crmPreviewError}</AlertDescription>
                  </Alert>
                )}

                {crmPreview && !crmPreviewLoading && (
                  <Card>
                    <CardContent className="space-y-1 pt-6 text-sm">
                      <p className="flex items-center gap-2 font-medium">
                        <Users className="size-4 text-primary" aria-hidden />
                        {formatCount(crmPreview.matchable_leads)} of {formatCount(crmPreview.total_leads)} leads can be
                        matched
                      </p>
                      {crmPreview.skipped_leads > 0 && (
                        <p className="text-muted-foreground">
                          {formatCount(crmPreview.skipped_leads)} have no email address or mobile number, so they
                          can&apos;t be matched and won&apos;t be sent.
                        </p>
                      )}
                      {crmPreview.capped && (
                        <p className="text-muted-foreground">
                          Only the first {formatCount(crmPreview.cap)} will be sent.
                        </p>
                      )}
                      <p className="text-muted-foreground">{crmPreview.scope}</p>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {type === "custom_upload" && (
              <div className="space-y-4">
                <PrivacyNote>
                  Your file is read once, turned into one-way hashes (SHA-256) of the email addresses and phone numbers
                  in it, and then thrown away — it is never stored. Names and any other column are ignored entirely, and
                  the hashes are deleted once the audience is built.
                </PrivacyNote>

                <div className="space-y-1.5">
                  <Label htmlFor="audience-file">Customer list (CSV or Excel)</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id="audience-file"
                      type="file"
                      accept=".csv,.xlsx,text/csv"
                      className="max-w-sm"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    />
                    <Button variant="outline" onClick={readFile} disabled={!file || uploadLoading}>
                      {uploadLoading ? <Loader2 className="animate-spin" aria-hidden /> : <FileUp aria-hidden />}
                      Read and check
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Name one column &quot;Email&quot; or &quot;Phone&quot; so OrbitOps knows which to use.
                  </p>
                </div>

                {uploadError && (
                  <Alert variant="destructive">
                    <CircleAlert aria-hidden />
                    <AlertTitle>Couldn&apos;t read that file</AlertTitle>
                    <AlertDescription>{uploadError}</AlertDescription>
                  </Alert>
                )}

                {upload && (
                  <Card>
                    <CardContent className="space-y-1 pt-6 text-sm">
                      <p className="font-medium">{upload.file_name}</p>
                      <p>
                        {formatCount(upload.matched_rows)} of {formatCount(upload.total_rows)} rows can be matched
                      </p>
                      {upload.skipped_rows > 0 && (
                        <p className="text-muted-foreground">
                          {formatCount(upload.skipped_rows)} rows had no usable email address or phone number.
                        </p>
                      )}
                      <p className="text-muted-foreground">
                        Columns used: {[upload.email_column, upload.phone_column].filter(Boolean).join(", ") || "none"}
                      </p>
                      {upload.note && <p className="text-muted-foreground">{upload.note}</p>}
                      <p className="text-muted-foreground">{upload.privacy_note}</p>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {type === "lookalike" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="audience-source">Audience to model this on</Label>
                  <Select value={sourceAudienceId} onValueChange={setSourceAudienceId}>
                    <SelectTrigger id="audience-source">
                      <SelectValue
                        placeholder={lookalikeSources.length ? "Choose an audience" : "No built audiences yet"}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {lookalikeSources.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                          {item.size_known ? ` · ${item.size_label}` : " · size not reported yet"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!lookalikeSources.length && (
                    <p className="text-xs text-muted-foreground">
                      A lookalike is modelled on an audience the platform already holds, so build a custom audience
                      first and wait for it to finish.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    The platform needs a few hundred people in the source audience before it will model one. If it says
                    the source is too small, build a bigger one rather than retrying.
                  </p>
                </div>
              </div>
            )}

            {type === "retargeting" && (
              <div className="space-y-3">
                {providerTrackingSources.length === 0 ? (
                  <Alert>
                    <CircleAlert aria-hidden />
                    <AlertTitle>You need a tracking source first</AlertTitle>
                    <AlertDescription>
                      Retargeting means &quot;people who did something on your site&quot;, and only a pixel knows what
                      happened there. Add your pixel under{" "}
                      <Link
                        className="underline"
                        href={`${buildOrgRoute(org, pageRoutes.adsManagerAudiences)}?section=tracking`}
                      >
                        Tracking sources
                      </Link>{" "}
                      first, then come back.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="audience-pixel">Pixel</Label>
                      <Select value={trackingSourceId} onValueChange={setTrackingSourceId}>
                        <SelectTrigger id="audience-pixel">
                          <SelectValue placeholder="Choose a pixel" />
                        </SelectTrigger>
                        <SelectContent>
                          {providerTrackingSources.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.provider_label} · {item.external_pixel_id} · {item.status_label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="audience-event">Event</Label>
                      <div className="flex flex-wrap gap-1.5">
                        {eventOptions.map((option) => (
                          <Button
                            key={option}
                            type="button"
                            size="sm"
                            variant={event === option ? "default" : "outline"}
                            onClick={() => setEvent(option)}
                          >
                            {option}
                          </Button>
                        ))}
                      </div>
                      <Input
                        id="audience-event"
                        value={event}
                        onChange={(e) => setEvent(e.target.value)}
                        placeholder="e.g. AddToCart"
                        className="max-w-sm"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="audience-window">Look back (days)</Label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {RETARGETING_WINDOW_PRESETS.map((days) => (
                          <Button
                            key={days}
                            type="button"
                            size="sm"
                            variant={windowDays === days ? "default" : "outline"}
                            onClick={() => setWindowDays(days)}
                          >
                            {days}
                          </Button>
                        ))}
                      </div>
                      <Input
                        id="audience-window"
                        type="number"
                        min={RETARGETING_WINDOW_MIN}
                        max={RETARGETING_WINDOW_MAX}
                        value={windowDays}
                        onChange={(e) => setWindowDays(Number(e.target.value) || RETARGETING_WINDOW_MIN)}
                        className="max-w-28"
                      />
                      <p className="text-xs text-muted-foreground">
                        Anyone who fired that event on your site in this many days will be in the audience.
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {step === "type" ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => setStep("details")} disabled={!type}>
                Continue
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setStep("type")} disabled={isSaving}>
                Back
              </Button>
              <Button onClick={submit} disabled={isSaving || !!unsupportedReason}>
                {isSaving && <Loader2 className="animate-spin" aria-hidden />}
                {chosenType?.reaches_platform ? "Save and build" : "Save audience"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
