import { RiInputField } from "@remixicon/react";
import { useForm, revalidateLogic } from "@tanstack/react-form";
import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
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

import { BasicInputsDemo } from "./-components/basic-inputs-demo/basic-inputs-demo.tsx";
import { FormConfigPanel } from "./-components/form-config-panel/form-config-panel.tsx";
import { FormStateInspector } from "./-components/form-state-inspector/form-state-inspector.tsx";
import { SelectDemo } from "./-components/select-demo/select-demo.tsx";

export const Route = createFileRoute("/_app/demo/forms")({
  staticData: {
    title: "navigation.formDemo",
    ns: ["demo"],
    nav: { icon: RiInputField, group: "demo", order: 0 },
  },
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
// Delivered stages open from the URL hash, such as #basic; the foundation stage is the default.
const DEMO_STAGES = ["foundation", "basic", "select"] as const;

// This local fixture demonstrates complete drafts and explicit payload selection without a business write.
function FormDemoPage() {
  const { t } = useTranslation(["demo", "common"]);
  const navigate = useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  const stage = DEMO_STAGES.find((item) => item === hash) ?? "foundation";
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
  const { TenonFormItem } = useTenonFormFields(form);
  return (
    <div className="mx-auto max-w-6xl" id={stage}>
      <PageHeader
        // A no-break space keeps the separator from starting a wrapped line.
        title={`${t("common:navigation.formDemo")}\u00a0· ${t(`formDemo.${stage}`)}`}
        description={t("formDemo.introduction")}
      />
      <nav aria-label={t("formDemo.stages")} className="mb-5 flex flex-wrap gap-2">
        {DEMO_STAGES.map((item, index) => (
          <Button
            key={item}
            type="button"
            variant="ghost"
            aria-current={item === stage ? "step" : undefined}
            // As on solid page tabs, brand text and a brand edge mark the selection, since the tint
            // alone barely differs from the page; forced colours, which drop shadows, use an outline.
            className={cn(
              item === stage &&
                "bg-brand-soft font-semibold text-brand shadow-[inset_0_0_0_1px_var(--brand)] hover:bg-brand-soft hover:text-brand forced-colors:outline-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
            )}
            onClick={() => void navigate({ to: "/demo/forms", hash: item })}
          >
            {index + 1} · {t(`formDemo.${item}`)}
          </Button>
        ))}
        <Button type="button" variant="ghost" disabled>
          4 · NumberInput
        </Button>
      </nav>
      <FormConfigPanel
        config={config}
        onChange={setConfig}
        hasSelectSettings={stage === "select"}
      />
      {stage === "basic" && <BasicInputsDemo config={config} />}
      {stage === "select" && <SelectDemo config={config} />}
      {stage === "foundation" && (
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
              <p className="mt-2 text-sm text-muted-foreground">
                {t("formDemo.hiddenDescription")}
              </p>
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
          <form.Subscribe selector={(state) => state.values}>
            {(values) => (
              <FormStateInspector
                description={t("formDemo.modelDescription")}
                model={values}
                payload={submitted}
              />
            )}
          </form.Subscribe>
        </div>
      )}
    </div>
  );
}
