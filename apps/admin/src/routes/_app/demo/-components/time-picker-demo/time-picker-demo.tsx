import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type TimeDemoModel = { appointment: string | null; clock: string | null; optional?: string | null };
const DEFAULTS: TimeDemoModel = { appointment: "10:00", clock: "12:30:45" };

// Synthetic clock data exposes the original form's values and payload without making a business write.
export function TimePickerDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const [submitted, setSubmitted] = useState<TimeDemoModel | null>(null);
  const [successful, setSuccessful] = useState(false);
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    onSubmit: ({ value }) => {
      setSubmitted(value);
      setSuccessful(true);
    },
  });
  return (
    <div className="grid grid-cols-1 gap-3">
      <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="demo-time-title">
        <h2 id="demo-time-title" className="text-lg font-semibold">
          {t("formDemo.timeFields.title")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.timeFields.description")}
        </p>
        <TenonForm form={form} {...config} onSubmitCapture={() => setSuccessful(false)}>
          <FieldGroup>
            <form.TimePicker
              name="appointment"
              label={t("formDemo.timeFields.appointment")}
              min="09:30"
              max="17:00"
              allowClear
              description={t("formDemo.timeFields.bounds")}
            />
            <form.TimePicker
              name="clock"
              label={t("formDemo.timeFields.seconds")}
              precision="second"
              allowClear
            />
            <form.TimePicker
              name="optional"
              label={t("formDemo.timeFields.optional")}
              openOnFocus={false}
              allowClear
              description={t("formDemo.timeFields.optionalDescription")}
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
        <details className="mt-5 border-t pt-3">
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.recovery")}
          </summary>
          <div className="mt-3">
            <Button
              type="button"
              variant="outline"
              disabled={config.disabled}
              onClick={() => {
                form.setFieldValue("appointment", "10:00:12");
                setSuccessful(false);
              }}
            >
              {t("formDemo.timeFields.loadFiner")}
            </Button>
          </div>
        </details>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.timeFields.model")}
            model={values}
            payload={submitted}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
