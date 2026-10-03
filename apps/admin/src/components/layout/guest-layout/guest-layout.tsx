import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Card } from "#/components/ui/card.tsx";

import { BrandPanel } from "./brand-panel.tsx";

export function GuestLayout() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh">
      <BrandPanel />
      <div className="flex min-w-0 flex-1 flex-col bg-linear-to-b from-brand/10 via-brand/4 to-background">
        <header className="flex items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:justify-end lg:px-10 lg:py-6">
          <div className="flex items-center gap-2 lg:hidden">
            <TenonMark className="size-7 text-brand" />
            <span className="font-semibold tracking-tight">{t("brand.name")}</span>
          </div>
          <LanguageSelector />
        </header>
        {/* The card stays near the top on small screens so the soft keyboard leaves the button visible. */}
        <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-10 sm:px-6 lg:items-center lg:pt-0 lg:pb-24">
          <Card className="w-full max-w-100 gap-6 rounded-2xl shadow-[0_1px_2px_oklch(0.3_0.05_262/0.06),0_16px_40px_-16px_oklch(0.3_0.1_262/0.28)] ring-foreground/5 [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
            <Outlet />
          </Card>
        </main>
      </div>
    </div>
  );
}
