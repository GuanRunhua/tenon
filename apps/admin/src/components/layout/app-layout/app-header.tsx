import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { SettingsSheet } from "#/components/appearance/settings-sheet/settings-sheet.tsx";
import { ThemeToggle } from "#/components/appearance/theme-toggle/theme-toggle.tsx";
import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";

import { AccountMenu } from "./account-menu.tsx";
import { AppBreadcrumb } from "./app-breadcrumb.tsx";
import { HeaderNavigation } from "./components/header-navigation/header-navigation.tsx";
import { NavigationSearch } from "./components/navigation-search/navigation-search.tsx";
import { NavigationToggle } from "./components/navigation-toggle/navigation-toggle.tsx";
import { useAppFrame } from "./hooks/use-app-frame.ts";

// The full-width top-bar card above the sidebar and content: the sidebar toggle, the brand linking
// Home and the breadcrumb on the left, appearance, language, settings and account on the right.
// It stays put while the main content scrolls.
export function AppHeader() {
  const { t } = useTranslation(["common"]);
  const { config, projection, headerRef, hasNavigationToggle, isMobile } = useAppFrame();
  return (
    <header
      ref={headerRef}
      data-app-header=""
      className="app-header mx-(--tn-float-gap) mt-(--tn-float-gap) shrink-0 rounded-(--tn-float-radius) border border-transparent bg-tn-panel shadow-tn-float"
    >
      <div className="app-header-row flex items-center gap-1.5 pr-4 pl-3 max-md:px-2">
        <div
          className={cn(
            "flex shrink-0 items-center gap-1.5 transition-[min-width] duration-(--tn-duration-panel) ease-tn-panel motion-reduce:transition-none",
            // With a side sidebar open, the brand area ends at the content column, so the divider
            // sits on the column's edge and the breadcrumb starts where the page heading does. The
            // frame's data attributes decide it, so a toggle does not re-render the header. Sidebar
            // width less the header's gap, border, left padding and the flex gap after it; a length
            // in both states lets the width animate with the sidebar instead of jumping.
            "min-w-0 in-data-[has-side=true]:in-data-[sidebar-state=expanded]:min-w-[calc(var(--sidebar-width)-var(--tn-float-gap)-1px-1.125rem)]",
          )}
        >
          {hasNavigationToggle && <NavigationToggle />}
          <Link
            to="/"
            aria-label={t("brand.name")}
            className="flex h-9 min-w-0 items-center justify-center gap-2.5 rounded-lg px-1.5 outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:h-11 pointer-coarse:min-w-11"
          >
            <TenonMark className="size-6 shrink-0 text-tn-brand-solid" />
            <span className="truncate text-base font-semibold tracking-tight max-sm:hidden">
              {t("brand.name")}
            </span>
          </Link>
          {isDemoMode() && <Badge variant="outline">Demo</Badge>}
        </div>
        {!isMobile && projection.hasHeaderMenu && <HeaderNavigation />}
        {!isMobile &&
          config.layout.isBreadcrumbVisible &&
          projection.breadcrumbPlacement === "header" && (
            <div className="flex min-w-0 items-center max-md:hidden">
              <span
                aria-hidden="true"
                className="mr-2.5 h-4.5 w-px shrink-0 bg-border transition-[margin] duration-(--tn-duration-panel) ease-tn-panel in-data-[has-side=true]:in-data-[sidebar-state=expanded]:mr-5.75 motion-reduce:transition-none"
              />
              <AppBreadcrumb />
            </div>
          )}
        <div
          data-app-utilities=""
          className="ml-auto flex shrink-0 items-center gap-0.5 pointer-coarse:gap-[calc(var(--spacing-tn-touch)-2.25rem)]"
        >
          <NavigationSearch />
          {config.layout.isThemeSwitchVisible && <ThemeToggle />}
          {config.layout.isLanguageSwitchVisible && <LanguageSelector isCompact />}
          <SettingsSheet />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
