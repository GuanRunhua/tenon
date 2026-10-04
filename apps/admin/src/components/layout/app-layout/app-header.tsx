import { RiMenuLine, RiSideBarLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { ThemeToggle } from "#/components/appearance/theme-toggle/theme-toggle.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useSidebar } from "#/components/ui/sidebar.tsx";

import { AccountMenu } from "./account-menu.tsx";
import { AppBreadcrumb } from "./app-breadcrumb.tsx";

// The themed top-bar card keeps navigation on the left and appearance, language and account
// controls on the right. It stays put while the main content scrolls.
export function AppHeader() {
  const { t } = useTranslation(["common"]);
  const { isMobile, open, openMobile, toggleSidebar } = useSidebar();
  return (
    <header className="mt-(--float-gap) flex h-14 shrink-0 items-center gap-1.5 rounded-(--float-radius) border border-transparent bg-panel pr-4 pl-3 shadow-float">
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
      <span aria-hidden="true" className="mx-1 h-4.5 w-px shrink-0 bg-border" />
      <AppBreadcrumb />
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <ThemeToggle />
        <LanguageSelector isCompact />
        <AccountMenu />
      </div>
    </header>
  );
}
