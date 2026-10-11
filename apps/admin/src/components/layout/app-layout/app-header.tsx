import { RiMenuLine, RiSideBarLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { SettingsSheet } from "#/components/appearance/settings-sheet/settings-sheet.tsx";
import { ThemeToggle } from "#/components/appearance/theme-toggle/theme-toggle.tsx";
import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useSidebar } from "#/components/ui/sidebar.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { AccountMenu } from "./account-menu.tsx";
import { AppBreadcrumb } from "./app-breadcrumb.tsx";
import { HeaderNavigation } from "./components/header-navigation/header-navigation.tsx";
import { NavigationSearch } from "./components/navigation-search/navigation-search.tsx";
import { useAppFrame } from "./hooks/use-app-frame.ts";

// The full-width top-bar card above the sidebar and content: the sidebar toggle, the brand linking
// Home and the breadcrumb on the left, appearance, language, settings and account on the right.
// It stays put while the main content scrolls.
export function AppHeader() {
  const { t } = useTranslation(["common"]);
  const { isMobile, open, openMobile, state, toggleSidebar } = useSidebar();
  const { appearance, projection, headerRef, hasNavigationToggle } = useAppFrame();
  // With the sidebar open, the brand area ends at the content column, so the divider sits on the
  // column's edge and the breadcrumb starts where the page heading does.
  const isAligned = !isMobile && state === "expanded" && projection.hasSide;
  return (
    <header
      ref={headerRef}
      data-app-header=""
      className="app-header mx-(--float-gap) mt-(--float-gap) shrink-0 rounded-(--float-radius) border border-transparent bg-panel shadow-float"
    >
      <div className="app-header-row flex items-center gap-1.5 pr-4 pl-3">
        <div
          className={cn(
            "flex shrink-0 items-center gap-1.5 transition-[min-width] duration-200 ease-linear motion-reduce:transition-none",
            // Sidebar width less the header's gap, border, left padding and the flex gap after it.
            // A length in both states lets the width animate with the sidebar instead of jumping.
            isAligned
              ? "min-w-[calc(var(--sidebar-width)-var(--float-gap)-1px-1.125rem)]"
              : "min-w-0",
          )}
        >
          {hasNavigationToggle && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t(isMobile ? "navigation.openMenu" : "navigation.toggleSidebar")}
              aria-expanded={isMobile ? openMobile : open}
              aria-keyshortcuts="Meta+B Control+B"
              data-nav-toggle=""
              className="size-9 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
              onClick={toggleSidebar}
            >
              {isMobile ? (
                <RiMenuLine aria-hidden="true" className="size-4.5" />
              ) : (
                <RiSideBarLine aria-hidden="true" className="size-4.5" />
              )}
            </Button>
          )}
          <Link
            to="/"
            aria-label={t("brand.name")}
            className="flex h-9 min-w-0 items-center justify-center gap-2.5 rounded-lg px-1.5 outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:h-11 pointer-coarse:min-w-11"
          >
            <TenonMark className="size-6 shrink-0 text-brand" />
            <span className="truncate text-base font-semibold tracking-tight max-sm:hidden">
              {t("brand.name")}
            </span>
          </Link>
        </div>
        {!isMobile && projection.hasHeaderMenu && <HeaderNavigation />}
        {!isMobile &&
          appearance.layout.breadcrumb &&
          projection.breadcrumbPlacement === "header" && (
            <div className="flex min-w-0 items-center max-md:hidden">
              <span
                aria-hidden="true"
                className={cn(
                  "h-4.5 w-px shrink-0 bg-border transition-[margin] duration-200 ease-linear motion-reduce:transition-none",
                  isAligned ? "mr-5.75" : "mr-2.5",
                )}
              />
              <AppBreadcrumb />
            </div>
          )}
        <div data-app-utilities="" className="ml-auto flex shrink-0 items-center gap-0.5">
          <NavigationSearch />
          {appearance.isThemeSwitchVisible && <ThemeToggle />}
          {appearance.isLanguageSwitchVisible && <LanguageSelector isCompact />}
          <SettingsSheet />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
