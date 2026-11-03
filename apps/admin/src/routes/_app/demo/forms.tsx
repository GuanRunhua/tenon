import { RiInputField, RiLayoutLine } from "@remixicon/react";
import { useForm, revalidateLogic } from "@tanstack/react-form";
import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";

import { AutoCompleteDemo } from "./-components/autocomplete-demo/autocomplete-demo.tsx";
import { BasicInputsDemo } from "./-components/basic-inputs-demo/basic-inputs-demo.tsx";
import { CascaderDemo } from "./-components/cascader-demo/cascader-demo.tsx";
import { DatePickerDemo } from "./-components/date-picker-demo/date-picker-demo.tsx";
import { FieldDependenciesDemo } from "./-components/field-dependencies-demo/field-dependencies-demo.tsx";
import { FormConfigPanel } from "./-components/form-config-panel/form-config-panel.tsx";
import { FormListDemo } from "./-components/form-list-demo/form-list-demo.tsx";
import { FormStateInspector } from "./-components/form-state-inspector/form-state-inspector.tsx";
import { NumberInputDemo } from "./-components/number-input-demo/number-input-demo.tsx";
import { OverlayFormsDemo } from "./-components/overlay-forms-demo/overlay-forms-demo.tsx";
import { SelectDemo } from "./-components/select-demo/select-demo.tsx";
import { SliderDemo } from "./-components/slider-demo/slider-demo.tsx";
import { StepsFormDemo } from "./-components/steps-form-demo/steps-form-demo.tsx";
import { TagInputDemo } from "./-components/tag-input-demo/tag-input-demo.tsx";
import { TimePickerDemo } from "./-components/time-picker-demo/time-picker-demo.tsx";
import { UploadDemo } from "./-components/upload-demo/upload-demo.tsx";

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
const DEMO_STAGES = [
  "foundation",
  "basic",
  "select",
  "number",
  "slider",
  "time",
  "autocomplete",
  "dependencies",
  "date",
  "date-range",
  "date-time",
  "date-time-range",
  "tags",
  "upload",
  "cascader",
  "steps",
  "overlay",
  "list",
] as const;
// Page options demonstrate PageContainer itself: its footer toolbar modes, short content that the
// footer follows, long content that scrolls under the sticky header, and content loading.
const FOOTER_MODES = ["none", "sticky", "inline"] as const;
const CONTENT_LENGTHS = ["stage", "short", "long"] as const;
const LONG_CONTENT_ROWS = 30;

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
  const [footerMode, setFooterMode] = useState<(typeof FOOTER_MODES)[number]>("none");
  const [contentLength, setContentLength] = useState<(typeof CONTENT_LENGTHS)[number]>("stage");
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState<Omit<DemoModel, "uiNote"> | null>(null);
  // The status reports the latest submit only: each submit clears it first, so a failed one leaves
  // no success text. The inspector keeps the last payload.
  const [isSubmitSuccessful, setIsSubmitSuccessful] = useState(false);
  const form = useForm({
    defaultValues: DEMO_DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: DEMO_MODEL_SCHEMA },
    onSubmit: ({ value }) => {
      const { name, recordId, requestSource } = value;
      setSubmitted({ name, recordId, requestSource });
      setIsSubmitSuccessful(true);
    },
  });
  const { TenonFormItem } = useTenonFormFields(form);
  const pageOptions = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
        <RiLayoutLine aria-hidden="true" />
        {t("formDemo.pageOptions")}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("formDemo.footerToolbar")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={footerMode}
            onValueChange={(value) =>
              setFooterMode(FOOTER_MODES.find((mode) => mode === value) ?? "none")
            }
          >
            {FOOTER_MODES.map((mode) => (
              <DropdownMenuRadioItem key={mode} value={mode}>
                {t(`formDemo.footerModes.${mode}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("formDemo.contentLength")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={contentLength}
            onValueChange={(value) =>
              setContentLength(CONTENT_LENGTHS.find((length) => length === value) ?? "stage")
            }
          >
            {CONTENT_LENGTHS.map((length) => (
              <DropdownMenuRadioItem key={length} value={length}>
                {t(`formDemo.contentLengths.${length}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={isLoading} onCheckedChange={setIsLoading}>
          {t("formDemo.loading")}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const stageContent = (
    <>
      <FormConfigPanel
        config={config}
        onChange={setConfig}
        hasCascaderSettings={stage === "cascader"}
        hasUploadSettings={stage === "upload"}
        hasRadioSettings={stage === "basic"}
        hasCheckboxGroupSettings={stage === "basic"}
        hasSelectSettings={stage === "select" || stage === "dependencies"}
      />
      {stage === "steps" && <StepsFormDemo config={config} />}
      {stage === "overlay" && <OverlayFormsDemo config={config} />}
      {stage === "list" && <FormListDemo config={config} />}
      {stage === "basic" && <BasicInputsDemo config={config} />}
      {stage === "select" && <SelectDemo config={config} />}
      {stage === "upload" && <UploadDemo config={config} />}
      {stage === "cascader" && <CascaderDemo config={config} />}
      {stage === "tags" && <TagInputDemo config={config} />}
      {stage === "date" && <DatePickerDemo config={config} />}
      {stage === "date-range" && <DatePickerDemo config={config} isRange />}
      {stage === "date-time" && <DatePickerDemo key="date-time" config={config} showTime />}
      {stage === "date-time-range" && (
        <DatePickerDemo key="date-time-range" config={config} showTime isRange />
      )}
      {stage === "number" && <NumberInputDemo config={config} />}
      {stage === "slider" && <SliderDemo config={config} />}
      {stage === "time" && <TimePickerDemo config={config} />}
      {stage === "autocomplete" && <AutoCompleteDemo config={config} />}
      {stage === "dependencies" && <FieldDependenciesDemo config={config} />}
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
              <TenonForm<DemoModel>
                form={form}
                {...config}
                onSubmitCapture={() => setIsSubmitSuccessful(false)}
              >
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
                    onClick={() => {
                      setSubmitted(null);
                      setIsSubmitSuccessful(false);
                    }}
                  >
                    {t("formDemo.reset")}
                  </Button>
                  {isSubmitSuccessful && (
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
      )}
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
    // Fills the route content width like every other page.
    <div id={stage}>
      <PageContainer
        header={{
          // A no-break space keeps the separator from starting a wrapped line.
          title: `${t("common:navigation.formDemo")}\u00a0· ${t(`formDemo.${stage}`)}`,
          description: t("formDemo.introduction"),
          actions: pageOptions,
          sticky: true,
        }}
        tabs={{
          label: t("formDemo.stages"),
          items: DEMO_STAGES.map((item, index) => ({
            value: item,
            label: `${index + 1} · ${t(`formDemo.${item}`)}`,
          })),
          value: stage,
          onValueChange: (value) => void navigate({ to: "/demo/forms", hash: value }),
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
    </div>
  );
}
