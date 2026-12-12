import { RiLayout2Line } from "@remixicon/react";
import { revalidateLogic } from "@tanstack/react-form";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";
import { DemoSheet } from "#/routes/_app/demo/-components/demo-sheet/demo-sheet.tsx";
import { FormConfigPanel } from "#/routes/_app/demo/-components/form-config-panel/form-config-panel.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";
export const Route = createFileRoute("/_app/demo/advanced-forms/layout")({
  staticData: {
    title: "navigation.layoutDemo",
    ns: ["demo"],
    nav: { icon: RiLayout2Line, group: "demo", order: 0 },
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
// Page options demonstrate PageContainer itself: its footer toolbar modes, short content that the
// footer follows, long content that scrolls under the sticky header, and content loading.
const FOOTER_MODES = ["none", "sticky", "inline"] as const;
const CONTENT_LENGTHS = ["stage", "short", "long"] as const;
const LONG_CONTENT_ROWS = 30;

// This local fixture demonstrates complete drafts and explicit payload selection without a business write.
function FormDemoPage() {
  const { t } = useTranslation(["demo", "common"]);
  const [config, setConfig] = useState<TenonFormConfig>({
    layout: "vertical",
    readOnly: false,
    disabled: false,
  });
  const [footerMode, setFooterMode] = useState<(typeof FOOTER_MODES)[number]>("none");
  const [contentLength, setContentLength] = useState<(typeof CONTENT_LENGTHS)[number]>("stage");
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState<Omit<DemoModel, "uiNote"> | null>(null);
  // The status reports the latest submit only: each submit clears it first, so a failed one leaves
  // no success text. The inspector keeps the last payload.
  const [isSubmitSuccessful, setIsSubmitSuccessful] = useState(false);
  const form = useTenonForm({
    defaultValues: DEMO_DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: DEMO_MODEL_SCHEMA },
    onSubmit: ({ value }) => {
      const { name, recordId, requestSource } = value;
      setSubmitted({ name, recordId, requestSource });
      setIsSubmitSuccessful(true);
    },
  });
  const pageOptions = (
    <DemoSheet title={t("formDemo.pageOptions")}>
      <DemoSelect
        label={t("formDemo.footerToolbar")}
        value={footerMode}
        items={FOOTER_MODES.map((value) => ({ value, label: t(`formDemo.footerModes.${value}`) }))}
        onChange={setFooterMode}
      />
      <DemoSelect
        label={t("formDemo.contentLength")}
        value={contentLength}
        items={CONTENT_LENGTHS.map((value) => ({
          value,
          label: t(`formDemo.contentLengths.${value}`),
        }))}
        onChange={setContentLength}
      />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox checked={isLoading} onCheckedChange={setIsLoading} />
        {t("formDemo.loading")}
      </label>
    </DemoSheet>
  );
  const stageContent = (
    <>
      <div className="grid grid-cols-1 gap-3">
        <section
          className="rounded-xl border bg-card p-5 sm:p-6"
          aria-labelledby="demo-profile-title"
        >
          <h2 id="demo-profile-title" className="text-lg font-semibold">
            {t("formDemo.profile")}
          </h2>
          <p className="mt-1 mb-5 text-sm text-muted-foreground">{t("formDemo.configuration")}</p>
          <TenonFormConfigProvider layout="vertical">
            <TenonForm<DemoModel>
              form={form}
              {...config}
              onSubmitCapture={() => setIsSubmitSuccessful(false)}
            >
              <FieldGroup>
                <form.Item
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
                </form.Item>
                <form.Item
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
                </form.Item>
                <form.Item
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
                </form.Item>
                <form.Item name="requestSource" label={t("formDemo.requestSource")} hidden required>
                  {() => null}
                </form.Item>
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
                    setSubmitted(null);
                    setIsSubmitSuccessful(false);
                  }}
                >
                  {t("formDemo.reset")}
                </Button>
                {isSubmitSuccessful && (
                  <span role="status" className="text-sm text-tn-success-fg">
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
                  setIsSubmitSuccessful(false);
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
      {contentLength === "long" && (
        <section
          className="mt-5 rounded-xl border bg-card p-5 sm:p-6"
          aria-labelledby="demo-long-content-title"
        >
          <h2 id="demo-long-content-title" className="text-lg font-semibold">
            {t("formDemo.longContent")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("formDemo.longContentDescription")}
          </p>
          <ol className="mt-4 divide-y text-sm">
            {Array.from({ length: LONG_CONTENT_ROWS }, (_, index) => (
              <li key={index} className="py-3">
                {t("formDemo.longContentRow", { index: index + 1 })}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
  return (
    <PageContainer
      header={{
        title: t("common:navigation.layoutDemo"),
        sticky: true,
        actions: (
          <>
            {pageOptions}
            <FormConfigPanel config={config} onChange={setConfig} hasSelectSettings={false} />
          </>
        ),
      }}
      content={{ loading: isLoading }}
      footer={
        footerMode === "none"
          ? undefined
          : {
              sticky: footerMode === "sticky",
              actions: (
                <Button
                  type="button"
                  // The bottom-anchored toast, rather than the top message, shows the bar's clearance.
                  onClick={() => toast.add({ description: t("formDemo.footerNotification") })}
                >
                  {t("formDemo.showNotification")}
                </Button>
              ),
            }
      }
    >
      {contentLength === "short" ? (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          {t("formDemo.shortContent")}
        </p>
      ) : (
        stageContent
      )}
    </PageContainer>
  );
}
