"use client";

import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { ImageIcon, Trash2, Upload } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToDeleteInvoiceTemplateLogo,
  reqToGetInvoiceTemplateLogoLink,
  reqToUploadInvoiceTemplateLogo,
} from "@/lib/store/slices/invoiceTemplatesSlice";
import { templateErrorMessage } from "@/lib/invoice-templates/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

// The API recognises the image from its bytes and enforces the size limit; this only
// catches the obvious mistakes before anything is sent. SVG is deliberately absent:
// the PDF cannot draw one.
const LOGO_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

// The logo on one template. Only available once the template exists, because the upload
// goes to the template's own route — so a brand-new template is saved first and the
// logo added on the next open, which the empty state says plainly.
export function TemplateLogoField({
  templateId,
  hasLogo,
  // Changes whenever the template is saved, so a replaced logo is re-fetched instead of
  // being served from the browser's cache.
  version,
  canManage,
  onChanged,
}: {
  templateId: string | null;
  hasLogo: boolean;
  version: string | null;
  canManage: boolean;
  onChanged?: () => void;
}) {
  const dispatch = useAppDispatch();
  const { isUploading } = useAppSelector((state) => state.invoiceTemplates);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A preview made in the browser before uploading; released when replaced.
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  // The stored logo is only ever reached through a short-lived signed link, never a
  // stored URL, so it is asked for each time the template or its version changes.
  useEffect(() => {
    if (!templateId || !hasLogo) {
      setLink(null);
      return;
    }
    let live = true;
    dispatch(
      reqToGetInvoiceTemplateLogoLink({
        data: { id: templateId },
        onSuccess: (result) => {
          if (live) setLink(result.url || null);
        },
        // A logo that will not load is not worth an error on a form about colours:
        // the box falls back to its placeholder.
        onFailure: () => {
          if (live) setLink(null);
        },
      }),
    );
    return () => {
      live = false;
    };
  }, [dispatch, templateId, hasLogo, version]);

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!chosen) return;
    if (!LOGO_TYPES.includes(chosen.type)) {
      setError("The logo must be an image: JPG, PNG, GIF or WebP. SVG isn't accepted.");
      return;
    }
    setError(null);
    setFile(chosen);
  };

  const upload = async () => {
    if (!file || !templateId) return;
    setError(null);
    const action = await dispatch(
      reqToUploadInvoiceTemplateLogo({
        data: { id: templateId, file },
        onFailure: (failure) => setError(templateErrorMessage(failure, "Couldn't upload that logo.")),
      }),
    );
    if (reqToUploadInvoiceTemplateLogo.fulfilled.match(action)) {
      notify("Logo saved.", { type: "success" });
      setFile(null);
      onChanged?.();
    }
  };

  const remove = async () => {
    if (!templateId) return;
    setError(null);
    const action = await dispatch(
      reqToDeleteInvoiceTemplateLogo({
        data: { id: templateId },
        onFailure: (failure) => setError(templateErrorMessage(failure, "Couldn't remove that logo.")),
      }),
    );
    if (reqToDeleteInvoiceTemplateLogo.fulfilled.match(action)) {
      notify("Logo removed.", { type: "success" });
      setLink(null);
      onChanged?.();
    }
  };

  return (
    <div className="space-y-2">
      <Label>Logo</Label>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted/40">
          {preview ? (
            // A local object URL for the preview only, so next/image has nothing to
            // optimise and would reject it.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Preview of the new logo" className="size-full object-contain" />
          ) : link ? (
            // A signed link that expires, for the same reason.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={link} alt="This template's logo" className="size-full object-contain" />
          ) : (
            <ImageIcon className="size-7 text-muted-foreground" aria-hidden />
          )}
        </div>

        <div className="min-w-0 space-y-2">
          {!templateId ? (
            <p className="text-sm text-muted-foreground">
              Save this template first, then open it again to add a logo.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={input}
                  type="file"
                  accept={LOGO_TYPES.join(",")}
                  onChange={choose}
                  className="hidden"
                  aria-hidden
                  tabIndex={-1}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => input.current?.click()}
                  disabled={!canManage || isUploading}
                >
                  <Upload className="size-4" aria-hidden /> {hasLogo || file ? "Choose another" : "Choose an image"}
                </Button>
                {file && (
                  <Button type="button" size="sm" onClick={upload} disabled={!canManage || isUploading}>
                    {isUploading ? "Uploading…" : "Upload"}
                  </Button>
                )}
                {hasLogo && !file && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={remove}
                    disabled={!canManage || isUploading}
                  >
                    <Trash2 className="size-4" aria-hidden /> Remove
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                JPG, PNG, GIF or WebP. It is drawn at the top left of the invoice, so a wide logo reads best.
                {file ? " Press Upload to save it." : ""}
              </p>
            </>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
      </div>
    </div>
  );
}
