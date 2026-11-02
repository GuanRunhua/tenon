import { RiInformationLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";

import { useSettingsPanel } from "../../hooks/use-settings-panel.ts";

type SettingsInfoProps = { label: string; note: string };

// Pointer focus leaves activation to the primitive; keyboard focus discovers the note directly.
export function SettingsInfo({ label, note }: SettingsInfoProps) {
  const { t } = useTranslation(["common"]);
  const { isActive } = useSettingsPanel();
  const [isOpen, setIsOpen] = useState(false);
  if (!isActive && isOpen) {
    setIsOpen(false);
  }
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        openOnHover
        delay={150}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) {
            setIsOpen(true);
          }
        }}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-5 text-muted-foreground!"
            aria-label={t("settings.moreAbout", { label })}
          />
        }
      >
        <RiInformationLine aria-hidden="true" className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent initialFocus={false} className="text-xs leading-relaxed">
        {note}
      </PopoverContent>
    </Popover>
  );
}
