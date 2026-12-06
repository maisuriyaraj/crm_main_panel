"use client";

import { useEffect, useState } from "react";
import { Check, CircleAlert, Upload } from "lucide-react";

import { cn } from "@/lib/utils";
import { notify } from "@/lib/commonFunctions";
import { describeCreativeError, type AdCreative, type AdCreativePlatform } from "@/lib/ads/creatives";
import type { CampaignDraft } from "@/lib/ads/campaign-drafts";
import type { CampaignStepBody } from "@/lib/store/slices/adCampaignDraftsSlice";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetAdCreativeSpecs, reqToGetAdCreatives } from "@/lib/store/slices/adCreativesSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AdCreativePreview } from "@/components/ads/creative-preview";
import { AdCreativeUploadDialog } from "@/components/ads/creative-upload-dialog";

// The Creative step: which image, video or carousel this campaign runs.
//
// The creative library already owns the file, the headline and the body text,
// so this step points at one rather than asking for them again. Uploading a new
// one opens the library's own upload dialog, which is where the platform size
// and length checks live — there is no second copy of them here.
export function CampaignCreativeStep({
  draft,
  onReady,
  availablePlatforms,
}: {
  draft: CampaignDraft;
  onReady: (body: CampaignStepBody | null) => void;
  availablePlatforms: AdCreativePlatform[];
}) {
  const dispatch = useAppDispatch();
  const { items, isLoading, error, specs } = useAppSelector((state) => state.adCreatives);
  const [chosen, setChosen] = useState<string | null>(draft.creative?.id ?? null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const load = () =>
    dispatch(
      reqToGetAdCreatives({
        data: { limit: 50 },
        onFailure: (failure) => notify(describeCreativeError(failure, "Couldn't load the creative library"), { type: "error" }),
      }),
    );

  useEffect(() => {
    load();
    if (!specs) dispatch(reqToGetAdCreativeSpecs({ data: null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    onReady(chosen ? { creative_id: chosen } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen]);

  // A creative still being processed cannot go on a campaign: the API refuses
  // it, so it is shown as not pickable rather than hidden, which would look
  // like the upload was lost.
  const pickable = (creative: AdCreative) => creative.status === "ready";

  // The ones built for this platform come first, but none is hidden: the API
  // accepts any ready creative, and a library that silently drops items looks
  // like it lost them. The odd one out is labelled instead.
  const aimedHere = (creative: AdCreative) =>
    creative.platformTargets.includes(draft.provider as AdCreativePlatform);
  const ordered = [...items].sort((a, b) => Number(aimedHere(b)) - Number(aimedHere(a)));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Pick the creative this campaign will run on {draft.provider_name}. It comes from your
        creative library, so the same image and copy can be used on more than one campaign.
      </p>

      {error ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Couldn&apos;t load the creative library</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {isLoading && !items.length ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="aspect-square w-full" />
          <Skeleton className="aspect-square w-full" />
          <Skeleton className="aspect-square w-full" />
        </div>
      ) : null}

      {!isLoading && ordered.length === 0 ? (
        <Alert>
          <CircleAlert aria-hidden />
          <AlertTitle>Your creative library is empty</AlertTitle>
          <AlertDescription>
            Upload an image or a video aimed at {draft.provider_name} to use it here.
          </AlertDescription>
        </Alert>
      ) : null}

      {ordered.length ? (
        <ul className="grid gap-3 sm:grid-cols-3">
          {ordered.map((creative) => {
            const isChosen = chosen === creative.id;
            const ready = pickable(creative);
            return (
              <li key={creative.id}>
                <Card
                  className={cn(
                    "overflow-hidden transition-colors",
                    isChosen && "border-primary ring-2 ring-primary/40",
                    !ready && "opacity-60",
                  )}
                >
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => setChosen(creative.id)}
                    aria-pressed={isChosen}
                    className="relative block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
                  >
                    <AdCreativePreview
                      creativeId={creative.id}
                      cardId={creative.type === "carousel" ? creative.previewCardId : null}
                      kind={creative.type === "video" ? "video" : "image"}
                      className="aspect-square w-full"
                    />
                    {isChosen ? (
                      <span
                        className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow"
                        aria-hidden
                      >
                        <Check className="size-3.5" />
                      </span>
                    ) : null}
                  </button>
                  <CardContent className="space-y-1 p-3">
                    <p className="line-clamp-2 text-sm font-medium" title={creative.name}>
                      {creative.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary">{creative.formatLabel}</Badge>
                      {!ready ? (
                        <Badge variant="outline">
                          {creative.status === "processing" ? "Still processing" : "Upload failed"}
                        </Badge>
                      ) : null}
                      {ready && !aimedHere(creative) ? (
                        <Badge variant="outline">Not built for {draft.provider_name}</Badge>
                      ) : null}
                    </div>
                    {creative.headline ? (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{creative.headline}</p>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : null}

      <Button variant="outline" onClick={() => setUploadOpen(true)}>
        <Upload aria-hidden /> Upload a new creative
      </Button>

      <AdCreativeUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        specs={specs}
        availablePlatforms={availablePlatforms}
        onUploaded={() => {
          setUploadOpen(false);
          load();
        }}
      />
    </div>
  );
}
