import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

import { formatDependencySnapshot } from "../../utils/format-dependency-snapshot.util.ts";
import { DependencyToolSelect } from "../dependency-tool-select/dependency-tool-select.tsx";

type ConditionalModel = {
  invoiceEnabled: boolean;
  taxId: string;
  plan: "basic" | "pro";
  amount: number | null;
};
const DEFAULTS: ConditionalModel = { invoiceEnabled: true, taxId: "", plan: "pro", amount: 350 };
const FIELD_MODES = ["inherit", "editable", "readOnly", "disabled"] as const;

// Native validators own the bound and submission, including values that are currently hidden.
function useConditionalForm(onSubmit: (value: ConditionalModel) => void) {
  return useTenonForm({ defaultValues: DEFAULTS, onSubmit: ({ value }) => onSubmit(value) });
}

// Keep hooks in a component while Dependency supplies only the selected values used for presentation.
function AmountField({
  form,
  plan,
  mode,
}: {
  form: ReturnType<typeof useConditionalForm>;
  plan: ConditionalModel["plan"];
  mode: (typeof FIELD_MODES)[number];
}) {
  const { t } = useTranslation(["demo", "common"]);
  const validateAmount = ({ value }: { value: number | null }) => {
    if (value === null || !Number.isFinite(value)) {
      return t("formDemo.dependencyFields.validAmount");
    }
    const maximum = form.getFieldValue("plan") === "pro" ? 1000 : 100;
    return value > maximum
      ? t("formDemo.dependencyFields.overMaximum", { maximum, value })
      : undefined;
  };
  return (
    <form.NumberInput
      name="amount"
      label={t("formDemo.dependencyFields.amount")}
      required
      thousandSeparator
      readOnly={mode === "inherit" ? undefined : mode === "readOnly"}
      disabled={mode === "inherit" ? undefined : mode === "disabled"}
      helperText={t("formDemo.dependencyFields.boundHint", {
        maximum: plan === "pro" ? 1000 : 100,
      })}
      validators={{
        onChangeListenTo: ["plan"],
        onChange: validateAmount,
        onBlur: validateAmount,
        onSubmit: validateAmount,
      }}
    />
  );
}

