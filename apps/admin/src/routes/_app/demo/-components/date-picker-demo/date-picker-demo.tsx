import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonDateRange } from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type DateDemoModel = {
  date: Date | null;
  day: string | null;
  bounded: string | null;
  period: TenonDateRange<Date>;
  days: TenonDateRange<string>;
};
const DEFAULTS: DateDemoModel = {
  date: new Date("2026-02-01T13:45:12.345Z"),
  day: "2026-02-01",
  bounded: "2026-02-15",
  period: { from: new Date("2026-02-01T13:45:12.345Z"), to: new Date("2026-02-20T13:45:12.345Z") },
  days: { from: "2026-02-01", to: "2026-02-20" },
};

const DATE_TIME_DEFAULTS: DateDemoModel = {
  ...DEFAULTS,
  day: "2026-02-01T10:00",
  bounded: "2026-02-15T10:00",
  days: { from: "2026-02-01T10:00", to: "2026-02-20T11:00" },
};

// The real native form demonstrates Date/string models and safe failure/recovery without an API write.
export function DatePickerDemo({
  config,
  isRange = false,
  showTime = false,
}: {
  config: TenonFormConfig;
  isRange?: boolean;
  showTime?: boolean;
}) {
  const { t } = useTranslation(["demo", "common"]);
  const titleId = useId();
  const [format, setFormat] = useState("");
  const [timeZone, setTimeZone] = useState("");
  const [allowClear, setAllowClear] = useState(true);
  const [isBounded, setIsBounded] = useState(true);
  const [payload, setPayload] = useState<DateDemoModel | null>(null);
  const [isSuccessful, setIsSuccessful] = useState(false);
  const form = useTenonForm({
    defaultValues: showTime ? DATE_TIME_DEFAULTS : DEFAULTS,
    onSubmit: ({ value }) => {
      setPayload(value);
      setIsSuccessful(true);
    },
  });
  const minimum = showTime ? "2026-02-01T09:30" : "2026-02-01";
  const maximum = showTime ? "2026-02-28T17:00" : "2026-02-28";
  const limits = { minDate: isBounded ? minimum : null, maxDate: isBounded ? maximum : null };
  const fieldCopyPrefix = showTime ? "formDemo.dateTimeFields" : "formDemo.dateFields";
  return (
    <div className="grid grid-cols-1 gap-3">
      <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby={titleId}>
        <h2 id={titleId} className="mb-5 text-lg font-semibold">
          {t(isRange ? `${fieldCopyPrefix}.rangeForm` : `${fieldCopyPrefix}.form`)}
        </h2>
        <TenonFormConfigProvider date={{ format: "dd/MM/yyyy", timeZone: "Australia/Sydney" }}>
          <TenonForm
            form={form}
            {...config}
            date={{ format: format || undefined, timeZone: timeZone || undefined }}
            onSubmitCapture={() => setIsSuccessful(false)}
          >
            <FieldGroup>
              {isRange ? (
                <>
                  <form.DateRangePicker
                    showTime={showTime}
                    name="period"
                    label={t("formDemo.dateFields.nativeRange")}
                    allowClear={allowClear}
                    description={t(`${fieldCopyPrefix}.rangeDescription`)}
                  />
                  <form.DateRangePicker
                    showTime={showTime}
                    name="days"
                    valueType="string"
                    format="yyyy-MM-dd"
                    label={t("formDemo.dateFields.stringRange")}
                    allowClear={allowClear}
                    {...limits}
                    description={t(`${fieldCopyPrefix}.stringDescription`)}
                  />
                </>
              ) : (
                <>
                  <form.DatePicker
                    showTime={showTime}
                    name="date"
                    label={t("formDemo.dateFields.nativeDate")}
                    allowClear={allowClear}
                    description={t(`${fieldCopyPrefix}.nativeDescription`)}
                  />
                  <form.DatePicker
                    showTime={showTime}
                    name="day"
                    valueType="string"
                    format="yyyy-MM-dd"
                    label={t("formDemo.dateFields.stringDate")}
                    allowClear={allowClear}
                    description={t(`${fieldCopyPrefix}.stringDescription`)}
                  />
                  <form.DatePicker
                    showTime={showTime}
                    name="bounded"
                    valueType="string"
                    label={t("formDemo.dateFields.bounded")}
                    allowClear={allowClear}
                    {...limits}
                  />
                </>
              )}
            </FieldGroup>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button type="submit">{t("formDemo.submit")}</Button>
              <Button
                type="reset"
                variant="outline"
                onClick={() => {
                  setIsSuccessful(false);
                }}
              >
                {t("formDemo.reset")}
              </Button>
            </div>
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              {isSuccessful ? t("formDemo.submitted") : ""}
            </p>
          </TenonForm>
        </TenonFormConfigProvider>
        <details className="mt-5 border-t pt-3">
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.options")}
          </summary>
          <p className="mt-3 mb-4 text-sm text-muted-foreground">
            {t(
              showTime
                ? "formDemo.dateTimeFields.configuration"
                : "formDemo.dateFields.configuration",
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              {t("formDemo.dateFields.format")}
              <Input
                value={format}
                placeholder="dd/MM/yyyy"
                onChange={(event) => setFormat(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t("formDemo.dateFields.timeZone")}
              <Input
                value={timeZone}
                placeholder="Australia/Sydney"
                onChange={(event) => setTimeZone(event.target.value)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={allowClear}
                onCheckedChange={(checked) => setAllowClear(checked === true)}
              />
              {t("formDemo.dateFields.allowClear")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={isBounded}
                onCheckedChange={(checked) => setIsBounded(checked === true)}
              />
              {t("formDemo.dateFields.bounds")}
            </label>
          </div>
        </details>
        <details className="mt-3 border-t pt-3">
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.recovery")}
          </summary>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("formDemo.dateFields.recoveryDescription")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (isRange) {
                  form.setFieldValue("period", { from: new Date(NaN), to: DEFAULTS.period.to });
                  form.setFieldValue("days", { from: "malformed", to: "2026-02-20" });
                } else {
                  form.setFieldValue("date", new Date(NaN));
                  form.setFieldValue("day", "malformed");
                }
              }}
            >
              {t("formDemo.dateFields.malformed")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFormat("yyyy-MM-dd");
                setTimeZone("America/New_York");
              }}
            >
              {t("formDemo.dateFields.historical")}
            </Button>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("formDemo.dateFields.historicalDescription")}
          </p>
        </details>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(model) => (
          <FormStateInspector
            description={t("formDemo.dateFields.modelDescription")}
            model={model}
            payload={payload}
            selection={{
              description: t("formDemo.dateFields.types"),
              formattedValue: JSON.stringify(
                {
                  date: getModelKind(model.date),
                  day: getModelKind(model.day),
                  period: {
                    from: getModelKind(model.period.from),
                    to: getModelKind(model.period.to),
                  },
                  days: { from: getModelKind(model.days.from), to: getModelKind(model.days.to) },
                },
                null,
                2,
              ),
            }}
          />
        )}
      </form.Subscribe>
    </div>
  );
}

// Observe runtime kinds before JSON serialization, which converts Dates into strings.
function getModelKind(value: unknown) {
  if (value === null) {
    return "null";
  }
  if (value instanceof Date) {
    return Number.isFinite(+value) ? "Date" : "Invalid Date";
  }
  return typeof value;
}
