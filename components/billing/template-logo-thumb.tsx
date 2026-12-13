"use client";

import { useEffect, useState } from "react";
import { ImageIcon } from "lucide-react";

import { useAppDispatch } from "@/lib/store/hooks";
import { reqToGetInvoiceTemplateLogoLink } from "@/lib/store/slices/invoiceTemplatesSlice";

// One template's logo in the list. The file is private, so it is reached through a
// short-lived signed link asked for per row rather than a stored URL. The link is not
// kept in the slice: it expires, and a stale one in a re-render would show a broken
// image.
export function TemplateLogoThumb({
  templateId,
  // Changes when the template is saved, so a replaced logo is fetched again instead of
  // being served from the browser's cache.
  version,
  name,
}: {
  templateId: string;
  version: string | null;
  name: string;
}) {
  const dispatch = useAppDispatch();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    dispatch(
      reqToGetInvoiceTemplateLogoLink({
        data: { id: templateId },
        onSuccess: (result) => {
          if (live) setUrl(result.url || null);
        },
        // A thumbnail that will not load is not worth an error on this screen: the box
        // falls back to its placeholder and the rest of the row still reads.
        onFailure: () => {
          if (live) setFailed(true);
        },
      }),
    );
    return () => {
      live = false;
    };
  }, [dispatch, templateId, version]);

  return (
    <div className="grid size-10 place-items-center overflow-hidden rounded border border-border bg-muted/40">
      {url && !failed ? (
        // A signed link that expires, so next/image has nothing to optimise and would
        // reject it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={`${name} logo`}
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
      )}
    </div>
  );
}
