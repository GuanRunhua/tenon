import { useId } from "react";
import { useTranslation } from "react-i18next";

import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import type {
  TenonDescriptionConfig,
  TenonFormConfig,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { formPreferencesFieldsSchema } from "@tenon/contracts/schemas";

type FormConfigPanelProps = {
  config: TenonFormConfig;
  onChange: (config: TenonFormConfig) => void;
  // Whether the stage shows Select fields, whose Form-level settings then join the panel.
  hasSelectSettings: boolean;
  hasRadioSettings?: boolean;
  hasUploadSettings?: boolean;
  hasCascaderSettings?: boolean;
  hasCheckboxGroupSettings?: boolean;
};
type ConfigSelectProps = {
  id: string;
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
};

const INHERIT = "inherit";
const UPLOAD_CONFIG_CHOICES = [
  { key: "maxFileCount", label: "formDemo.uploadCount", values: [0, 2, 5] },
  { key: "maxFileSize", label: "formDemo.uploadSize", values: [0, 1024, 1048576] },
  { key: "concurrency", label: "formDemo.uploadConcurrency", values: [1, 3, 5] },
] as const;
// The fixed demo choices preserve explicit no-limit separately from inherited defaults.
function parseUploadLimit(value: string): number | null | undefined {
  if (value === INHERIT) {
    return undefined;
  }
  if (value === "none") {
    return null;
  }
  return Number(value);
}

const CHOICE_KEYS = [
  "layout",
  "labelAlign",
  "requiredMark",
  "variant",
  "size",
  "labelWrap",
] as const;
const DESCRIPTION_KEYS = [
  "textBelowControl",
  "textBelowLabel",
  "tooltipLabelEnd",
  "tooltipControlEnd",
] as const;
const DESCRIPTIONS = {
  textBelowControl: { type: "text", position: "control-block-end" },
  textBelowLabel: { type: "text", position: "label-block-end" },
  tooltipLabelEnd: { type: "tooltip", position: "label-inline-end" },
  tooltipControlEnd: { type: "tooltip", position: "control-inline-end" },
} satisfies Record<(typeof DESCRIPTION_KEYS)[number], TenonDescriptionConfig>;

// Each control declares one Form-level property; Inherit removes it so the outer Provider,
// personal Form preference and project default apply in that order.
export function FormConfigPanel({
  config,
  onChange,
  hasSelectSettings,
  hasRadioSettings,
  hasUploadSettings,
  hasCascaderSettings,
  hasCheckboxGroupSettings,
}: FormConfigPanelProps) {
  const { t } = useTranslation(["demo", "common"]);
  const id = useId();
  const inherit = { value: INHERIT, label: t("formDemo.inherit") };
  const descriptionKey = DESCRIPTION_KEYS.find(
    (key) =>
      DESCRIPTIONS[key].type === config.description?.type &&
      DESCRIPTIONS[key].position === config.description.position,
  );
  return (
    <div
      role="group"
      aria-label={t("formDemo.formConfig")}
      className="mb-5 grid gap-x-6 gap-y-3 rounded-xl border bg-card px-4 py-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {CHOICE_KEYS.map((key) => (
        <ConfigSelect
          key={key}
          id={`${id}-${key}`}
          label={t(`common:settings.formFields.${key}`)}
          value={config[key] ?? INHERIT}
          items={[
            inherit,
            ...formPreferencesFieldsSchema.shape[key].options.map((value) => ({
              value,
              label: t(`common:settings.options.${value}`),
            })),
          ]}
          onChange={(value) =>
            onChange({
              ...config,
              [key]:
                value === INHERIT ? undefined : formPreferencesFieldsSchema.shape[key].parse(value),
            })
          }
        />
      ))}
      <ConfigSelect
        id={`${id}-labelWidth`}
        label={t("common:settings.formFields.labelWidth")}
        value={getLabelWidthMode(config.labelWidth)}
        items={[
          inherit,
          { value: "auto", label: t("formDemo.auto") },
          { value: "fixed", label: t("formDemo.fixed") },
        ]}
        onChange={(value) =>
          onChange({ ...config, labelWidth: getLabelWidth(value, config.labelWidth) })
        }
      />
      {typeof config.labelWidth === "number" && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <label htmlFor={`${id}-labelWidthValue`} className="text-sm">
            {t("formDemo.labelWidthValue")}
          </label>
          <Input
            id={`${id}-labelWidthValue`}
            type="number"
            min={0}
            step={8}
            inputMode="numeric"
            value={config.labelWidth}
            onChange={(event) =>
              onChange({
                ...config,
                // An emptied field keeps the last width until a new number is typed.
                labelWidth: Number.isNaN(event.target.valueAsNumber)
                  ? config.labelWidth
                  : event.target.valueAsNumber,
              })
            }
            className="w-28"
          />
        </div>
      )}
      <ConfigSelect
        id={`${id}-hasColon`}
        label={t("common:settings.formFields.hasColon")}
        value={config.hasColon === undefined ? INHERIT : String(config.hasColon)}
        items={[
          inherit,
          { value: "true", label: t("common:settings.on") },
          { value: "false", label: t("common:settings.off") },
        ]}
        onChange={(value) =>
          onChange({ ...config, hasColon: value === INHERIT ? undefined : value === "true" })
        }
      />
      {hasSelectSettings && (
        <ConfigSelect
          id={`${id}-selectVirtual`}
          label={t("formDemo.selectVirtual")}
          value={config.select?.virtual === undefined ? INHERIT : String(config.select.virtual)}
          items={[
            inherit,
            { value: "true", label: t("common:settings.on") },
            { value: "false", label: t("common:settings.off") },
          ]}
          onChange={(value) =>
            onChange({
              ...config,
              select: value === INHERIT ? undefined : { virtual: value === "true" },
            })
          }
        />
      )}
      {hasCascaderSettings && (
        <ConfigSelect
          id={`${id}-cascaderSearch`}
          label={t("formDemo.cascaderSearch")}
          value={
            config.cascader?.showSearch === undefined ? INHERIT : String(config.cascader.showSearch)
          }
          items={[
            inherit,
            { value: "true", label: t("common:settings.on") },
            { value: "false", label: t("common:settings.off") },
          ]}
          onChange={(value) =>
            onChange({
              ...config,
              cascader: { showSearch: value === INHERIT ? undefined : value === "true" },
            })
          }
        />
      )}
      {hasRadioSettings && (
        <ConfigSelect
          id={`${id}-radioGroupStyle`}
          label={t("formDemo.radioGroupStyle")}
          value={config.radioGroup?.optionStyle ?? INHERIT}
          items={[
            inherit,
            { value: "radio", label: t("formDemo.radioStyle") },
            { value: "segment", label: t("formDemo.segmentStyle") },
          ]}
          onChange={(value) =>
            onChange({
              ...config,
              radioGroup: {
                optionStyle: value === "radio" || value === "segment" ? value : undefined,
              },
            })
          }
        />
      )}
      {hasCheckboxGroupSettings && (
        <ConfigSelect
          id={`${id}-checkboxGroupOrientation`}
          label={t("formDemo.checkboxGroupOrientation")}
          value={config.checkboxGroup?.orientation ?? INHERIT}
          items={[
            inherit,
            { value: "vertical", label: t("formDemo.verticalChoices") },
            { value: "horizontal", label: t("formDemo.horizontalChoices") },
          ]}
          onChange={(value) =>
            onChange({
              ...config,
              checkboxGroup: {
                orientation: value === "horizontal" || value === "vertical" ? value : undefined,
              },
            })
          }
        />
      )}
      {hasUploadSettings && (
        <>
          <ConfigSelect
            id={`${id}-uploadAccept`}
            label={t("formDemo.uploadAccept")}
            value={config.upload?.accept ?? INHERIT}
            items={[
              inherit,
              { value: "", label: t("formDemo.uploadAny") },
              { value: ".pdf", label: "PDF" },
              { value: "image/*", label: t("formDemo.uploadImages") },
            ]}
            onChange={(value) =>
              onChange({
                ...config,
                upload: { ...config.upload, accept: value === INHERIT ? undefined : value },
              })
            }
          />
          {UPLOAD_CONFIG_CHOICES.map(({ key, label, values }) => (
            <ConfigSelect
              key={key}
              id={`${id}-upload-${key}`}
              label={t(label)}
              value={
                config.upload?.[key] === null ? "none" : String(config.upload?.[key] ?? INHERIT)
              }
              items={[
                inherit,
                ...(key === "concurrency"
                  ? []
                  : [{ value: "none", label: t("formDemo.uploadUnlimited") }]),
                ...values.map((value) => ({ value: String(value), label: String(value) })),
              ]}
              onChange={(value) =>
                onChange({
                  ...config,
                  upload: { ...config.upload, [key]: parseUploadLimit(value) },
                })
              }
            />
          ))}
        </>
      )}
      <ConfigSelect
        id={`${id}-description`}
        label={t("formDemo.description")}
        value={descriptionKey ?? INHERIT}
        items={[
          inherit,
          ...DESCRIPTION_KEYS.map((value) => ({
            value,
            label: t(`formDemo.descriptionOptions.${value}`),
          })),
        ]}
        onChange={(value) => {
          const key = DESCRIPTION_KEYS.find((candidate) => candidate === value);
          onChange({ ...config, description: key ? DESCRIPTIONS[key] : undefined });
        }}
      />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox
          checked={config.readOnly ?? false}
          onCheckedChange={(readOnly) => onChange({ ...config, readOnly })}
        />
        {t("formDemo.readOnly")}
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox
          checked={config.disabled ?? false}
          onCheckedChange={(disabled) => onChange({ ...config, disabled })}
        />
        {t("formDemo.disabled")}
      </label>
    </div>
  );
}

// Inherit removes the declaration, Auto shares the form's widest label and Fixed keeps a number.
function getLabelWidthMode(labelWidth: TenonFormConfig["labelWidth"]) {
  if (labelWidth === undefined) {
    return INHERIT;
  }
  return labelWidth === "auto" ? "auto" : "fixed";
}
// A newly fixed width starts at the project default so the column does not jump to zero.
function getLabelWidth(mode: string, current: TenonFormConfig["labelWidth"]) {
  if (mode === "auto") {
    return "auto";
  }
  if (mode === "fixed") {
    return typeof current === "number" ? current : DEFAULT_FORM_PRESENTATION.labelWidth;
  }
  return undefined;
}

// The closed trigger shows the translated choice, never the internal value, before options mount.
function ConfigSelect({ id, label, value, items, onChange }: ConfigSelectProps) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <Select
        value={value}
        onValueChange={(next) => {
          if (typeof next === "string") {
            onChange(next);
          }
        }}
      >
        <SelectTrigger id={id} className="max-w-full min-w-0">
          <SelectValue>{items.find((item) => item.value === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
