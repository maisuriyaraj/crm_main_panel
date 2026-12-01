"use client";

import { useEffect, useState } from "react";
import { FileWarning, ImageIcon, Loader2, Video } from "lucide-react";

import { fetchPreviewUrl } from "@/lib/ads/creatives";
import { cn } from "@/lib/utils";

// Shows a creative's file. The link is signed and expires in minutes, so it is
// asked for when the preview is on screen and kept in this component's own
// state only — never in Redux, never in storage, never written into the page's
// markup for longer than it is valid.
//
// A video is shown as its own poster frame rather than played: the grid is for
// recognising a creative, not for watching it. `preload="metadata"` means the
// browser fetches only enough to draw the first frame.
export function AdCreativePreview({
  creativeId,
  cardId,
  kind,
  className,
  controls = false,
}: {
  creativeId: string;
  // A carousel's preview is one of its cards, named here.
  cardId?: string | null;
  kind: "image" | "video";
  className?: string;
  // The detail view plays the video; the grid only shows its first frame.
  controls?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setUrl(null);
    setFailed(false);
    fetchPreviewUrl(creativeId, cardId)
      .then((result) => {
        if (live) setUrl(result.url);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [creativeId, cardId]);

  const frame = cn("flex items-center justify-center overflow-hidden rounded-md bg-muted", className);

  if (failed) {
    return (
      <div className={frame}>
        <div className="flex flex-col items-center gap-1 p-4 text-center text-muted-foreground">
          <FileWarning className="size-5" aria-hidden />
          <span className="text-xs">Preview unavailable</span>
        </div>
      </div>
    );
  }

  if (!url) {
    return (
      <div className={frame}>
        <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
        <span className="sr-only">Loading preview</span>
      </div>
    );
  }

  if (kind === "video") {
    return (
      <div className={frame}>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          src={url}
          controls={controls}
          preload="metadata"
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className={frame}>
      {/* A signed, expiring link to a private file: Next's image optimizer
          would cache it, so a plain img tag is deliberate here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" className="size-full object-contain" onError={() => setFailed(true)} />
    </div>
  );
}

// The icon shown where a file cannot be previewed at all.
export function AdCreativeKindIcon({ kind }: { kind: "image" | "video" }) {
  return kind === "video" ? <Video className="size-4" aria-hidden /> : <ImageIcon className="size-4" aria-hidden />;
}
