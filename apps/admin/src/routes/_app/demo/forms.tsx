import { useForm, revalidateLogic } from "@tanstack/react-form";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/form/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/form/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/form/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/form/tenon-form/tenon-form.tsx";
import { PageHeader } from "#/components/layout/page-header/page-header.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";

import { FormConfigPanel } from "./-components/form-config-panel/form-config-panel.tsx";

export const Route = createFileRoute("/_app/demo/forms")({
  staticData: { title: "formDemo.title" },
  component: FormDemoPage,
});

type DemoModel = { name: string; recordId: string; uiNote: string; requestSource: string };
const DEMO_DEFAULTS: DemoModel = {
  name: "Sam",
  recordId: "DEMO-001",
  uiNote: "",
  requestSource: "demo",
};
const DEMO_MODEL_SCHEMA = z.object({
  name: z.string().trim().min(1),
  recordId: z.string().min(1),
  requestSource: z.string().min(1),
  uiNote: z.string(),
});

// This local fixture demonstrates complete drafts and explicit payload selection without a business write.
function FormDemoPage() {
  const { t } = useTranslation();
  const [config, setConfig] = useState<TenonFormConfig>({
    layout: "vertical",
    readOnly: false,
    disabled: false,
  });
  const [submitted, setSubmitted] = useState<Omit<DemoModel, "uiNote"> | null>(null);
  const form = useForm({
    defaultValues: DEMO_DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: DEMO_MODEL_SCHEMA },
    onSubmit: ({ value }) => {
      const { name, recordId, requestSource } = value;
      setSubmitted({ name, recordId, requestSource });
    },
  });
  const { Item: TenonFormItem } = useTenonFormFields(form);
  return (
    <div className="mx-auto max-w-6xl" id="foundation">
      <PageHeader title={t("formDemo.title")} description={t("formDemo.introduction")} />
      <nav aria-label={t("formDemo.stages")} className="mb-5 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" aria-current="step">
          1 · {t("formDemo.foundation")}
        </Button>
        <Button type="button" variant="ghost" disabled>
          2 · {t("formDemo.basic")}
        </Button>
        <Button type="button" variant="ghost" disabled>
          3 · Select
        </Button>
        <Button type="button" variant="ghost" disabled>
          4 · NumberInput
        </Button>
      </nav>
      <FormConfigPanel config={config} onChange={setConfig} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section
          className="rounded-xl border bg-card p-5 sm:p-6"
          aria-labelledby="demo-profile-title"
        >
          <h2 id="demo-profile-title" className="text-lg font-semibold">
            {t("formDemo.profile")}
          </h2>
          <p className="mt-1 mb-5 text-sm text-muted-foreground">{t("formDemo.configuration")}</p>
          <TenonFormConfigProvider layout="vertical">
            <TenonForm<DemoModel> form={form} {...config}>
              <FieldGroup>
                <TenonFormItem
                  name="name"
                  label={t("formDemo.name")}
                  required
                  description={{ content: t("formDemo.nameDescription"), type: "tooltip" }}
                  helperText={t("formDemo.nameHelper")}
                >
                  {({ field, controlProps }) => (
                    <Input
                      {...controlProps}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                    />
                  )}
                </TenonFormItem>
                <TenonFormItem
                  name="recordId"
                  label={t("formDemo.recordId")}
                  readOnly
                  renderReadOnly={({ value, name }) => (
                    <code data-field-name={name} className="rounded bg-muted px-2 py-1 text-sm">
                      {value}
                    </code>
                  )}
                  description={t("formDemo.recordDescription")}
                >
                  {({ field, controlProps }) => (
                    <Input
                      {...controlProps}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                    />
                  )}
                </TenonFormItem>
                <TenonFormItem
                  name="uiNote"
                  readOnly={false}
                  label={t("formDemo.uiNote")}
                  description={t("formDemo.noteDescription")}
                  helperText={{ content: t("formDemo.noteHelper"), type: "info" }}
                >
                  {({ field, controlProps }) => (
                    <Input
                      {...controlProps}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                    />
                  )}
                </TenonFormItem>
                <TenonFormItem
                  name="requestSource"
                  label={t("formDemo.requestSource")}
                  hidden
                  required
                >
                  {() => null}
                </TenonFormItem>
              </FieldGroup>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button type="submit" data-form-action="" disabled={config.disabled}>
                  {t("formDemo.submit")}
                </Button>
                <Button
                  type="reset"
                  data-form-action=""
                  variant="outline"
                  onClick={() => setSubmitted(null)}
                >
                  {t("formDemo.reset")}
                </Button>
                {submitted && (
                  <span role="status" className="text-sm text-success">
                    {t("formDemo.submitted")}
                  </span>
                )}
              </div>
            </TenonForm>
          </TenonFormConfigProvider>
          <details className="mt-6 border-t pt-4">
            <summary className="cursor-pointer text-sm font-medium">
              {t("formDemo.hiddenScenario")}
            </summary>
            <p className="mt-2 text-sm text-muted-foreground">{t("formDemo.hiddenDescription")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  form.setFieldValue("requestSource", "");
                  void form.handleSubmit();
                }}
              >
                {t("formDemo.hiddenError")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => form.setFieldValue("requestSource", "demo")}
              >
                {t("formDemo.hiddenRecovery")}
              </Button>
            </div>
          </details>
        </section>
        <aside className="rounded-xl border bg-card p-5" aria-label={t("formDemo.inspector")}>
          <h2 className="font-semibold">{t("formDemo.model")}</h2>
          <p className="mt-1 mb-3 text-xs text-muted-foreground">
            {t("formDemo.modelDescription")}
          </p>
          <form.Subscribe selector={(state) => state.values}>
            {(values) => (
              <pre
                className="overflow-auto rounded-lg bg-muted p-3 text-xs leading-6"
                data-demo-model=""
              >
                {JSON.stringify(values, null, 2)}
              </pre>
            )}
          </form.Subscribe>
          <h3 className="mt-5 mb-2 text-sm font-medium">{t("formDemo.payload")}</h3>
          <pre
            className="overflow-auto rounded-lg bg-muted p-3 text-xs leading-6"
            data-demo-payload=""
          >
            {submitted ? JSON.stringify(submitted, null, 2) : "—"}
          </pre>
        </aside>
      </div>
    </div>
  );
}
