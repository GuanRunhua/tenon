import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Button } from "#/components/ui/button.tsx";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { TENON_THEME_PRESETS } from "#/lib/constants/theme-profile.constants.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { getThemePresetPatch } from "#/lib/utils/appearance-patch.util.ts";
import { deriveColorCore } from "#/lib/utils/color-core.util.ts";
import { themePresetSchema } from "@tenon/contracts/schemas";
import type { ThemePresetId } from "@tenon/contracts/schemas";

import { SettingsSection } from "../settings-section/settings-section.tsx";

// Compare only the preset's seven persisted choices, independent of all other personal settings.
function isCustomized(
  current: ReturnType<typeof getAppearanceSnapshot>["preferences"],
  profile: ThemePresetId,
) {
  const patch = getThemePresetPatch(profile);
  return (
    current.themePreset !== profile ||
    current.tokens.radius.basePx !== patch.tokens?.radius?.basePx ||
    Object.entries(patch.tokens?.colors ?? {}).some(
      ([key, value]) => Reflect.get(current.tokens.colors, key) !== value,
    )
  );
}
type PresetSettingsProps = {
  isReloadRequired: boolean;
  applyPreset: (
    profile: Parameters<ReturnType<typeof usePreferenceEditor>["applyThemePreset"]>[0],
  ) => Promise<void>;
};

// Comparison and pending focus are presentation-only; the Sheet consumes the acknowledgement.
export function PresetSettings({ isReloadRequired, applyPreset }: PresetSettingsProps) {
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isChanging = usePreferences((state) => state.isChanging);
  const id = useId();
  const [pending, setPending] = useState<{ profile: ThemePresetId; action: "apply" | "reapply" }>();
  const config = useTenonConfig();
  const { materials } = config.tokens;
  const surfaces = {
    light: Object.values(materials.light),
    dark: Object.values(materials.dark),
    lightPanel: materials.light.panel,
    darkPanel: materials.dark.panel,
  };
  const mode = config.themeMode;
  const roleColours = [
    DEFAULT_APPEARANCE.tokens.colors.info,
    DEFAULT_APPEARANCE.tokens.colors.success,
    DEFAULT_APPEARANCE.tokens.colors.warning,
    DEFAULT_APPEARANCE.tokens.colors.error,
  ].map((color) => ({ key: color, css: deriveColorCore(color, { surfaces }).css[mode] }));
  async function apply(
    profile: ThemePresetId,
    action: "apply" | "reapply",
    trigger: HTMLButtonElement,
  ) {
    if (isChanging || isReloadRequired) {
      return;
    }
    const operation = { profile, action };
    setPending(operation);
    await applyPreset(profile);
    const current = getAppearanceSnapshot().preferences;

    // A clean card replaces its action with Current after ACK; move focus within that same card.
    if (
      current.themePreset === profile &&
      !isCustomized(current, profile) &&
      document.activeElement === trigger
    ) {
      trigger.closest<HTMLElement>("article")?.focus();
    }
    setPending((previous) => (previous === operation ? undefined : previous));
  }
  return (
    <SettingsSection title={t("settings.presetTheme")}>
      <p className="settings-row-reason mt-0.5 mb-1.5 text-xs text-muted-foreground">
        {t("settings.presetThemeNote")}
      </p>
      <div className="mt-1.5 mb-2 flex flex-col gap-2.5">
        {themePresetSchema.options.map((profile) => {
          const preset = TENON_THEME_PRESETS[profile];

          const isCurrent = profile === preferences.themePreset;
          const hasCustomization = isCurrent && isCustomized(preferences, profile);
          const pendingAction = pending?.profile === profile ? pending.action : undefined;
          let action = pendingAction;
          if (!action && (!isCurrent || hasCustomization)) {
            action = isCurrent ? "reapply" : "apply";
          }
          const nameId = `${id}-${profile}`;
          const primary = deriveColorCore(preset.tokens.colors.primary, { surfaces }).css[mode];
          return (
            <article
              key={profile}
              className="settings-preset-card rounded-lg border px-3.5 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[current=true]:border-brand data-[current=true]:bg-brand-soft"
              data-current={isCurrent}
              aria-labelledby={nameId}
              tabIndex={-1}
            >
              <div className="flex items-center gap-2">
                <span
                  id={nameId}
                  className="settings-preset-name min-w-0 flex-1 font-semibold"
                  style={{ color: primary }}
                >
                  {t(`settings.themePresets.${profile}.name`)}
                </span>
                {action ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-form-action=""
                    className="rounded-full bg-popover px-3 text-xs hover:bg-muted dark:bg-popover dark:hover:bg-input/50"
                    aria-describedby={nameId}
                    disabled={isReloadRequired}
                    aria-disabled={isChanging || isReloadRequired}
                    onClick={(event) => void apply(profile, action, event.currentTarget)}
                  >
                    {t(`settings.${action}`)}
                  </Button>
                ) : (
                  <span className="settings-preset-badge rounded-full bg-brand px-2 py-px text-xs font-medium whitespace-nowrap text-brand-foreground">
                    {t("settings.current")}
                  </span>
                )}
              </div>
              <p className="mt-1 mb-2.5 text-xs text-muted-foreground">
                {t(`settings.themePresets.${profile}.description`)}
                {hasCustomization && (
                  <>
                    {" "}
                    <span className="settings-preset-badge rounded-full px-2 py-px text-xs font-medium whitespace-nowrap text-muted-foreground ring-1 ring-input ring-inset">
                      {t("settings.current")} · {t("settings.themeCustomized")}
                    </span>
                  </>
                )}
              </p>
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="settings-preset-dots flex gap-1.5" aria-hidden="true">
                  {[{ key: "primary", css: primary }, ...roleColours].map((color) => (
                    <span
                      key={color.key}
                      className="size-3 rounded-full"
                      style={{ background: color.css }}
                    />
                  ))}
                </span>
                <span>
                  {t("settings.radius")} {preset.tokens.radius.basePx}px
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </SettingsSection>
  );
}
