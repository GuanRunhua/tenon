import { revalidateLogic } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { TenonSlider } from "#/components/tenon/tenon-slider/tenon-slider.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type SliderDemoModel = {
  capacity: number;
  budget: [number, number];
  ratio: number;
  archived: number;
  reserved: number;
  internal: number;
};
// Only the explicitly read-only historical value falls outside today's domain.
const DEFAULTS: SliderDemoModel = {
  capacity: 40,
  budget: [40, 70],
  ratio: 0.3,
  archived: 120,
  reserved: 25,
  internal: 60,
};

// One native form records local payloads; the separate controlled example belongs to its caller.
export function SliderDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const [standalone, setStandalone] = useState(40);
  const [submitted, setSubmitted] = useState<SliderDemoModel | null>(null);
  const [successful, setSuccessful] = useState(false);
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    validationLogic: revalidateLogic(),
    onSubmit: ({ value }) => {
      setSubmitted(value);
      setSuccessful(true);
    },
  });
  const { TenonFormSlider } = useTenonFormFields(form);
  const percent = (value: number) => t("formDemo.sliderFields.percent", { value });
  const marks = [0, 50, 100].map((value) => ({ value, label: percent(value) }));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="demo-slider-title">
        <h2 id="demo-slider-title" className="text-lg font-semibold">
          {t("formDemo.sliderFields.title")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.sliderFields.description")}
        </p>
        <TenonForm form={form} {...config} onSubmitCapture={() => setSuccessful(false)}>
          <FieldGroup>
            <TenonFormSlider
              name="capacity"
              label={t("formDemo.sliderFields.capacity")}
              marks={marks}
              formatValue={percent}
              description={t("formDemo.sliderFields.capacityDescription")}
              validators={{
                onDynamic: ({ value }) =>
                  value > 90 ? t("formDemo.sliderFields.capacityLimit") : undefined,
              }}
            />
            <TenonFormSlider
              name="budget"
              label={t("formDemo.sliderFields.budget")}
              range
              marks={[{ value: 0 }, { value: 50 }, { value: 100 }]}
              thumbLabels={[
                t("formDemo.sliderFields.minimumBudget"),
                t("formDemo.sliderFields.maximumBudget"),
              ]}
              helperText={t("formDemo.sliderFields.equalExplanation")}
            />
            <TenonFormSlider
              name="ratio"
              label={t("formDemo.sliderFields.ratio")}
              min={0}
              max={1}
              step={0.1}
              description={t("formDemo.sliderFields.ratioDescription")}
            />
            <TenonFormSlider
              name="archived"
              label={t("formDemo.sliderFields.archived")}
              readOnly
              formatValue={percent}
              description={t("formDemo.sliderFields.archivedDescription")}
            />
            <TenonFormSlider
              name="reserved"
              label={t("formDemo.sliderFields.reserved")}
              disabled
              formatValue={percent}
              description={t("formDemo.sliderFields.reservedDescription")}
            />
            <TenonFormSlider name="internal" label={t("formDemo.sliderFields.internal")} hidden />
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
              <span role="status" className="text-sm text-success">
                {t("formDemo.submitted")}
              </span>
            )}
          </div>
        </TenonForm>
        <details className="mt-6 border-t pt-4">
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.sliderFields.scenarios")}
          </summary>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("formDemo.sliderFields.scenariosDescription")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={config.disabled || config.readOnly}
              onClick={() => {
                form.setFieldValue("capacity", 120);
                setSuccessful(false);
              }}
            >
              {t("formDemo.sliderFields.loadInvalid")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={config.disabled || config.readOnly}
              onClick={() => form.setFieldValue("budget", [50, 50])}
            >
              {t("formDemo.sliderFields.equalEndpoints")}
            </Button>
          </div>
        </details>
        <div className="mt-6 border-t pt-5">
          <h3 id="demo-slider-standalone" className="text-sm font-semibold">
            {t("formDemo.sliderFields.standalone")}
          </h3>
          <p
            id="demo-slider-standalone-description"
            className="mt-1 mb-3 text-sm text-muted-foreground"
          >
            {t("formDemo.sliderFields.standaloneDescription")}
          </p>
          <TenonSlider
            value={standalone}
            onValueChange={setStandalone}
            aria-labelledby="demo-slider-standalone"
            aria-describedby="demo-slider-standalone-description"
            marks={marks}
            formatValue={percent}
          />
        </div>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.sliderFields.model")}
            model={values}
            payload={submitted}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