// Hidden retains the native FieldApi; omitting the member uses native unmount semantics.
export function ConditionalFieldsDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo", "common"]);
  const [visibility, setVisibility] = useState<"hidden" | "omitted">("hidden");
  const [fieldMode, setFieldMode] = useState<(typeof FIELD_MODES)[number]>("inherit");
  const [submitted, setSubmitted] = useState<ConditionalModel | null>(null);
  const [isSuccessful, setIsSuccessful] = useState(false);
  const [taxIdFocusRequest, setTaxIdFocusRequest] = useState(0);
  const formElement = useRef<HTMLFormElement>(null);
  // The recovery action disappears after revealing its field; focus only after that DOM commit.
  useLayoutEffect(() => {
    if (taxIdFocusRequest > 0) {
      formElement.current?.querySelector<HTMLInputElement>('input[name="taxId"]')?.focus();
    }
  }, [taxIdFocusRequest]);
  const form = useConditionalForm((value) => {
    setSubmitted(value);
    setIsSuccessful(true);
  });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section
        className="min-w-0 rounded-xl border bg-card p-5 sm:p-6"
        aria-labelledby="dependency-conditions-title"
      >
        <h2 id="dependency-conditions-title" className="text-lg font-semibold">
          {t("formDemo.dependencyFields.conditionsTitle")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.dependencyFields.conditionsIntro")}
        </p>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm
            ref={formElement}
            form={form}
            {...config}
            onSubmitCapture={() => setIsSuccessful(false)}
          >
            <FieldGroup>
              <form.Switch
                name="invoiceEnabled"
                label={t("formDemo.dependencyFields.invoiceSettings")}
              >
                {t("formDemo.dependencyFields.invoiceEnabled")}
              </form.Switch>
              <form.Dependency names={["invoiceEnabled"]}>
                {({ invoiceEnabled }) =>
                  (invoiceEnabled || visibility === "hidden") && (
                    <form.Input
                      name="taxId"
                      label={t("formDemo.dependencyFields.taxId")}
                      required
                      hidden={!invoiceEnabled}
                      helperText={t("formDemo.dependencyFields.taxHint")}
                      validators={{
                        onChange: ({ value }) =>
                          value.trim() ? undefined : t("common:validation.required"),
                        onSubmit: ({ value }) =>
                          value.trim() ? undefined : t("common:validation.required"),
                      }}
                    />
                  )
                }
              </form.Dependency>
              <form.Select
                name="plan"
                label={t("formDemo.dependencyFields.plan")}
                options={[
                  { value: "basic", label: t("formDemo.dependencyFields.basicPlan") },
                  { value: "pro", label: t("formDemo.dependencyFields.proPlan") },
                ]}
              />
              <form.Dependency names={["plan"]}>
                {({ plan }) => <AmountField form={form} plan={plan} mode={fieldMode} />}
              </form.Dependency>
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
                  setIsSuccessful(false);
                }}
              >
                {t("formDemo.reset")}
              </Button>
              {isSuccessful && (
                <span role="status" className="text-sm text-tn-success-fg">
                  {t("formDemo.submitted")}
                </span>
              )}
            </div>
            <form.Dependency names={["invoiceEnabled"]}>
              {({ invoiceEnabled }) =>
                !invoiceEnabled &&
                visibility === "hidden" && (
                  <form.Subscribe selector={(state) => state.fieldMeta.taxId}>
                    {(meta) => (
                      <div className="mt-3">
                        {meta?.isTouched && !meta.isValid && (
                          <p role="alert" className="mb-2 text-sm text-tn-error-fg">
                            {t("formDemo.dependencyFields.hiddenTaxError")}
                          </p>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            form.setFieldValue("invoiceEnabled", true, { dontUpdateMeta: true });
                            setTaxIdFocusRequest((request) => request + 1);
                          }}
                        >
                          {t("formDemo.dependencyFields.revealInvoice")}
                        </Button>
                      </div>
                    )}
                  </form.Subscribe>
                )
              }
            </form.Dependency>
          </TenonForm>
        </TenonFormConfigProvider>
        <details open className="mt-6 border-t pt-4">
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.dependencyFields.visibilityScenarios")}
          </summary>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <DependencyToolSelect
              label={t("formDemo.dependencyFields.whenOff")}
              value={visibility}
              onChange={(value) => setVisibility(value === "omitted" ? "omitted" : "hidden")}
              items={[
                { value: "hidden", label: t("formDemo.dependencyFields.hidden") },
                { value: "omitted", label: t("formDemo.dependencyFields.omitted") },
              ]}
            />
            <DependencyToolSelect
              label={t("formDemo.dependencyFields.amountMode")}
              value={fieldMode}
              onChange={(value) =>
                setFieldMode(FIELD_MODES.find((mode) => mode === value) ?? "inherit")
              }
              items={FIELD_MODES.map((mode) => ({
                value: mode,
                label: t(`formDemo.dependencyFields.modes.${mode}`),
              }))}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => form.setFieldValue("plan", "basic", { dontUpdateMeta: true })}
            >
              {t("formDemo.dependencyFields.lowerBound")}
            </Button>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("formDemo.dependencyFields.visibilityHint")}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("formDemo.dependencyFields.validationHint")}
          </p>
        </details>
      </section>
      <form.Dependency names={["invoiceEnabled", "plan"]}>
        {(selection) => (
          <form.Subscribe selector={(state) => state.values}>
            {(values) => (
              <FormStateInspector
                description={t("formDemo.dependencyFields.modelHint")}
                model={values}
                payload={submitted}
                selection={{
                  description: t("formDemo.dependencyFields.conditionsSelection"),
                  formattedValue: formatDependencySnapshot({
                    ...selection,
                    visibility,
                    maximum: selection.plan === "pro" ? 1000 : 100,
                  }),
                }}
              />
            )}
          </form.Subscribe>
        )}
      </form.Dependency>
    </div>
  );
}
