import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import type { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { getAccountCacheIdentity } from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { getProfileSurfaces, THEME_PROFILES } from "#/lib/constants/theme-profile.constants.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { getThemePresetPatch } from "#/lib/utils/appearance-patch.util.ts";
import { deriveColorCore } from "#/lib/utils/color-core.util.ts";
import { themeProfileSchema } from "@tenon/contracts/schemas";
import type { ThemeProfile } from "@tenon/contracts/schemas";

import { useSettingsPanel } from "../../hooks/use-settings-panel.ts";
import { SettingsSection } from "../settings-section/settings-section.tsx";

const THEME_BUNDLE_FIELDS = [
  "themeProfile",
  "brandColor",
  "infoColor",
  "successColor",
  "warningColor",
  "errorColor",
  "radius",
] as const;
type PresetSettingsProps = {
  isReloadRequired: boolean;
  applyPreset: (
    profile: Parameters<ReturnType<typeof useChangeAppearance>["applyThemePreset"]>[0],
  ) => Promise<void>;
};

// Comparison and pending focus are presentation-only; the Sheet verifies ACK ownership.
export function PresetSettings({ isReloadRequired, applyPreset }: PresetSettingsProps) {
  const { t } = useTranslation(["common"]);
  const { appearance, isChanging, isDark } = useAppearance();
  const { identity } = useSettingsPanel();
  const queryClient = useQueryClient();
  const id = useId();
  const [pending, setPending] = useState<{
    profile: ThemeProfile;
    action: "apply" | "reapply";
    identity: object | undefined;
  }>();
  const surfaces = getProfileSurfaces(appearance.themeProfile);
  const mode = isDark ? "dark" : "light";
  const roleColours = [
    DEFAULT_APPEARANCE.infoColor,
    DEFAULT_APPEARANCE.successColor,
    DEFAULT_APPEARANCE.warningColor,
    DEFAULT_APPEARANCE.errorColor,
  ].map((color) => ({ key: color, css: deriveColorCore(color, { surfaces }).css[mode] }));
  async function apply(
    profile: ThemeProfile,
    action: "apply" | "reapply",
    trigger: HTMLButtonElement,
  ) {
    if (isChanging || isReloadRequired) {
      return;
    }
    const operation = { profile, action, identity };
    setPending(operation);
    await applyPreset(profile);
    const current = getAppearanceSnapshot().appearance;
    const expected = getThemePresetPatch(profile);
    // A clean card replaces its action with Current after ACK; move focus within that same card.
    if (
      getAccountCacheIdentity(queryClient) === identity &&
      current.themeProfile === profile &&
      THEME_BUNDLE_FIELDS.every((field) => current[field] === expected[field]) &&
      document.activeElement === trigger
    ) {
      trigger.closest<HTMLElement>("article")?.focus();
    }
    setPending((previous) => (previous === operation ? undefined : previous));
  }
  return (
    <SettingsSection title={t("settings.presetTheme")}>
      <p className="settings-row-reason">{t("settings.presetThemeNote")}</p>
      <div className="settings-preset-list">
        {themeProfileSchema.options.map((profile) => {
          const preset = THEME_PROFILES[profile];
          const expected = getThemePresetPatch(profile);
          const isCurrent = profile === appearance.themeProfile;
          const isCustomized =
            isCurrent && THEME_BUNDLE_FIELDS.some((field) => appearance[field] !== expected[field]);
          const pendingAction =
            pending && pending.identity === identity && pending.profile === profile
              ? pending.action
              : undefined;
          let action = pendingAction;
          if (!action && (!isCurrent || isCustomized)) {
            action = isCurrent ? "reapply" : "apply";
          }
          const nameId = `${id}-${profile}`;
          const primary = deriveColorCore(preset.brandColor, { surfaces }).css[mode];
          return (
            <article
              key={profile}
              className="settings-preset-card"
              data-current={isCurrent}
              aria-labelledby={nameId}
              tabIndex={-1}
            >
              <div className="settings-preset-head">
                <span id={nameId} className="settings-preset-name" style={{ color: primary }}>
                  {t(`settings.themePresets.${profile}.name`)}
                </span>
                {action ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-form-action=""
                    className="settings-preset-action"
                    aria-describedby={nameId}
                    disabled={isReloadRequired}
                    aria-disabled={isChanging || isReloadRequired}
                    onClick={(event) => void apply(profile, action, event.currentTarget)}
                  >
                    {t(`settings.${action}`)}
                  </Button>
                ) : (
                  <span className="settings-preset-badge">{t("settings.current")}</span>
                )}
              </div>
              <p className="settings-preset-description">
                {t(`settings.themePresets.${profile}.description`)}
                {isCustomized && (
                  <>
                    {" "}
                    <span className="settings-preset-badge settings-preset-customized">
                      {t("settings.current")} · {t("settings.themeCustomized")}
                    </span>
                  </>
                )}
              </p>
              <div className="settings-preset-foot">
                <span className="settings-preset-dots" aria-hidden="true">
                  {[{ key: "primary", css: primary }, ...roleColours].map((color) => (
                    <span key={color.key} style={{ background: color.css }} />
                  ))}
                </span>
                <span>
                  {t("settings.radius")} {preset.radius}px
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </SettingsSection>
  );
}
