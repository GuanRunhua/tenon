import { Field } from "@base-ui/react/field";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import type { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { watermarkTextSchema } from "@tenon/contracts/schemas";

import { PageEntryPicker } from "../page-entry-picker/page-entry-picker.tsx";
import { SettingsRow } from "../settings-row/settings-row.tsx";
import { SettingsSection } from "../settings-section/settings-section.tsx";
import { SettingsToggle } from "../settings-toggle/settings-toggle.tsx";

type GeneralSettingsProps = {
  change: ReturnType<typeof useChangeAppearance>;
  isReloadRequired: boolean;
  draftEpoch: number;
};
export function GeneralSettings({ change, isReloadRequired, draftEpoch }: GeneralSettingsProps) {
  const { t } = useTranslation(["common"]);
  const { appearance, isChanging } = useAppearance();
  const { account } = useCurrentAccount();
  const [draft, setDraft] = useState(appearance.watermarkText);
  const [previous, setPrevious] = useState({ text: appearance.watermarkText, draftEpoch });
  if (previous.text !== appearance.watermarkText || previous.draftEpoch !== draftEpoch) {
    const hasDraft = draft !== previous.text;
    const hasAcknowledgedReset = previous.draftEpoch !== draftEpoch;
    setPrevious({ text: appearance.watermarkText, draftEpoch });
    if (!hasDraft || hasAcknowledgedReset) {
      setDraft(appearance.watermarkText);
    }
  }
  const isValidText = watermarkTextSchema.safeParse(draft).success;
  const hasSource = Boolean(
    draft.trim() ||
    (appearance.hasWatermarkAccountName && account?.name.trim()) ||
    appearance.hasWatermarkTime,
  );
  const hasStoredSource = Boolean(
    appearance.watermarkText.trim() ||
    (appearance.hasWatermarkAccountName && account?.name.trim()) ||
    appearance.hasWatermarkTime,
  );
  let watermarkError: string | undefined;
  if (!isValidText) {
    watermarkError = t("settings.invalidWatermarkText");
  } else if (appearance.isWatermarkEnabled && !hasSource) {
    watermarkError = t("settings.watermarkSourceRequired");
  }
  function commitText() {
    if (
      !isChanging &&
      !isReloadRequired &&
      isValidText &&
      (hasSource || !appearance.isWatermarkEnabled) &&
      draft !== appearance.watermarkText
    ) {
      void change.changeAppearance({ watermarkText: draft }, { kind: "immediate" });
    }
  }
  return (
    <>
      <SettingsSection title={t("settings.sections.languageMotion")}>
        <SettingsRow label={t("language.label")}>
          {() => <LanguageSelector isLabelVisible />}
        </SettingsRow>
        <PageEntryPicker change={change} isReloadRequired={isReloadRequired} />
      </SettingsSection>
      <SettingsSection title={t("settings.sections.watermark")}>
        <SettingsToggle
          label={t("settings.isWatermarkEnabled")}
          checked={appearance.isWatermarkEnabled}
          disabled={isReloadRequired || (!appearance.isWatermarkEnabled && !hasStoredSource)}
          readOnly={isChanging}
          reason={!hasStoredSource ? t("settings.watermarkSourceRequired") : undefined}
          onChange={(checked) =>
            void change.changeAppearance({ isWatermarkEnabled: checked }, { kind: "immediate" })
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
          const wouldHaveSource = Boolean(
            appearance.watermarkText.trim() ||
            (key !== "hasWatermarkAccountName" &&
              appearance.hasWatermarkAccountName &&
              account?.name.trim()) ||
            (key !== "hasWatermarkTime" && appearance.hasWatermarkTime),
          );
          const isLastSource = appearance.isWatermarkEnabled && appearance[key] && !wouldHaveSource;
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
              checked={appearance[key]}
              disabled={isReloadRequired || isLastSource}
              readOnly={isChanging}
              reason={reason}
              onChange={(checked) =>
                void change.changeAppearance({ [key]: checked }, { kind: "immediate" })
              }
            />
          );
        })}
      </SettingsSection>
    </>
  );
}
