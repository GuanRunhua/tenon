import { useTranslation } from "react-i18next";

import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { useAppearance } from "#/hooks/use-appearance.ts";
import type { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { formPreferencesFieldsSchema } from "@tenon/contracts/schemas";

import { SettingsChoice } from "../settings-choice/settings-choice.tsx";
import { SettingsNumber } from "../settings-number/settings-number.tsx";

type Props = { change: ReturnType<typeof useChangeAppearance>; isReloadRequired: boolean };
export function FormSettings({ change, isReloadRequired }: Props) {
  const { t } = useTranslation(["common"]);
  const { appearance, isChanging } = useAppearance();
  const preference = appearance.form;
  const enumKeys = [
    "layout",
    "labelAlign",
    "requiredMark",
    "variant",
    "size",
    "labelWrap",
  ] as const;
  const follow = { value: "follow", label: t("settings.followProject") };
  return (
    <>
      <p className="text-sm text-muted-foreground">{t("settings.formNote")}</p>
      {enumKeys.map((key) => (
        <SettingsChoice
          key={key}
          label={t(`settings.formFields.${key}`)}
          disabled={isReloadRequired}
          readOnly={isChanging}
          value={preference[key] ?? "follow"}
          items={[
            follow,
            ...formPreferencesFieldsSchema.shape[key].options.map((value) => ({
              value,
              label: t(`settings.options.${value}`),
            })),
          ]}
          reason={t("settings.projectDefault", {
            value: t(`settings.options.${DEFAULT_FORM_PRESENTATION[key]}`),
          })}
          onChange={(value) =>
            void change.changeAppearance(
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
      ))}
      <SettingsChoice
        label={t("settings.widthSource")}
        value={preference.labelWidth === undefined ? "follow" : "personal"}
        items={[follow, { value: "personal", label: t("settings.personal") }]}
        readOnly={isChanging}
        disabled={
          isReloadRequired ||
          (preference.layout ?? DEFAULT_FORM_PRESENTATION.layout) !== "horizontal"
        }
        reason={t("settings.widthNote")}
        onChange={(value) =>
          void change.changeAppearance(
            {
              form: {
                labelWidth: value === "follow" ? null : DEFAULT_FORM_PRESENTATION.labelWidth,
              },
            },
            { kind: "immediate" },
          )
        }
      />
      <SettingsNumber
        label={t("settings.formFields.labelWidth")}
        value={preference.labelWidth ?? DEFAULT_FORM_PRESENTATION.labelWidth}
        min={80}
        max={240}
        step={8}
        readOnly={isChanging && !change.isPreviewing}
        disabled={
          isReloadRequired ||
          (preference.layout ?? DEFAULT_FORM_PRESENTATION.layout) !== "horizontal"
        }
        onPreview={(value) => change.previewChange({ form: { labelWidth: value } })}
        onCommit={() => void change.commitPreview()}
      />
      <SettingsChoice
        label={t("settings.formFields.hasColon")}
        value={preference.hasColon === undefined ? "follow" : String(preference.hasColon)}
        items={[
          follow,
          { value: "true", label: t("settings.on") },
          { value: "false", label: t("settings.off") },
        ]}
        disabled={isReloadRequired}
        readOnly={isChanging}
        reason={t("settings.colonNote")}
        onChange={(value) =>
          void change.changeAppearance(
            { form: { hasColon: value === "follow" ? null : value === "true" } },
            { kind: "immediate" },
          )
        }
      />
    </>
  );
}
