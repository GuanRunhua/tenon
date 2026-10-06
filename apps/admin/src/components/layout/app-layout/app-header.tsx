import { RiMenuLine, RiSideBarLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { SettingsSheet } from "#/components/appearance/settings-sheet/settings-sheet.tsx";
import { ThemeToggle } from "#/components/appearance/theme-toggle/theme-toggle.tsx";
import { TabBar } from "#/components/layout/tab-bar/tab-bar.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useSidebar } from "#/components/ui/sidebar.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

import { AccountMenu } from "./account-menu.tsx";
import { AppBreadcrumb } from "./app-breadcrumb.tsx";

// The themed top-bar card keeps navigation on the left and appearance, language and account
// controls on the right, with the page tabs below from 768px. It stays put while the main content
// scrolls.
export function AppHeader() {
  const { t } = useTranslation(["common"]);
  const { isMobile, open, openMobile, toggleSidebar } = useSidebar();
  const { appearance } = useAppearance();
  // Same breakpoint as the sidebar drawer, so no width shows neither layout.
  const hasTabs = !isMobile && appearance.layout.tabs;
  return (
    <header
      className={cn(
        "mt-(--float-gap) shrink-0 rounded-(--float-radius) border border-transparent bg-panel",
        hasTabs && appearance.layout.tabStyle === "browser"
          ? "app-header-with-tabs"
          : "shadow-float",
      )}
    >
      <div className="flex h-13.5 items-center gap-1.5 pr-4 pl-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t(isMobile ? "navigation.openMenu" : "navigation.toggleSidebar")}
          aria-expanded={isMobile ? openMobile : open}
          aria-keyshortcuts="Meta+B Control+B"
          className="size-9 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
          onClick={toggleSidebar}
        >
          {isMobile ? (
            <RiMenuLine aria-hidden="true" className="size-4.5" />
          ) : (
            <RiSideBarLine aria-hidden="true" className="size-4.5" />
          )}
        </Button>
        {appearance.layout.breadcrumb && (
          <>
            <span aria-hidden="true" className="mx-1 h-4.5 w-px shrink-0 bg-border" />
            <AppBreadcrumb />
          </>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <ThemeToggle />
          <LanguageSelector isCompact />
          <SettingsSheet />
          <AccountMenu />
        </div>
      </div>
      {hasTabs && <TabBar />}
    </header>
  );
}
