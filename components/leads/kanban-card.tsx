"use client";

import { useDraggable } from "@dnd-kit/core";
import { Phone } from "lucide-react";

import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CALL_STATUS_LABEL, hasNoName, leadDisplayName, resolveOwnerName, type Lead, type LeadOwner } from "@/lib/leads/types";

// The coloured call indicator (LD-A6): green answered, yellow a follow-up is
// pending, red not answered, grey never called.
const CALL_DOT: Record<Lead["lastCallStatus"], string> = {
  answered: "bg-chart-2",
  follow_up: "bg-chart-4",
  not_answered: "bg-destructive",
  none: "bg-muted-foreground",
};

// The same outcome colours as the dot, for the phone icon beside the number.
const CALL_TEXT: Record<Lead["lastCallStatus"], string> = {
  answered: "text-chart-2",
  follow_up: "text-chart-4",
  not_answered: "text-destructive",
  none: "text-muted-foreground",
};

const TEMPERATURE_DOT: Record<Lead["temperature"], string> = {
  hot: "bg-destructive",
  warm: "bg-chart-4",
  cold: "bg-chart-2",
};

const initials = (name: string) =>
  name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

interface KanbanCardProps {
  lead: Lead;
  owners: LeadOwner[];
  onOpen: (leadId: string) => void;
  dragOverlay?: boolean;
  // The Grid view shows the same card where there is nothing to drop onto, so
  // the card does not drag there and the cursor says so. The content is
  // identical: a lead must look the same wherever it is browsed.
  static?: boolean;
}

export function KanbanCard({ lead, owners, onOpen, dragOverlay, static: isStatic }: KanbanCardProps) {
  // `inert` covers both cases that must not drag: the overlay being rendered
  // for a card already in flight, and a card in the grid.
  const inert = dragOverlay || isStatic;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
    disabled: inert,
  });

  return (
    <Card
      ref={inert ? undefined : setNodeRef}
      {...(inert ? {} : listeners)}
      {...(inert ? {} : attributes)}
      onClick={() => onOpen(lead.id)}
      className={cn(
        "py-3 shadow-sm transition-shadow hover:shadow-md",
        isStatic ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
        isDragging && !inert && "touch-none opacity-0",
      )}
    >
      <CardContent className="space-y-2 px-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            {/* A lead needs only one of a name, an email or a mobile, so some
                have no name; the card says so rather than showing nothing. */}
            <p className={cn("text-sm font-medium leading-tight", hasNoName(lead) && "font-normal text-muted-foreground")}>
              {leadDisplayName(lead)}
            </p>
            {lead.companyName && (
              <p className="truncate text-xs text-muted-foreground" title={lead.companyName}>
                {lead.companyName}
              </p>
            )}
          </div>
          <div className="mt-1 flex shrink-0 items-center gap-1">
            {lead.mobile && (
              <span
                className={cn("h-2 w-2 rounded-full", CALL_DOT[lead.lastCallStatus ?? "none"])}
                title={CALL_STATUS_LABEL[lead.lastCallStatus ?? "none"]}
              />
            )}
            <span
              className={cn("h-2 w-2 rounded-full", TEMPERATURE_DOT[lead.temperature])}
              title={`${lead.temperature} lead`}
            />
          </div>
        </div>

        {/* The mobile is on the card so a card is enough to make the call, and
            it is a link rather than text for the same reason. The click must not
            also open the lead. */}
        {lead.mobile && (
          <a
            href={`tel:${lead.mobile}`}
            onClick={(event) => event.stopPropagation()}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"
          >
            <Phone className={cn("h-3 w-3", CALL_TEXT[lead.lastCallStatus ?? "none"])} />
            {lead.mobile}
          </a>
        )}

        {lead.sourceName && (
          <p className="truncate text-xs text-muted-foreground" title={`Source: ${lead.sourceName}`}>
            {lead.sourceName}
          </p>
        )}

        {typeof lead.value === "number" && (
          <p className="text-sm font-semibold">₹{lead.value.toLocaleString("en-IN")}</p>
        )}

        <div className="flex items-center justify-between">
          <div className="flex flex-wrap gap-1">
            {lead.tags.slice(0, 2).map((tag) => (
              <Badge key={tag} variant="outline" className="px-1.5 py-0 text-[10px]">
                {tag}
              </Badge>
            ))}
          </div>

          {lead.assignedTo && (
            <Avatar className="h-6 w-6">
              <AvatarFallback className="text-[10px]">
                {initials(resolveOwnerName(owners, lead.assignedTo))}
              </AvatarFallback>
            </Avatar>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
