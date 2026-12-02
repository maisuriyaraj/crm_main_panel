"use client";

import { useEffect, useState } from "react";
import { Loader2, Tags } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { TagInput } from "@/components/leads/tag-input";

interface BulkTagsDialogProps {
  // How many leads the change will touch, and whether that is "everything
  // matching the filters" rather than a few ticked rows.
  count: number;
  allMatching: boolean;
  isSaving?: boolean;
  onApply: (change: { add: string[]; remove: string[] }) => void;
}

// LD-A4's add/remove tags, for the leads the member has selected. Two inputs,
// because the API takes a change rather than a list: tags named here are added
// to each lead and the ones named below are taken off, and whatever else each
// lead already carries is left alone. That is the only sensible meaning for a
// batch — two hundred leads do not share one list of tags.
export function BulkTagsDialog({ count, allMatching, isSaving = false, onApply }: BulkTagsDialogProps) {
  const [open, setOpen] = useState(false);
  const [add, setAdd] = useState<string[]>([]);
  const [remove, setRemove] = useState<string[]>([]);

  // A fresh pair of empty inputs each time it opens, so the previous change is
  // never applied twice by accident.
  useEffect(() => {
    if (open) {
      setAdd([]);
      setRemove([]);
    }
  }, [open]);

  const nothingToDo = add.length === 0 && remove.length === 0;
  const scope = allMatching
    ? `all ${count.toLocaleString("en-IN")} matching lead(s)`
    : `${count} selected lead(s)`;

  const submit = () => {
    if (nothingToDo) return;
    onApply({ add, remove });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8">
          <Tags className="h-4 w-4" />
          Tags
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tags for {scope}</DialogTitle>
          <DialogDescription>
            Tags you add are added to every selected lead. Tags you remove are taken off the ones that
            have them. Any other tags a lead already has stay as they are.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Add these tags</Label>
            <TagInput value={add} onChange={setAdd} placeholder="Type a tag and press Enter..." />
          </div>

          <div className="space-y-2">
            <Label>Remove these tags</Label>
            <TagInput value={remove} onChange={setRemove} placeholder="Type a tag and press Enter..." />
            <p className="text-xs text-muted-foreground">
              A lead that doesn&apos;t have the tag is left untouched. Upper and lower case don&apos;t matter.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} disabled={nothingToDo || isSaving}>
            {isSaving ? <Loader2 className="animate-spin" /> : null}
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
