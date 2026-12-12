import { RiCloseLine, RiEqualizerLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";

// Only the controls live in the Sheet. The page owns their values and keeps the example mounted.
export function DemoSheet({ title, children }: { title?: string; children: ReactNode }) {
  const { t } = useTranslation(["common", "demo"]);
  const label = title ?? t("demo:formDemo.options");
  return (
    <Sheet>
      <SheetTrigger render={<Button type="button" variant="outline" />}>
        <RiEqualizerLine aria-hidden="true" />
        {label}
      </SheetTrigger>
      <SheetContent
        showCloseButton={false}
        className="gap-0 data-[side=right]:w-[min(100%,26rem)] data-[side=right]:sm:max-w-none"
      >
        <SheetHeader className="flex-row items-center justify-between gap-3 border-b">
          <SheetTitle className="font-semibold">{label}</SheetTitle>
          <SheetClose
            render={
              <Button type="button" size="icon" variant="ghost" aria-label={t("actions.close")} />
            }
          >
            <RiCloseLine aria-hidden="true" />
          </SheetClose>
        </SheetHeader>
        <div className="grid min-h-0 content-start gap-5 overflow-y-auto overscroll-contain p-5">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
