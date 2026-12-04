"use client";

import { useEffect, useState } from "react";
import { CircleAlert, Loader2, Plus, RefreshCw, Target, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { notify } from "@/lib/commonFunctions";
import { formatDay } from "@/lib/ads/format";
import {
  COMMON_PIXEL_EVENTS,
  TRACKING_BADGE,
  describeAudienceError,
  type AdTrackingProvider,
  type AdTrackingSource,
} from "@/lib/ads/audiences";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToAddAdTrackingSource,
  reqToCheckAdTrackingSource,
  reqToDeleteAdTrackingSource,
  reqToGetAdTrackingSources,
} from "@/lib/store/slices/adAudiencesSlice";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Pixel and conversion tracking sources (SRS 6.8, AD-AU3).
//
// A source is typed in rather than discovered, because a pixel very often
// belongs to a business that has never connected an ad account here — an
// agency's pixel, or a tag added by whoever built the website.
//
// The status badge has four states, not the three the requirement names. The
// fourth, Unknown, is the one that matters: until something has actually asked
// the platform, nothing here knows whether a pixel works, and showing Active
// because somebody typed an id would tell them their conversions are being
// recorded on no evidence at all.

function StatusBadge({ source }: { source: AdTrackingSource }) {
  const badge = TRACKING_BADGE[source.status];
  // The note from the last check wins when there is one: it says what the
  // platform actually reported, while the help text only says what the status
  // means in general.
  const detail = source.status_note || source.status_help || source.status_label;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className={cn("cursor-help", badge.className)}>
            {source.status_label}
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{detail}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function AddSourceDialog({
  open,
  onOpenChange,
  providers,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  providers: { value: AdTrackingProvider; label: string; can_check: boolean }[];
  onAdded: () => void;
}) {
  const dispatch = useAppDispatch();
  const { trackingSaving } = useAppSelector((state) => state.adAudiences);
  const [provider, setProvider] = useState<AdTrackingProvider>("meta");
  const [pixelId, setPixelId] = useState("");
  const [events, setEvents] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setProvider("meta");
    setPixelId("");
    setEvents([]);
  }, [open]);

  const toggleEvent = (event: string) =>
    setEvents((current) => (current.includes(event) ? current.filter((item) => item !== event) : [...current, event]));

  const chosen = providers.find((item) => item.value === provider);

  const submit = () => {
    const id = pixelId.trim();
    if (!id) {
      notify("Enter the pixel or tag id", { type: "error" });
      return;
    }
    dispatch(
      reqToAddAdTrackingSource({
        data: { provider, external_pixel_id: id, ...(events.length ? { events_tracked: events } : {}) },
        onSuccess: () => {
          notify("Tracking source added");
          onOpenChange(false);
          onAdded();
        },
        onFailure: (error) => notify(describeAudienceError(error, "Couldn't add that tracking source"), { type: "error" }),
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add tracking source</DialogTitle>
          <DialogDescription>
            Tell OrbitOps which pixel or conversion tag your site uses, so it can report whether it is working and so
            retargeting audiences can be built from its events.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="tracking-provider">Platform</Label>
            <Select value={provider} onValueChange={(value) => setProvider(value as AdTrackingProvider)}>
              <SelectTrigger id="tracking-provider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {providers.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {chosen && !chosen.can_check && (
              <p className="text-xs text-muted-foreground">
                OrbitOps has no {chosen.label} connection, so it can list this source but never check it. It will stay
                Unknown.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tracking-pixel-id">Pixel or tag id</Label>
            <Input
              id="tracking-pixel-id"
              value={pixelId}
              onChange={(event) => setPixelId(event.target.value)}
              placeholder="e.g. 123456789012345"
            />
            <p className="text-xs text-muted-foreground">
              Adding it here does not install anything on your website. It only tells OrbitOps what to look for.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Events it tracks (optional)</Label>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_PIXEL_EVENTS.map((event) => (
                <Button
                  key={event}
                  type="button"
                  size="sm"
                  variant={events.includes(event) ? "default" : "outline"}
                  onClick={() => toggleEvent(event)}
                >
                  {event}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Your own note of what the pixel sends. Once OrbitOps can check the pixel, what the platform actually
              reports replaces this.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={trackingSaving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={trackingSaving}>
            {trackingSaving && <Loader2 className="animate-spin" aria-hidden />} Add source
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AdTrackingSourcesPanel() {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const {
    trackingSources,
    trackingProviders,
    trackingNote,
    trackingLoading,
    trackingError,
    trackingCheckingId,
    trackingDeletingId,
  } = useAppSelector((state) => state.adAudiences);

  const canManage = can("ads.manage");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<AdTrackingSource | null>(null);

  const load = () => dispatch(reqToGetAdTrackingSources({ data: null }));

  useEffect(() => {
    dispatch(reqToGetAdTrackingSources({ data: null }));
  }, [dispatch]);

  const check = (source: AdTrackingSource) =>
    dispatch(
      reqToCheckAdTrackingSource({
        data: { id: source.id },
        // A check that could not be made is a normal answer, not a failure: the
        // API says why in plain words and the stored status is left alone.
        onSuccess: (result) =>
          notify(result.checked ? result.message || "Checked" : result.message || "This source could not be checked", {
            type: result.checked ? "success" : "info",
          }),
        onFailure: (error) => notify(describeAudienceError(error, "Couldn't check that tracking source"), { type: "error" }),
      }),
    );

  const confirmRemove = () => {
    if (!removing) return;
    const source = removing;
    setRemoving(null);
    dispatch(
      reqToDeleteAdTrackingSource({
        data: { id: source.id },
        onSuccess: () => notify("Tracking source removed"),
        onFailure: (error) => notify(describeAudienceError(error, "Couldn't remove that tracking source"), { type: "error" }),
      }),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Target className="size-5 text-primary" aria-hidden /> Tracking sources
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The pixels and conversion tags your site uses, and whether each one is working.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add tracking source
          </Button>
        )}
      </div>

      {trackingNote && <p className="text-sm text-muted-foreground">{trackingNote}</p>}

      {trackingError && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Something went wrong</AlertTitle>
          <AlertDescription>{trackingError}</AlertDescription>
        </Alert>
      )}

      {trackingLoading && trackingSources.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading your tracking sources…
        </p>
      )}

      {!trackingLoading && trackingSources.length === 0 && (
        <Card>
          <CardContent className="space-y-3 pt-6 text-center">
            <p className="font-medium">No tracking sources yet.</p>
            <p className="text-sm text-muted-foreground">
              Add the pixel or tag id your website already uses. You need one before you can build a retargeting
              audience.
            </p>
            {canManage && (
              <Button onClick={() => setAdding(true)}>
                <Plus aria-hidden /> Add tracking source
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {trackingSources.map((source) => (
        <Card key={source.id}>
          <CardContent className="flex flex-wrap items-start justify-between gap-3 pt-6">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold">{source.provider_label}</h3>
                <StatusBadge source={source} />
              </div>
              <p className="font-mono text-sm text-muted-foreground">{source.external_pixel_id}</p>
              <p className="text-sm text-muted-foreground">
                {source.events_tracked.length
                  ? `Events: ${source.events_tracked.join(", ")}`
                  : "No events recorded for this source yet."}
              </p>
              <p className="text-xs text-muted-foreground">
                {source.last_checked_at
                  ? `Last checked ${formatDay(source.last_checked_at)}`
                  : "Never checked by OrbitOps."}
              </p>
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                {source.can_check && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => check(source)}
                    disabled={trackingCheckingId === source.id}
                  >
                    {trackingCheckingId === source.id ? (
                      <Loader2 className="animate-spin" aria-hidden />
                    ) : (
                      <RefreshCw aria-hidden />
                    )}
                    Check status
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRemoving(source)}
                  disabled={trackingDeletingId === source.id}
                >
                  {trackingDeletingId === source.id ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : (
                    <Trash2 aria-hidden />
                  )}
                  Remove
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      <AddSourceDialog open={adding} onOpenChange={setAdding} providers={trackingProviders} onAdded={load} />

      <AlertDialog open={!!removing} onOpenChange={(next) => !next && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this tracking source?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing
                ? `${removing.provider_label} ${removing.external_pixel_id} will be taken off this list. Nothing changes on your website, and nothing changes at the ad platform. A retargeting audience built on it has to be removed first.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRemove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
