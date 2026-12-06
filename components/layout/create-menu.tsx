"use client";

import { useParams, useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { buildOrgRoute } from "@/lib/constants";
import { createActions, unavailableCreateActions, visibleCreateActions } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Quick create. Each entry needs its module's `.create` key, so a member who may
// only read sees no button at all rather than one that fails on submit. Links
// carry `?new=1`; the module page opens its own create dialog and drops the param.
// An entry with no param links straight to a page that *is* the create form, so
// no query string is added that nothing would read.
export function CreateMenu() {
  const router = useRouter();
  const params = useParams<{ orgnization: string }>();
  const { can } = useAuth();
  const actions = visibleCreateActions(createActions, can);
  // The two billing entries that exist in the menu but cannot be acted on are only
  // worth showing to somebody who works with invoices at all. For anyone else they
  // would be two greyed lines about a part of the product they never see.
  const showUnavailable = can("invoices.create");

  if (actions.length === 0) return null;

  const orgSlug = params?.orgnization ?? "";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Create">
          <Plus className="size-5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Create</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            onSelect={() => {
              const href = buildOrgRoute(orgSlug, action.href);
              router.push(action.param ? `${href}?${action.param}=1` : href);
            }}
          >
            <action.icon className="size-4" aria-hidden />
            {action.label}
          </DropdownMenuItem>
        ))}
        {showUnavailable && (
          <>
            <DropdownMenuSeparator />
            {unavailableCreateActions.map((action) => (
              <DropdownMenuItem key={action.label} disabled className="flex-col items-start gap-0.5">
                <span>{action.label}</span>
                <span className="text-xs text-muted-foreground">{action.note}</span>
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
