import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type NumberDemoModel = {
  amount: number | null;
  quantity: number | null;
  percentage: number | null;
  adjustment?: number | null;
  exchangeRate: number | null;
  total: number;
  refunded: number | null;
  fee: number | null;
};
// Every editable value starts valid; typing out of range or the details button makes a submit fail.
const NUMBER_DEFAULTS: NumberDemoModel = {
  amount: 1250.5,
  quantity: 3,
  percentage: 12.5,
  exchangeRate: 1.239,
  total: 3751.5,
  refunded: 0,
  fee: null,
};
// The form-level schema checks ranges, first on submit and then on change. Required and whole
// numbers are field validators on the same dynamic timing, since the schema's null and integer
// messages read as a type error rather than naming the problem.
const NUMBER_SCHEMA = z.object({
  amount: z.number().min(0).nullable(),
  quantity: z.number().min(1).max(999).nullable(),
  percentage: z.number().min(0).max(100).nullable(),
  adjustment: z.number().nullable().optional(),
  exchangeRate: z.number().nullable(),
  total: z.number(),
  refunded: z.number().nullable(),
  fee: z.number().nullable(),
});

// One local form shows every NumberInput scene; submission only records the payload.
export function NumberInputDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo", "common"]);
  const [submitted, setSubmitted] = useState<NumberDemoModel | null>(null);
  // The status reports the latest submit only: each submit through the form clears it first, so
  // one that fails or stops at an unfinished number leaves no success text. The inspector keeps
  // the last payload.
  const [isSubmitSuccessful, setIsSubmitSuccessful] = useState(false);
  const form = useForm({
    defaultValues: NUMBER_DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: NUMBER_SCHEMA },
    onSubmit: ({ value }) => {
      setSubmitted(value);
      setIsSubmitSuccessful(true);
    },
  });
  const { TenonFormNumberInput } = useTenonFormFields(form);
  const required = ({ value }: { value: number | null }) =>
    value === null ? t("common:validation.required") : undefined;
  // Typed "." and "-" stay in the text, so "1.5" and "-5" reach validation instead of turning into
  // 15 and 5; the schema then checks the range.
  const requiredWholeNumber = ({ value }: { value: number | null }) =>
    required({ value }) ??
    (Number.isInteger(value) ? undefined : t("formDemo.numberFields.wholeNumber"));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="demo-number-title">
        <h2 id="demo-number-title" className="text-lg font-semibold">
          {t("formDemo.numberFields.form")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.numberFields.configuration")}
        </p>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm<NumberDemoModel>
            form={form}
            {...config}
            onSubmitCapture={() => setIsSubmitSuccessful(false)}
          >
            <FieldGroup>
              <TenonFormNumberInput
                name="amount"
                label={t("formDemo.numberFields.amount")}
                required
                prefix="$"
                thousandSeparator
                decimalScale={2}
                fixedDecimalScale
                description={t("formDemo.numberFields.amountDescription")}
                validators={{ onDynamic: required }}
              />
              <TenonFormNumberInput
                name="quantity"
                label={t("formDemo.numberFields.quantity")}
                required
                description={t("formDemo.numberFields.quantityDescription")}
                validators={{ onDynamic: requiredWholeNumber }}
              />
              <TenonFormNumberInput
                name="percentage"
                label={t("formDemo.numberFields.percentage")}
                suffix="%"
                decimalScale={1}
                description={t("formDemo.numberFields.percentageDescription")}
              />
              <TenonFormNumberInput
                name="adjustment"
                label={t("formDemo.numberFields.adjustment")}
                placeholder={t("formDemo.numberFields.adjustmentPlaceholder")}
                description={t("formDemo.numberFields.adjustmentDescription")}
              />
              <TenonFormNumberInput
                name="exchangeRate"
                label={t("formDemo.numberFields.exchangeRate")}
                decimalScale={2}
                description={t("formDemo.numberFields.exchangeRateDescription")}
              />
              <TenonFormNumberInput
                name="total"
                label={t("formDemo.numberFields.total")}
                readOnly
                prefix="$"
                thousandSeparator
                decimalScale={2}
                fixedDecimalScale
                description={t("formDemo.numberFields.totalDescription")}
              />
              <TenonFormNumberInput
                name="refunded"
                label={t("formDemo.numberFields.refunded")}
                readOnly
                prefix="$"
                decimalScale={2}
                fixedDecimalScale
                description={t("formDemo.numberFields.refundedDescription")}
              />
              <TenonFormNumberInput
                name="fee"
                label={t("formDemo.numberFields.fee")}
                readOnly
                prefix="$"
                description={t("formDemo.numberFields.feeDescription")}
              />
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
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.numberFields.focusScenario")}
          </summary>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("formDemo.numberFields.focusScenarioDescription")}
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            // Both fail their field validators together; TanStack runs the form schema, which holds
            // the ranges, only once every field passes.
            onClick={() => {
              form.setFieldValue("amount", null);
              form.setFieldValue("quantity", null);
            }}
          >
            {t("formDemo.numberFields.focusInvalid")}
          </Button>
        </details>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.numberFields.modelDescription")}
            model={values}
            payload={submitted}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
