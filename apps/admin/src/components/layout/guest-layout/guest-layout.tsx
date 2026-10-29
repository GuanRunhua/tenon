import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { ThemeToggle } from "#/components/appearance/theme-toggle/theme-toggle.tsx";
import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { TenonWordmark } from "#/components/brand/tenon-wordmark/tenon-wordmark.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";

import { BrandPanel } from "./components/brand-panel/brand-panel.tsx";

// Shared guest chrome grows with recovery/setup content and preserves browser preferences.
export function GuestLayout() {
  const { t } = useTranslation();
  return (
    <div className="guest-canvas">
      <div className="guest-workspace">
        <BrandPanel />
        <div className="guest-form-region">
          <header className="guest-toolbar">
            <div className="guest-mobile-brand" role="img" aria-label={t("brand.name")}>
              <TenonMark className="size-6 shrink-0" />
              <TenonWordmark className="h-4 w-[61px] shrink-0" />
            </div>
            <div className="flex items-center gap-0.5">
              <ThemeToggle />
              <LanguageSelector />
            </div>
          </header>
          <main className="guest-form-position">
            <div className="guest-auth-content">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
