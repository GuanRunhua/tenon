import { Outlet } from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ThemeToggle } from "#/components/appearance/theme-toggle/theme-toggle.tsx";
import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { TenonWordmark } from "#/components/brand/tenon-wordmark/tenon-wordmark.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { type GuestCompletion, GuestCompletionContext } from "#/hooks/use-guest-completion.ts";

import { BrandPanel } from "./components/brand-panel/brand-panel.tsx";

// The frame tightens below lg and drops the panel below md, the Admin's mobile boundary.
// Each minimum height subtracts the canvas padding at that size, so the frame fits the viewport.
// The form's phone offset includes 360px wide, so it uses 361px, as max-* excludes its value. It is
// written in rem because Tailwind orders a px breakpoint before max-md, which would override it.
const WORKSPACE_CLASS = cn(
  "grid min-h-[min(760px,calc(100dvh-5rem))] w-full max-w-7xl grid-cols-[minmax(0,1fr)_minmax(0,1.85fr)] rounded-2xl bg-tn-panel p-4 shadow-tn-guest",
  "max-lg:min-h-[calc(100dvh-3rem)] max-lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]",
  "max-md:block max-md:min-h-dvh max-md:rounded-none max-md:p-0 max-md:shadow-none",
);

// Shared guest chrome grows with recovery/setup content and preserves browser preferences.
export function GuestLayout() {
  const { t } = useTranslation();
  const [completion, setCompletion] = useState<GuestCompletion>();
  return (
    <GuestCompletionContext.Provider value={setCompletion}>
      <div className="flex min-h-dvh items-center justify-center bg-tn-canvas p-10 max-lg:p-6 max-md:items-start max-md:bg-tn-panel max-md:p-0">
        <div className={WORKSPACE_CLASS}>
          <BrandPanel completion={completion} />
          <div className="flex min-w-0 flex-col">
            <header className="flex min-h-16 items-center justify-end px-4 py-2 max-md:justify-between max-md:gap-2 max-md:py-3">
              <div
                className="hidden items-center gap-2 text-tn-brand-solid max-md:flex"
                role="img"
                aria-label={t("brand.name")}
              >
                <TenonMark className="size-6 shrink-0" />
                <TenonWordmark className="h-4 w-[61px] shrink-0" />
              </div>
              <div className="flex items-center gap-0.5">
                <ThemeToggle />
                <LanguageSelector />
              </div>
            </header>
            <main className="flex min-w-0 flex-1 items-center justify-center px-10 pt-8 pb-24 max-lg:px-8 max-md:items-start max-md:px-6 max-md:py-16 max-[22.5625rem]:pt-10">
              <div className="flex w-full max-w-90 flex-col gap-8 text-sm [--card-spacing:0px] max-md:max-w-100">
                <Outlet />
              </div>
            </main>
          </div>
        </div>
      </div>
    </GuestCompletionContext.Provider>
  );
}
