import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TagCondition,
  TenonFormTagInputProps,
} from "#/components/tenon/tenon-form/types/tenon-form-tag.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { DemoSheet } from "#/routes/_app/demo/-components/demo-sheet/demo-sheet.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type TagDemoModel = { tags: string[] | null };
const DEFAULTS: TagDemoModel = { tags: ["React", "TypeScript"] };
const TONES = ["none", "info", "warning", "error"] as const;

// The real member demonstrates exact external values and independent feedback/submission policies.
export function TagInputDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo", "common"]);
  const [tone, setTone] = useState<NonNullable<TenonFormTagInputProps["feedbackTone"]>>("warning");
  const [allow, setAllow] = useState<readonly TagCondition[]>(["duplicate", "empty_string"]);
  const [allowClear, setAllowClear] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [payload, setPayload] = useState<TagDemoModel | null>(null);
  const [isSuccessful, setIsSuccessful] = useState(false);
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    onSubmit: ({ value }) => {
      setPayload(value);
      setIsSuccessful(true);
    },
  });
  // Replacing committed values deliberately preserves a still-active append draft.
  function replace(tags: TagDemoModel["tags"]) {
    form.setFieldValue("tags", tags);
    setIsSuccessful(false);
  }
  return (
    <div className="grid grid-cols-1 gap-3">
      <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="demo-tags-title">
        <h2 id="demo-tags-title" className="text-lg font-semibold">
          {t("formDemo.tagFields.form")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.tagFields.configuration")}
        </p>
        <div className="mb-5">
          <DemoSheet title={t("formDemo.options")}>
            <label className="grid gap-1 text-sm">
              {t("formDemo.tagFields.tone")}
              <Select
                value={tone}
                onValueChange={(value) =>
                  setTone(TONES.find((item) => item === value) ?? "warning")
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue>{t(`formDemo.tagFields.tones.${tone}`)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {TONES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {t(`formDemo.tagFields.tones.${item}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={allowClear}
                onCheckedChange={(checked) => setAllowClear(checked === true)}
              />
              {t("formDemo.tagFields.allowClear")}
            </label>
            {(["duplicate", "empty_string"] as const).map((condition) => (
              <label key={condition} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={allow.includes(condition)}
                  onCheckedChange={(checked) => {
                    setAllow((previous) =>
                      checked
                        ? [...previous, condition]
                        : previous.filter((item) => item !== condition),
                    );
                    setIsSuccessful(false);
                  }}
                />
                {t(`formDemo.tagFields.allow_${condition}`)}
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={hidden}
                onCheckedChange={(checked) => {
                  setHidden(checked === true);
                  setIsSuccessful(false);
                }}
              />
              {t("formDemo.tagFields.hidden")}
            </label>
          </DemoSheet>
        </div>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm
            form={form}
            {...config}
            onSubmitCapture={() => setIsSuccessful(false)}
            onInputCapture={() => setIsSuccessful(false)}
          >
            <form.TagInput
              name="tags"
              label={t("formDemo.tagFields.skills")}
              placeholder={t("formDemo.tagFields.placeholder")}
              hidden={hidden}
              allowClear={allowClear}
              allowSubmitWith={allow}
              feedbackTone={tone}
              description={t(
                config.readOnly || config.disabled || hidden
                  ? "formDemo.tagFields.noneditable"
                  : "formDemo.tagFields.description",
              )}
              validators={{
                onChange: ({ value }) =>
                  value?.includes("blocked") ? t("formDemo.tagFields.businessError") : undefined,
                onSubmit: ({ value }) =>
                  value?.includes("blocked") ? t("formDemo.tagFields.businessError") : undefined,
              }}
            />
            <div className="mt-6 flex flex-wrap gap-2">
              <Button type="submit">{t("formDemo.submit")}</Button>
              <Button type="reset" variant="outline" onClick={() => setIsSuccessful(false)}>
                {t("formDemo.reset")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsSuccessful(false);
                  void form.handleSubmit();
                }}
              >
                {t("formDemo.tagFields.direct")}
              </Button>
            </div>
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              {isSuccessful ? t("formDemo.submitted") : ""}
            </p>
          </TenonForm>
        </TenonFormConfigProvider>
        <details className="mt-6 border-t pt-4">
          <summary className="cursor-pointer text-sm font-medium">
            {t("formDemo.tagFields.external")}
          </summary>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("formDemo.tagFields.externalDescription")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => replace(["React", "React", "", " ", " React "])}
            >
              {t("formDemo.tagFields.anomalies")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                replace([
                  "React",
                  "TypeScript",
                  ...Array.from({ length: 7 }, (_, index) => `Skill ${index + 1}`),
                  "A-long-unbroken-tag-value-that-remains-complete-and-removable-at-narrow-widths",
                ])
              }
            >
              {t("formDemo.tagFields.many")}
            </Button>
            <Button type="button" variant="outline" onClick={() => replace(null)}>
              {t("formDemo.tagFields.absent")}
            </Button>
            <Button type="button" variant="outline" onClick={() => replace(DEFAULTS.tags)}>
              {t("formDemo.tagFields.repair")}
            </Button>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{t("formDemo.tagFields.motion")}</p>
        </details>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(model) => (
          <FormStateInspector
            description={t("formDemo.tagFields.modelDescription")}
            model={model}
            payload={payload}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
