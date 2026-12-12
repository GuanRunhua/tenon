import { revalidateLogic } from "@tanstack/react-form";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  CascaderPrimitive,
  TenonFormCascaderOption,
} from "#/components/tenon/tenon-form/types/tenon-form-cascader.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "#/components/ui/select.tsx";
import { DemoSheet } from "#/routes/_app/demo/-components/demo-sheet/demo-sheet.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";
const EXAMPLES = [
  "multiple",
  "single",
  "search",
  "overflow",
  "retained",
  "readonly",
  "narrow",
  "empty",
] as const;
type Example = (typeof EXAMPLES)[number];
type Model = { region: CascaderPrimitive | null; regions: CascaderPrimitive[] };
const DEFAULTS: Model = { region: "shenzhen", regions: ["shenzhen", "tokyo"] };
const PRIMITIVE = z.union([z.string(), z.number(), z.boolean()]);
const SCHEMA = z.object({ region: PRIMITIVE.nullable(), regions: z.array(PRIMITIVE) });
function valuesFor(example: Example): Model {
  if (example === "retained") {
    return {
      region: null,
      regions: ["shenzhen", "archived-city", "legacy-region", "china", "legacy-region"],
    };
  }
  if (example === "overflow" || example === "readonly") {
    return {
      region: null,
      regions: ["shenzhen", "tokyo", "paris", "berlin", "osaka", "guangzhou"],
    };
  }
  if (example === "narrow") {
    return { region: null, regions: ["southern-operations-desk"] };
  }
  if (example === "empty") {
    return { region: null, regions: [] };
  }
  return { ...DEFAULTS, regions: [...DEFAULTS.regions] };
}
// Local fixtures exercise immediate canonical values. Submission only updates the inspector.
export function CascaderDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const id = useId();
  const [example, setExample] = useState<Example>("multiple");
  const [submitted, setSubmitted] = useState<Model | null>(null),
    [successful, setSuccessful] = useState(false);
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: SCHEMA },
    onSubmit: ({ value }) => {
      setSubmitted(value);
      setSuccessful(true);
    },
  });
  const label = (
    key:
      | "asia"
      | "china"
      | "japan"
      | "shenzhen"
      | "guangzhou"
      | "hangzhou"
      | "tokyo"
      | "osaka"
      | "europe"
      | "france"
      | "paris"
      | "germany"
      | "berlin"
      | "archivedCity"
      | "archivedRegion"
      | "noEnabled"
      | "blocked"
      | "guangdong"
      | "district"
      | "southern"
      | "logistics"
      | "primitives"
      | "zero"
      | "false"
      | "empty"
      | "numberOne"
      | "stringOne",
  ) => t(`formDemo.cascaderFields.nodes.${key}`);
  const deep: TenonFormCascaderOption = {
    value: "guangdong",
    label: label("guangdong"),
    children: [
      {
        value: "greater-guangzhou",
        label: label("district"),
        children: [
          { value: "southern-operations-desk", label: label("southern") },
          { value: "logistics", label: label("logistics") },
        ],
      },
    ],
  };
  const options: readonly TenonFormCascaderOption[] = [
    {
      value: "asia",
      label: <strong>{label("asia")}</strong>,
      textValue: label("asia"),
      children: [
        {
          value: "china",
          label: label("china"),
          children:
            example === "narrow"
              ? [deep]
              : [
                  { value: "shenzhen", label: label("shenzhen") },
                  { value: "guangzhou", label: label("guangzhou") },
                  { value: "hangzhou", label: label("hangzhou") },
                  { value: "archived-city", label: label("archivedCity"), disabled: true },
                ],
        },
        {
          value: "japan",
          label: label("japan"),
          children: [
            { value: "tokyo", label: label("tokyo") },
            { value: "osaka", label: label("osaka") },
          ],
        },
        {
          value: "no-enabled",
          label: label("noEnabled"),
          children: [{ value: "blocked", label: label("blocked"), disabled: true }],
        },
      ],
    },
    {
      value: "europe",
      label: label("europe"),
      children: [
        {
          value: "france",
          label: label("france"),
          children: [{ value: "paris", label: label("paris") }],
        },
        {
          value: "germany",
          label: label("germany"),
          children: [{ value: "berlin", label: label("berlin") }],
        },
      ],
    },
    {
      value: "primitives",
      label: label("primitives"),
      children: [
        { value: 0, label: label("zero") },
        { value: false, label: label("false") },
        { value: "", label: label("empty") },
        { value: 1, label: label("numberOne") },
        { value: "1", label: label("stringOne") },
      ],
    },
    {
      value: "archived-region",
      label: label("archivedRegion"),
      disabled: true,
      children: [{ value: "archived-other", label: label("archivedCity") }],
    },
  ];
  const isSingle = example === "single";
  const isReadOnly = example === "readonly";
  let tagCount = 3;
  if (isReadOnly) {
    tagCount = 0;
  } else if (example === "overflow") {
    tagCount = 2;
  }
  const maximum = example === "multiple" || example === "retained" ? 3 : undefined;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <section
        className="min-w-0 rounded-xl border bg-card p-5 sm:p-6"
        aria-labelledby={`${id}-title`}
      >
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          {t(`formDemo.cascaderFields.titles.${example}`)}
        </h2>
        <p className="mt-1 mb-5 max-w-[75ch] text-sm text-muted-foreground">
          {t(`formDemo.cascaderFields.descriptions.${example}`)}
        </p>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm
            form={form}
            {...config}
            aria-label={t("formDemo.cascaderFields.form")}
            onSubmitCapture={() => setSuccessful(false)}
          >
            <FieldGroup>
              {isSingle ? (
                <form.Cascader
                  name="region"
                  label={t("formDemo.cascaderFields.region")}
                  allowClear
                  options={options}
                  description={t("formDemo.cascaderFields.singleHelp")}
                />
              ) : (
                <form.Cascader
                  name="regions"
                  label={t("formDemo.cascaderFields.regions")}
                  multiple
                  allowClear
                  options={example === "empty" ? [] : options}
                  minSelected={example === "multiple" ? 1 : undefined}
                  maxSelected={maximum}
                  maxTagCount={tagCount}
                  readOnly={isReadOnly || undefined}
                  description={t("formDemo.cascaderFields.multipleHelp")}
                />
              )}
              {example === "empty" && (
                <form.Cascader
                  name="region"
                  label={t("formDemo.cascaderFields.disabled")}
                  options={options.map((option) => ({ ...option, disabled: true }))}
                />
              )}
            </FieldGroup>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Button type="submit" data-form-action="" disabled={config.disabled}>
                {t("formDemo.submit")}
              </Button>
              <Button
                type="reset"
                data-form-action=""
                variant="outline"
                onClick={() => {
                  setExample("multiple");
                  setSubmitted(null);
                  setSuccessful(false);
                }}
              >
                {t("formDemo.reset")}
              </Button>
              {successful && (
                <span role="status" className="text-sm text-tn-success-fg">
                  {t("formDemo.submitted")}
                </span>
              )}
            </div>
          </TenonForm>
        </TenonFormConfigProvider>
        <div className="mt-5 border-t pt-4">
          <DemoSheet title={t("formDemo.options")}>
            <label htmlFor={`${id}-example`} className="text-sm">
              {t("formDemo.cascaderFields.example")}
            </label>
            <Select
              value={example}
              onValueChange={(value) => {
                const selected = EXAMPLES.find((item) => item === value);
                if (!selected) {
                  return;
                }
                setExample(selected);
                form.reset(valuesFor(selected), { keepDefaultValues: true });
                setSubmitted(null);
                setSuccessful(false);
              }}
            >
              <SelectTrigger id={`${id}-example`} className="max-w-full min-w-0">
                <SelectValue>{t(`formDemo.cascaderFields.examples.${example}`)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {EXAMPLES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {t(`formDemo.cascaderFields.examples.${item}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </DemoSheet>
        </div>
        {example === "retained" && (
          <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSuccessful(false);
                void form.handleSubmit();
              }}
            >
              {t("formDemo.cascaderFields.nativeSubmit")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => form.setFieldValue("regions", ["shenzhen"])}
            >
              {t("formDemo.cascaderFields.repair")}
            </Button>
          </div>
        )}
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.cascaderFields.modelDescription")}
            model={values}
            payload={submitted}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
