import { Field } from "@base-ui/react/field";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { watermarkTextSchema } from "@tenon/contracts/schemas";

import { PageEntryPicker } from "../page-entry-picker/page-entry-picker.tsx";
import { SettingsRow } from "../settings-row/settings-row.tsx";
import { SettingsSection } from "../settings-section/settings-section.tsx";
import { SettingsToggle } from "../settings-toggle/settings-toggle.tsx";

// Toggle labels keep their translation keys; saved values use the watermark component paths.
const WATERMARK_SOURCE_LEAVES = {
  hasWatermarkAccountName: "hasAccountName",
  hasWatermarkTime: "hasTime",
} as const;
type GeneralSettingsProps = {
  editor: ReturnType<typeof usePreferenceEditor>;
  isReloadRequired: boolean;
  draftEpoch: number;
};
export function GeneralSettings({ editor, isReloadRequired, draftEpoch }: GeneralSettingsProps) {
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isChanging = usePreferences((state) => state.isChanging);
  const { account } = useCurrentAccount();
  const [draft, setDraft] = useState(preferences.components.watermark.text);
  const [previous, setPrevious] = useState({
    text: preferences.components.watermark.text,
    draftEpoch,
  });
  if (
    previous.text !== preferences.components.watermark.text ||
    previous.draftEpoch !== draftEpoch
  ) {
    const hasDraft = draft !== previous.text;
    const hasAcknowledgedReset = previous.draftEpoch !== draftEpoch;
    setPrevious({ text: preferences.components.watermark.text, draftEpoch });
    if (!hasDraft || hasAcknowledgedReset) {
      setDraft(preferences.components.watermark.text);
    }
  }
  const isValidText = watermarkTextSchema.safeParse(draft).success;
  const hasSource = Boolean(
    draft.trim() ||
    (preferences.components.watermark.hasAccountName && account?.name.trim()) ||
    preferences.components.watermark.hasTime,
  );
  const hasStoredSource = Boolean(
    preferences.components.watermark.text.trim() ||
    (preferences.components.watermark.hasAccountName && account?.name.trim()) ||
    preferences.components.watermark.hasTime,
  );
  let watermarkError: string | undefined;
  if (!isValidText) {
    watermarkError = t("settings.invalidWatermarkText");
  } else if (preferences.components.watermark.isEnabled && !hasSource) {
    watermarkError = t("settings.watermarkSourceRequired");
  }
  function commitText() {
    if (
      !isChanging &&
      !isReloadRequired &&
      isValidText &&
      (hasSource || !preferences.components.watermark.isEnabled) &&
      draft !== preferences.components.watermark.text
    ) {
      void editor.update({ components: { watermark: { text: draft } } }, { kind: "immediate" });
    }
  }
  return (
    <>
      <SettingsSection title={t("settings.sections.languageMotion")}>
        <SettingsRow label={t("language.label")}>
          {() => <LanguageSelector isLabelVisible />}
        </SettingsRow>
        <PageEntryPicker editor={editor} isReloadRequired={isReloadRequired} />
      </SettingsSection>
      <SettingsSection title={t("settings.sections.watermark")}>
        <SettingsToggle
          label={t("settings.isWatermarkEnabled")}
          checked={preferences.components.watermark.isEnabled}
          disabled={
            isReloadRequired || (!preferences.components.watermark.isEnabled && !hasStoredSource)
          }
          readOnly={isChanging}
          reason={!hasStoredSource ? t("settings.watermarkSourceRequired") : undefined}
          onChange={(checked) =>
            void editor.update(
              { components: { watermark: { isEnabled: checked } } },
              { kind: "immediate" },
            )
          }
        />
        <SettingsRow
          label={t("settings.watermarkText")}
          layout="stacked"
          note={`${t("settings.watermarkTextNote")} ${t("settings.textCommitNote")}`}
          error={watermarkError}
        >
          {({ labelId, describedBy }) => (
            <Field.Root invalid={Boolean(watermarkError)}>
              <Field.Control
                render={<Textarea rows={3} />}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                value={draft}
                disabled={isReloadRequired}
                readOnly={isChanging}
                onValueChange={setDraft}
                onBlur={commitText}
              />
            </Field.Root>
          )}
        </SettingsRow>
        {(["hasWatermarkAccountName", "hasWatermarkTime"] as const).map((key) => {
          const leaf = WATERMARK_SOURCE_LEAVES[key];
          const wouldHaveSource = Boolean(
            preferences.components.watermark.text.trim() ||
            (key !== "hasWatermarkAccountName" &&
              preferences.components.watermark.hasAccountName &&
              account?.name.trim()) ||
            (key !== "hasWatermarkTime" && preferences.components.watermark.hasTime),
          );
          const isLastSource =
            preferences.components.watermark.isEnabled &&
            preferences.components.watermark[leaf] &&
            !wouldHaveSource;
          let reason: string | undefined;
          if (key === "hasWatermarkAccountName" && !account?.name.trim()) {
            reason = t("settings.watermarkNameEmpty");
          } else if (isLastSource) {
            reason = t("settings.watermarkLastSource");
          }
          return (
            <SettingsToggle
              key={key}
              label={t(`settings.${key}`)}
              checked={preferences.components.watermark[leaf]}
              disabled={isReloadRequired || isLastSource}
              readOnly={isChanging}
              reason={reason}
              onChange={(checked) =>
                void editor.update(
                  { components: { watermark: { [leaf]: checked } } },
                  { kind: "immediate" },
                )
              }
            />
          );
        })}
      </SettingsSection>
    </>
  );
}
