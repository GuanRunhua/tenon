import { Radio } from "@base-ui/react/radio";
import { RiComputerLine, RiMoonLine, RiSunLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { SegmentItem } from "#/components/form/segment/components/segment-item/segment-item.tsx";
import { Segment } from "#/components/form/segment/segment.tsx";
import { useOptionalAppFrame } from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { themeModeSchema, typographyFieldsSchema } from "@tenon/contracts/schemas";
import type { Preferences } from "@tenon/contracts/schemas";

import { ColorField } from "../color-field/color-field.tsx";
import { SettingsChoice } from "../settings-choice/settings-choice.tsx";
import { SettingsNumber } from "../settings-number/settings-number.tsx";
import { SettingsSection } from "../settings-section/settings-section.tsx";
import { SettingsToggle } from "../settings-toggle/settings-toggle.tsx";

const THEME_ICONS = { light: RiSunLine, dark: RiMoonLine, system: RiComputerLine };
// Font names are proper nouns, so they stay untranslated.
const FONT_NAMES = { geist: "Geist", manrope: "Manrope", figtree: "Figtree" } satisfies Record<
  NonNullable<Preferences["tokens"]["typography"]["font"]>,
  string
>;
type AppearanceSettingsProps = {
  editor: ReturnType<typeof usePreferenceEditor>;
  isReloadRequired: boolean;
  draftEpoch: number;
};

// The group reads live appearance; its editor and acknowledged draft epoch remain owned by the Sheet.
export function AppearanceSettings({
  editor,
  isReloadRequired,
  draftEpoch,
}: AppearanceSettingsProps) {
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isDark = usePreferences((state) => state.isDark);
  const isChanging = usePreferences((state) => state.isChanging);
  const frame = useOptionalAppFrame();
  const isContinuousReadOnly = isChanging && !editor.isPreviewing;
  return (
    <>
      <SettingsSection title={t("settings.themeMode")}>
        <RadioGroup
          render={<Segment />}
          className="grid auto-cols-fr grid-flow-col gap-1"
          aria-label={t("settings.themeMode")}
          value={preferences.themeMode}
          disabled={isReloadRequired}
          readOnly={isChanging}
          aria-disabled={isChanging || isReloadRequired}
          onValueChange={(value) => {
            const mode = themeModeSchema.parse(value);
            void editor.update({ themeMode: mode }, { kind: "immediate" });
          }}
        >
          {themeModeSchema.options.map((mode) => {
            const Icon = THEME_ICONS[mode];
            return (
              <Radio.Root
                key={mode}
                value={mode}
                data-theme-mode={mode}
                nativeButton
                render={(props, state) => (
                  <SegmentItem
                    {...props}
                    selected={state.checked}
                    type="button"
                    aria-label={t(`appearance.${mode}`)}
                    // The theme choices take the Settings form's control height, on coarse pointers
                    // too, over the item's own floor.
                    className="h-(--form-control-box-height) min-h-(--form-control-min-height) pointer-coarse:min-h-(--form-control-min-height)"
                  />
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                {t(`appearance.${mode}`)}
              </Radio.Root>
            );
          })}
        </RadioGroup>

        {(["isDarkSidebarEnabled", "isGrayscaleEnabled"] as const).map((key) => (
          <SettingsToggle
            key={key}
            label={t(`settings.${key}`)}
            checked={
              key === "isDarkSidebarEnabled"
                ? preferences.layout.isDarkSidebarEnabled
                : preferences.tokens.colorPolicy.isGrayscaleEnabled
            }
            disabled={
              isReloadRequired ||
              (key === "isDarkSidebarEnabled" && !frame?.applicability.darkSidebar)
            }
            readOnly={isChanging}
            reason={
              key === "isDarkSidebarEnabled" && !frame?.applicability.darkSidebar
                ? t(isDark ? "settings.darkSidebarThemeNote" : "settings.darkSidebarRegionNote")
                : undefined
            }
            onChange={(checked) =>
              void editor.update(
                key === "isDarkSidebarEnabled"
                  ? { layout: { isDarkSidebarEnabled: checked } }
                  : { tokens: { colorPolicy: { isGrayscaleEnabled: checked } } },
                { kind: "immediate" },
              )
            }
          />
        ))}
      </SettingsSection>
      <SettingsSection title={t("settings.sections.basics")}>
        <SettingsChoice
          label={t("settings.font")}
          value={preferences.tokens.typography.font ?? "follow"}
          items={[
            { value: "follow", label: t("settings.fontFollowPreset") },
            ...typographyFieldsSchema.shape.font
              .unwrap()
              .options.map((font) => ({ value: font, label: FONT_NAMES[font] })),
          ]}
          disabled={isReloadRequired}
          readOnly={isChanging}
          onChange={(value) =>
            void editor.update(
              {
                tokens: {
                  typography: {
                    font:
                      value === "follow" ? null : typographyFieldsSchema.shape.font.parse(value),
                  },
                },
              },
              { kind: "immediate" },
            )
          }
        />
        <SettingsNumber
          label={t("settings.fontSize")}
          value={preferences.tokens.typography.rootFontSizePx}
          actual={
            typeof document === "undefined"
              ? undefined
              : Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || undefined
          }
          min={14}
          max={20}
          step={1}
          disabled={isReloadRequired}
          readOnly={isContinuousReadOnly}
          onPreview={(value) =>
            editor.preview({ tokens: { typography: { rootFontSizePx: value } } })
          }
          onCommit={() => void editor.commit()}
          onAuto={() =>
            void editor.update(
              { tokens: { typography: { rootFontSizePx: null } } },
              { kind: "immediate" },
            )
          }
          note={t("settings.fontSizeNote")}
          defaultValue={16}
        />
        <SettingsNumber
          label={t("settings.radius")}
          isThemeBundle
          value={preferences.tokens.radius.basePx}
          min={0}
          max={24}
          step={2}
          disabled={isReloadRequired}
          readOnly={isContinuousReadOnly}
          onPreview={(value) => editor.preview({ tokens: { radius: { basePx: value } } })}
          onCommit={() => void editor.commit()}
        />
      </SettingsSection>
      <SettingsSection title={t("settings.sections.colors")}>
        <SettingsToggle
          label={t("settings.isColorRecommendationEnabled")}
          checked={preferences.tokens.colorPolicy.isColorRecommendationEnabled}
          disabled={isReloadRequired}
          readOnly={isChanging}
          onChange={(checked) =>
            void editor.update(
              { tokens: { colorPolicy: { isColorRecommendationEnabled: checked } } },
              { kind: "immediate" },
            )
          }
        />
        {(["primary", "info", "success", "warning", "error"] as const).map((colorKey) => (
          <ColorField
            key={colorKey}
            colorKey={colorKey}
            draftEpoch={draftEpoch}
            {...editor}
            isReloadRequired={isReloadRequired}
            isContinuousReadOnly={isContinuousReadOnly}
            isUnavailable={
              colorKey === "info" && preferences.tokens.colorPolicy.isInfoFollowingPrimary
            }
          />
        ))}
      </SettingsSection>
    </>
  );
}
