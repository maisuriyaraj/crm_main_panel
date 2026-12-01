"use client";

import { useCallback, useEffect, useState } from "react";

import { AppBreadcrumb } from "@/components/layout/app-breadcrumb";
import { CreateMenu } from "@/components/layout/create-menu";
import { GlobalSearch, GlobalSearchTrigger } from "@/components/layout/global-search";
import { ModuleSwitcher } from "@/components/layout/module-switcher";
import { MoreMenu } from "@/components/layout/more-menu";
import { NotificationsBell } from "@/components/layout/notifications-bell";
import { ProfileMenu } from "@/components/layout/profile-menu";
import { SettingsMenu } from "@/components/layout/settings-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";

// The shared top bar. Which icons show is decided by CSS width classes rather
// than by measuring in JavaScript: there is no reflow on first paint and no
// resize listener, and the breakpoints are visible in the markup.
//
// Narrow (360px) keeps only what a phone needs — the sidebar toggle, Create, the
// bell and More. Search, Settings and the profile avatar are hidden there and
// their entries move into More, which is itself hidden from `md` up because
// nothing is left over. Nothing wraps and nothing overflows: the bar simply
// holds less.
//
// The bar is also where global search lives, because it is the one client
// component the workspace shell renders on every page: one keyboard listener and
// one dialog for the whole app, rather than one per page.
export function TopBar() {
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);

  // Ctrl+K (⌘K on a Mac) from anywhere in the workspace. `metaKey || ctrlKey`
  // covers both without sniffing the platform, and preventDefault stops Chrome
  // and Firefox taking the same chord for their own address-bar search.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setSearchOpen((open) => !open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 sm:px-4">
        <SidebarTrigger className="shrink-0" />

        {/* Below `md` the switcher goes: the breadcrumb already says where we are,
            and the sidebar toggle is right there for moving about. */}
        <div className="hidden shrink-0 md:block">
          <ModuleSwitcher />
        </div>

        {/* The one flexible item, so it is what gives up space as the bar narrows. */}
        <div className="min-w-0 flex-1">
          <AppBreadcrumb />
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {/* From `sm` up there is room for the icon; below it, Search is an
              entry in More, and Ctrl+K works at every width either way. */}
          <div className="hidden sm:block">
            <GlobalSearchTrigger onOpen={openSearch} />
          </div>
          <CreateMenu />
          <div className="hidden md:block">
            <SettingsMenu />
          </div>
          <NotificationsBell />
          <div className="hidden md:block">
            <ProfileMenu />
          </div>
          <MoreMenu onOpenSearch={openSearch} />
        </div>
      </header>

      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
