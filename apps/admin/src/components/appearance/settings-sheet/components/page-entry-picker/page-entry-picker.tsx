import { Radio } from "@base-ui/react/radio";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { layoutPreferencesFieldsSchema } from "@tenon/contracts/schemas";

import { PAGE_ENTRY_TILES } from "../../constants/settings-sheet.constants.ts";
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
            className="settings-entry-grid"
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
                className="settings-tile"
              >
                <span className="settings-entry-thumbnail" aria-hidden="true">
                  <span className="settings-entry-header" />
                  <span className="settings-entry-content" data-entry={value}>
                    <span />
                    <span />
                  </span>
                </span>
                <span className="settings-tile-caption">
                  {t(`settings.options.${value}`)}
                  {value === "fade" && (
                    <span className="settings-entry-default">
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
