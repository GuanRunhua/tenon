import { RiCloseLine, RiSettings3Line } from "@remixicon/react";
import { use, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { focusPopupOnMount } from "#/lib/utils/focus-popup-on-mount.util.ts";

import type { SettingsSheetBody } from "./components/settings-sheet-body/settings-sheet-body.tsx";

const settingsSheetBodyLoader = createLazyModuleLoader(
  () => import("./components/settings-sheet-body/settings-sheet-body.tsx"),
);

function LazySettingsSheetBody(props: ComponentProps<typeof SettingsSheetBody>) {
  const { SettingsSheetBody: Body } = use(settingsSheetBodyLoader.load());
  return <Body {...props} />;
}

// Keep the header trigger eager and load the five settings groups on first open.
export function SettingsSheet() {
  const { t } = useTranslation(["common"]);
  const closeRef = useRef<HTMLButtonElement>(null);
  const beforeCloseRef = useRef<(() => void) | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [openEpoch, setOpenEpoch] = useState(0);

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open, details) => {
        // View Transition rendering suppression retargets pointer hits to the document root.
        // Cancel that synthetic outside press without blocking explicit modal dismissal.
        if (
          !open &&
          details.reason === "outside-press" &&
          ["expand", "shrink", "fade"].includes(document.documentElement.dataset.vt ?? "") &&
          details.event.target === document.documentElement
        ) {
          details.cancel();
          return;
        }
        if (open) {
          setOpenEpoch((epoch) => epoch + 1);
        } else {
          beforeCloseRef.current?.();
        }
        setIsOpen(open);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <SheetTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("settings.title")}
                  className="size-9"
                />
              }
            />
          }
        >
          <RiSettings3Line aria-hidden="true" className="size-4.5" />
        </TooltipTrigger>
        <TooltipContent>{t("settings.title")}</TooltipContent>
      </Tooltip>
      <SheetContent
        render={<div ref={isOpen ? focusPopupOnMount : undefined} tabIndex={-1} inert={!isOpen} />}
        keepMounted
        showCloseButton={false}
        initialFocus={closeRef}
        className="settings-sheet"
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-5 pr-2.5">
          <SheetTitle className="font-semibold">{t("settings.title")}</SheetTitle>
          <SheetClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label={t("settings.close")}
              />
            }
          >
            <RiCloseLine aria-hidden="true" className="size-4.5" />
          </SheetClose>
        </div>
        <SheetDescription className="sr-only">
          {t(isDemoMode() ? "settings.demoNote" : "settings.note")}
        </SheetDescription>
        {openEpoch > 0 && (
          <LazyBoundary
            fallback={<div data-settings-sheet-loading="" className="min-h-0 flex-1" />}
            resetKey={openEpoch}
            onRetry={settingsSheetBodyLoader.reset}
            className="m-5"
          >
            <LazySettingsSheetBody isOpen={isOpen} beforeCloseRef={beforeCloseRef} />
          </LazyBoundary>
        )}
      </SheetContent>
    </Sheet>
  );
}
