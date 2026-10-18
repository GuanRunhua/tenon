import { Radio } from "@base-ui/react/radio";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useOptionalAppFrame } from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { layoutPreferencesFieldsSchema } from "@tenon/contracts/schemas";

import { NAVIGATION_LAYOUT_TILES } from "../../constants/settings-sheet.constants.ts";

type NavigationLayoutPickerProps = {
  change: ReturnType<typeof usePreferenceEditor>;
  isReloadRequired: boolean;
};

// These decorative frames project the same six saved modes; RadioGroup retains keyboard selection.
export function NavigationLayoutPicker({ change, isReloadRequired }: NavigationLayoutPickerProps) {
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isChanging = usePreferences((state) => state.isChanging);
  const frame = useOptionalAppFrame();
  const noteId = useId();
  return (
    <>
      <RadioGroup
        className="settings-navigation-grid mt-1.5 mb-2 grid grid-cols-3 gap-x-2.5 gap-y-3"
        aria-label={t("settings.navigationMode")}
        aria-describedby={frame?.isMobile ? noteId : undefined}
        value={preferences.layout.navigationMode}
        readOnly={isChanging}
        disabled={isReloadRequired}
        onValueChange={(value) =>
          void change.update(
            {
              layout: {
                navigationMode: layoutPreferencesFieldsSchema.shape.navigationMode.parse(value),
              },
            },
            { kind: "immediate" },
          )
        }
      >
        {NAVIGATION_LAYOUT_TILES.map((tile) => (
          <Radio.Root
            key={tile.value}
            value={tile.value}
            nativeButton
            render={<button type="button" aria-label={t(`settings.options.${tile.value}`)} />}
            className="settings-tile"
          >
            <span
              aria-hidden="true"
              className="settings-layout-thumbnail"
              data-mode={tile.value}
              data-rail={tile.rail}
            >
              <span className={`settings-layout-header settings-nav-${tile.header}`} />
              {tile.side && <span className={`settings-layout-side settings-nav-${tile.side}`} />}
              {tile.panel && (
                <span className={`settings-layout-panel settings-nav-${tile.panel}`} />
              )}
              <span className="settings-layout-content" />
            </span>
            <span className="settings-tile-caption">{t(`settings.options.${tile.value}`)}</span>
          </Radio.Root>
        ))}
      </RadioGroup>
      {frame?.isMobile && (
        <p id={noteId} className="settings-row-reason mt-0.5 mb-1.5 text-xs text-muted-foreground">
          {t("settings.mobileNavigationNote")}
        </p>
      )}
    </>
  );
}
