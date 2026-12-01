"use client";

import { useEffect, useState } from "react";
import { CircleAlert, Images, Upload } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { describeCreativeError, type AdCreative, type AdCreativePlatform, type AdCreativeType } from "@/lib/ads/creatives";
import {
  reqToDeleteAdCreative,
  reqToGetAdCreativeSpecs,
  reqToGetAdCreatives,
} from "@/lib/store/slices/adCreativesSlice";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { notify } from "@/lib/commonFunctions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { AdCreativeCardTile } from "@/components/ads/creative-card";
import { AdCreativeDetailDialog } from "@/components/ads/creative-detail-dialog";
import { AdCreativeUploadDialog } from "@/components/ads/creative-upload-dialog";

const ALL = "__all__";

const TYPE_FILTERS: { value: string; label: string }[] = [
  { value: ALL, label: "All formats" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "carousel", label: "Carousels" },
];

// The Creatives tab (SRS 6.7): the library grid, the upload dialog, and one
// creative up close.
//
// Reading needs `ads.view` and changing needs `ads.manage`, which is what the
// API checks, so a member with only `ads.view` sees the whole library and none
// of the buttons that change it.
export function AdCreativesLibrary({ availablePlatforms }: { availablePlatforms: AdCreativePlatform[] }) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const canManage = can("ads.manage");
  const { items, pagination, ctrNote, isLoading, error, specs } = useAppSelector((state) => state.adCreatives);

  const [type, setType] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [opened, setOpened] = useState<AdCreative | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdCreative | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = (nextPage = page, nextType = type) =>
    dispatch(
      reqToGetAdCreatives({
        data: { page: nextPage, type: nextType === ALL ? undefined : (nextType as AdCreativeType) },
      }),
    );

  useEffect(() => {
    load(page, type);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, type]);

  // The platform limits a file is pre-checked against. They are a code constant
  // on the API, so they are fetched once rather than with every page.
  useEffect(() => {
    if (!specs) dispatch(reqToGetAdCreativeSpecs({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The open creative comes from the list, so an edit that lands shows straight
  // away without a second request.
  const shownOpen = opened ? (items.find((item) => item.id === opened.id) ?? opened) : null;

  const confirmDelete = () => {
    if (!pendingDelete) return;
    setDeleting(true);
    dispatch(
      reqToDeleteAdCreative({
        data: { id: pendingDelete.id },
        onSuccess: () => {
          setDeleting(false);
          notify(`${pendingDelete.name} deleted`, { type: "success" });
          setPendingDelete(null);
          if (opened?.id === pendingDelete.id) setOpened(null);
        },
        onFailure: (failure) => {
          setDeleting(false);
          // A creative on a live ad cannot be deleted. That cannot happen yet —
          // nothing links a creative to an ad — but the answer is handled, so it
          // reads properly the day it can.
          notify(describeCreativeError(failure, "The creative could not be deleted."), { type: "error" });
          setPendingDelete(null);
        },
      }),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Creative library</h2>
          <p className="text-sm text-muted-foreground">
            The pictures, videos and carousels your ads are made of. {pagination.total}{" "}
            {pagination.total === 1 ? "creative" : "creatives"}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={type}
            onValueChange={(value) => {
              setType(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[160px]" aria-label="Filter by format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPE_FILTERS.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {canManage ? (
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="mr-2 size-4" aria-hidden />
              Upload media
            </Button>
          ) : null}
        </div>
      </div>

      {ctrNote ? <p className="text-xs text-muted-foreground">{ctrNote}</p> : null}

      {error ? (
        <Alert variant="destructive">
          <CircleAlert className="size-4" aria-hidden />
          <AlertTitle>The library could not be loaded</AlertTitle>
          <AlertDescription>
            {error}{" "}
            <Button variant="link" className="h-auto p-0" onClick={() => load()}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {isLoading && items.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-72 w-full rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 && !error ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <Images className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-2 text-sm font-medium">No creatives yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {canManage
              ? "Upload a picture, a video or a carousel to start your library."
              : "Nobody has added a creative to this library yet."}
          </p>
          {canManage ? (
            <Button className="mt-4" onClick={() => setUploadOpen(true)}>
              <Upload className="mr-2 size-4" aria-hidden />
              Upload media
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((creative) => (
            <AdCreativeCardTile
              key={creative.id}
              creative={creative}
              canManage={canManage}
              onOpen={setOpened}
              onDelete={setPendingDelete}
            />
          ))}
        </div>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      {canManage ? (
        <AdCreativeUploadDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          specs={specs}
          availablePlatforms={availablePlatforms}
          onUploaded={() => {
            // Back to the first page, where the new creative is: the list is
            // newest first.
            setPage(1);
            load(1, type);
          }}
        />
      ) : null}

      <AdCreativeDetailDialog
        creative={shownOpen}
        open={!!shownOpen}
        onOpenChange={(next) => {
          if (!next) setOpened(null);
        }}
        canManage={canManage}
      />

      <AlertDialog open={!!pendingDelete} onOpenChange={(next) => (next ? null : setPendingDelete(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this creative?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.name} will be removed from your library and its{" "}
              {pendingDelete?.type === "carousel" ? "card files" : "file"} deleted, freeing up the storage. This
              can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={deleting}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
