import { Radio } from "@base-ui/react/radio";
import { cn } from "cn";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { layoutPreferencesFieldsSchema } from "@tenon/contracts/schemas";

import {
  NAVIGATION_TONES,
  PAGE_ENTRY_TILES,
  SETTINGS_THUMBNAIL_CLASS,
  SETTINGS_TILE_CLASS,
} from "../../constants/settings-sheet.constants.ts";
import { SettingsRow } from "../settings-row/settings-row.tsx";
import { PageEntryPreview } from "./components/page-entry-preview/page-entry-preview.tsx";

type PageEntryPickerProps = {
  change: ReturnType<typeof usePreferenceEditor>;
  isReloadRequired: boolean;
};

// Canonical selection comes from rendering config; only an explicit radio change saves a value.
export function PageEntryPicker({ change, isReloadRequired }: PageEntryPickerProps) {
  const { t } = useTranslation(["common"]);
  const effect = useTenonConfig().layout.pageTransition;
  const isChanging = usePreferences((state) => state.isChanging);
  const isReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const noteId = useId();
  return (
    <SettingsRow
      label={t("settings.pageTransition")}
      note={t("settings.transitionNote")}
      layout="stacked"
    >
      {({ labelId, describedBy }) => (
        <>
          <RadioGroup
            className="mt-0.5 mb-2 grid grid-cols-4 gap-x-2 gap-y-3 @max-[300px]/settings-body:grid-cols-2"
            aria-labelledby={labelId}
            aria-describedby={
              [describedBy, isReducedMotion ? noteId : undefined].filter(Boolean).join(" ") ||
              undefined
            }
            value={effect}
            readOnly={isChanging}
            disabled={isReloadRequired}
            onValueChange={(value) =>
              void change.update(
                {
                  layout: {
                    pageTransition: layoutPreferencesFieldsSchema.shape.pageTransition.parse(value),
                  },
                },
                { kind: "immediate" },
              )
            }
          >
            {PAGE_ENTRY_TILES.map((value) => (
              <Radio.Root
                key={value}
                value={value}
                nativeButton
                render={<button type="button" aria-label={t(`settings.options.${value}`)} />}
                className={SETTINGS_TILE_CLASS}
              >
                <span
                  className={cn(
                    SETTINGS_THUMBNAIL_CLASS,
                    "aspect-[1.2] grid-rows-[20%_1fr] overflow-hidden @max-[300px]/settings-body:aspect-[1.7]",
                  )}
                  aria-hidden="true"
                >
                  <span className={NAVIGATION_TONES.neutral} />
                  <span
                    className="grid min-h-0 grid-rows-[30%_1fr] gap-0.75 *:rounded-[3px]"
                    data-entry={value}
                  >
                    <span className="bg-tn-brand-solid/30" />
                    <span className="bg-muted-foreground/14" />
                  </span>
                </span>
                <span>
                  {t(`settings.options.${value}`)}
                  {value === "fade" && (
                    <span className="block text-muted-foreground">
                      {t("settings.defaultTransition")}
                    </span>
                  )}
                </span>
              </Radio.Root>
            ))}
          </RadioGroup>
          <PageEntryPreview />
          {isReducedMotion && (
            <p
              id={noteId}
              className="settings-row-reason mt-0.5 mb-1.5 text-xs text-muted-foreground"
            >
              {t("settings.reducedMotionNote")}
            </p>
          )}
        </>
      )}
    </SettingsRow>
  );
}
