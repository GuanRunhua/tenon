import { useTranslation } from "react-i18next";

import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { formPreferencesFieldsSchema } from "@tenon/contracts/schemas";

import { SettingsChoice } from "../settings-choice/settings-choice.tsx";
import { SettingsNumber } from "../settings-number/settings-number.tsx";
import { SettingsSection } from "../settings-section/settings-section.tsx";

type FormSettingsProps = {
  editor: ReturnType<typeof usePreferenceEditor>;
  isReloadRequired: boolean;
};

// Sparse personal values remain independent; Follow removes only the selected property's override.
export function FormSettings({ editor, isReloadRequired }: FormSettingsProps) {
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isChanging = usePreferences((state) => state.isChanging);
  const preference = preferences.form;
  const choices = ["layout", "labelAlign", "requiredMark", "variant", "size", "labelWrap"] as const;
  const isWidthAvailable = (preference.layout ?? DEFAULT_FORM_PRESENTATION.layout) === "horizontal";
  // The same editor handles each enum, including values explicitly equal to the current default.
  function renderChoice(key: (typeof choices)[number]) {
    return (
      <SettingsChoice
        key={key}
        label={t(`settings.formFields.${key}`)}
        disabled={isReloadRequired}
        readOnly={isChanging}
        value={preference[key] ?? "follow"}
        items={[
          {
            value: "follow",
            label: t("settings.followProjectWith", {
              value: t(`settings.options.${DEFAULT_FORM_PRESENTATION[key]}`),
            }),
          },
          ...formPreferencesFieldsSchema.shape[key].options.map((value) => ({
            value,
            label: t(`settings.options.${value}`),
          })),
        ]}
        onChange={(value) =>
          void editor.update(
            {
              form: {
                [key]:
                  value === "follow" ? null : formPreferencesFieldsSchema.shape[key].parse(value),
              },
            },
            { kind: "immediate" },
          )
        }
      />
    );
  }
  return (
    <>
      <SettingsSection title={t("settings.sections.formLabels")} note={t("settings.formNote")}>
        {renderChoice("layout")}
        <SettingsNumber
          label={t("settings.formFields.labelWidth")}
          value={preference.labelWidth ?? null}
          defaultValue={DEFAULT_FORM_PRESENTATION.labelWidth}
          min={80}
          max={240}
          step={8}
          autoLabel="follow"
          note={t("settings.widthNote")}
          reason={!isWidthAvailable ? t("settings.labelWidthOff") : undefined}
          readOnly={isChanging && !editor.isPreviewing}
          disabled={isReloadRequired || !isWidthAvailable}
          onPreview={(value) => editor.preview({ form: { labelWidth: value } })}
          onCommit={() => void editor.commit()}
          onAuto={() => void editor.update({ form: { labelWidth: null } }, { kind: "immediate" })}
        />
        {renderChoice("labelAlign")}
        {renderChoice("requiredMark")}
        {renderChoice("labelWrap")}
        <SettingsChoice
          label={t("settings.formFields.hasColon")}
          value={preference.hasColon === undefined ? "follow" : String(preference.hasColon)}
          items={[
            {
              value: "follow",
              label: t("settings.followProjectWith", {
                value: t(DEFAULT_FORM_PRESENTATION.hasColon ? "settings.on" : "settings.off"),
              }),
            },
            { value: "true", label: t("settings.on") },
            { value: "false", label: t("settings.off") },
          ]}
          disabled={isReloadRequired}
          readOnly={isChanging}
          note={t("settings.colonNote")}
          onChange={(value) =>
            void editor.update(
              { form: { hasColon: value === "follow" ? null : value === "true" } },
              { kind: "immediate" },
            )
          }
        />
      </SettingsSection>
      <SettingsSection title={t("settings.sections.formControls")}>
        {renderChoice("variant")}
        {renderChoice("size")}
      </SettingsSection>
    </>
  );
}
