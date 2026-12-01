"use client";

import { Images, Layers, Pencil, Trash2 } from "lucide-react";

import {
  PLATFORM_LABELS,
  ctrPlaceholder,
  formatBytes,
  formatDuration,
  type AdCreative,
} from "@/lib/ads/creatives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AdCreativePreview } from "@/components/ads/creative-preview";

// One creative in the library grid (AD-CR2): its preview, its name, its format
// badge and its CTR.
//
// The CTR is deliberately a placeholder. A creative has no click-through rate
// until it is used on an ad, and ads do not exist in this product yet, so the
// card says "Not linked yet" rather than showing a 0% that would read as a
// creative that nobody clicks.
export function AdCreativeCardTile({
  creative,
  canManage,
  onOpen,
  onDelete,
}: {
  creative: AdCreative;
  canManage: boolean;
  onOpen: (creative: AdCreative) => void;
  onDelete: (creative: AdCreative) => void;
}) {
  const isCarousel = creative.type === "carousel";
  // A carousel's preview is its first card; a single creative previews itself.
  const previewKind: "image" | "video" = isCarousel
    ? creative.cards[0]?.mime?.startsWith("video/")
      ? "video"
      : "image"
    : creative.type === "video"
      ? "video"
      : "image";

  const measurements = isCarousel ? creative.cards[0] : creative.file;
  const dimensions = measurements?.width && measurements?.height ? `${measurements.width}×${measurements.height}` : null;
  const duration = formatDuration(measurements?.durationMs ?? null);
  const bytes = isCarousel
    ? creative.cards.reduce((sum, card) => sum + card.bytes, 0)
    : (creative.file?.bytes ?? 0);

  return (
    <Card className="flex flex-col overflow-hidden">
      <button
        type="button"
        onClick={() => onOpen(creative)}
        className="group relative block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Open ${creative.name}`}
      >
        <AdCreativePreview
          creativeId={creative.id}
          cardId={isCarousel ? creative.previewCardId : null}
          kind={previewKind}
          className="aspect-square w-full"
        />
        {/* A carousel shows how many cards sit behind the one on top, so the
            grid never looks like it lost the rest. */}
        {isCarousel ? (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-background/90 px-2 py-1 text-xs font-medium shadow">
            <Layers className="size-3" aria-hidden />
            {creative.cardCount} cards
          </span>
        ) : null}
      </button>

      <CardContent className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-2 text-sm font-medium" title={creative.name}>
            {creative.name}
          </p>
          <Badge variant="secondary" className="shrink-0">
            {creative.formatLabel}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {creative.platformTargets.map((platform) => (
            <Badge key={platform} variant="outline" className="font-normal">
              {PLATFORM_LABELS[platform]}
            </Badge>
          ))}
        </div>

        <p className="text-xs text-muted-foreground">
          {[dimensions, duration, bytes ? formatBytes(bytes) : null].filter(Boolean).join(" · ")}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <span
            className="inline-flex items-center gap-1 text-xs text-muted-foreground"
            title={
              creative.ctr == null
                ? "A creative gets a click-through rate once it is used on an ad."
                : undefined
            }
          >
            <Images className="size-3" aria-hidden />
            {ctrPlaceholder(creative)}
          </span>
          {canManage ? (
            <span className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => onOpen(creative)} aria-label={`Edit ${creative.name}`}>
                <Pencil className="size-4" aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onDelete(creative)}
                aria-label={`Delete ${creative.name}`}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
