import { RiArrowUpLine, RiCloseLine } from "@remixicon/react";
import { useForm } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonFormDependencyTiming } from "#/components/tenon/tenon-form/types/tenon-form-dependency.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

import { formatDependencySnapshot } from "../../utils/format-dependency-snapshot.util.ts";
import { DependencyToolSelect } from "../dependency-tool-select/dependency-tool-select.tsx";
import { RawProjectionDemo } from "./components/raw-projection-demo/raw-projection-demo.tsx";

type ArrayModel = {
  items: { id: string; description: string; amount: number | null }[];
  address: { country: string };
};
const DEFAULTS: ArrayModel = {
  items: [
    { id: "line-1", description: "Design", amount: 150 },
    { id: "line-2", description: "Development", amount: 200 },
  ],
  address: { country: "AU" },
};
const TIMING_MODES = ["realtime", "debounce", "throttle"] as const;

// Only publication is timed: native fields and all programmatic writes remain immediate.
export function ArrayDependencyDemo({ config }: { config: TenonFormConfig }) {
  const { t, i18n } = useTranslation(["demo", "common"]);
  const form = useForm({ defaultValues: DEFAULTS });
  const { TenonFormDependency, TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
  const [timingMode, setTimingMode] = useState<(typeof TIMING_MODES)[number]>("realtime");
  const [intervalMs, setIntervalMs] = useState(600);
  const [intervalDraft, setIntervalDraft] = useState("600");
  const [mixedNames, setMixedNames] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [scenarioTimers] = useState(() => new Set<ReturnType<typeof setTimeout>>());
  const rowsRef = useRef<HTMLDivElement>(null);
  const nextRowId = useRef(3);
  useEffect(() => () => scenarioTimers.forEach(clearTimeout), [scenarioTimers]);
  let timing: TenonFormDependencyTiming = {};
  if (timingMode === "debounce") {
    timing = { debounceMs: intervalMs };
  }
  if (timingMode === "throttle") {
    timing = { throttleMs: intervalMs };
  }
  const names = mixedNames
    ? (["items[*].amount", "items[0].amount", "address.country"] as const)
    : (["items[*].amount"] as const);
  const isIntervalInvalid =
    intervalDraft.trim() === "" ||
    !Number.isFinite(Number(intervalDraft)) ||
    Number(intervalDraft) < 0;
  // Native row operations keep model ownership; focus follows the same row or its nearest survivor.
  const focusRow = (id: string | undefined) =>
    requestAnimationFrame(() => {
      if (id) {
        rowsRef.current
          ?.querySelector<HTMLInputElement>(`[data-row-id="${id}"] input[name$=".amount"]`)
          ?.focus();
      } else {
        rowsRef.current?.querySelector<HTMLButtonElement>("[data-add-row]")?.focus();
      }
    });
  const cancelScenario = () => {
    scenarioTimers.forEach(clearTimeout);
    scenarioTimers.clear();
  };
  const scheduleWrite = (value: number | null, delay: number) => {
    const timer = setTimeout(() => {
      scenarioTimers.delete(timer);
      form.setFieldValue("items[0].amount", value);
    }, delay);
    scenarioTimers.add(timer);
  };
  return (
    <TenonFormDependency names={names} {...timing}>
      {(published) => {
        const amounts = published["items[*].amount"];
        const isValidTotal = amounts.every(
          (value): value is number => typeof value === "number" && Number.isSafeInteger(value),
        );
        const total = isValidTotal
          ? new Intl.NumberFormat(i18n.language).format(
              amounts.reduce((sum, amount) => sum + amount, 0),
            )
          : "—";
        return (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <section
              className="min-w-0 rounded-xl border bg-card p-5 sm:p-6"
              aria-labelledby="dependency-amounts-title"
            >
              <h2 id="dependency-amounts-title" className="text-lg font-semibold">
                {t("formDemo.dependencyFields.amountsTitle")}
              </h2>
              <p className="mt-1 mb-5 text-sm text-muted-foreground">
                {t("formDemo.dependencyFields.amountsIntro")}
              </p>
              <div className="mb-5 flex flex-wrap items-start gap-4">
                <DependencyToolSelect
                  label={t("formDemo.dependencyFields.timing")}
                  value={timingMode}
                  onChange={(value) => {
                    cancelScenario();
                    setTimingMode(TIMING_MODES.find((mode) => mode === value) ?? "realtime");
                  }}
                  items={TIMING_MODES.map((mode) => ({
                    value: mode,
                    label: t(`formDemo.dependencyFields.timingModes.${mode}`),
                  }))}
                />
                {timingMode !== "realtime" && (
                  <label className="flex flex-wrap items-center gap-2 text-sm">
                    {t("formDemo.dependencyFields.interval")}
                    <Input
                      className="w-24"
                      type="number"
                      min={0}
                      step={100}
                      value={intervalDraft}
                      aria-invalid={isIntervalInvalid}
                      aria-describedby="dependency-interval-hint"
                      onChange={(event) => {
                        const draft = event.target.value;
                        setIntervalDraft(draft);
                        const value = Number(draft);
                        if (draft.trim() && Number.isFinite(value) && value >= 0) {
                          cancelScenario();
                          setIntervalMs(value);
                        }
                      }}
                    />
                    ms
                  </label>
                )}
              </div>
              {isIntervalInvalid && timingMode !== "realtime" && (
                <p
                  id="dependency-interval-hint"
                  role="alert"
                  className="mb-3 text-sm text-destructive"
                >
                  {t("formDemo.dependencyFields.validInterval")}
                </p>
              )}
              <p className="mb-4 text-sm text-muted-foreground">
                {t("formDemo.dependencyFields.integerHint")}
              </p>
              <TenonFormConfigProvider layout="vertical">
                <TenonForm form={form} {...config}>
                  <div ref={rowsRef}>
                    <form.Field name="items" mode="array">
                      {(field) => (
                        <div className="space-y-4">
                          {field.state.value.map((item, index) => (
                            <div
                              key={item.id}
                              data-row-id={item.id}
                              className="grid items-start gap-3 border-b pb-4 sm:grid-cols-[minmax(0,1fr)_8rem_auto]"
                            >
                              <TenonFormInput
                                name={`items[${index}].description`}
                                label={t("formDemo.dependencyFields.rowDescription", {
                                  index: index + 1,
                                })}
                              />
                              <TenonFormNumberInput
                                name={`items[${index}].amount`}
                                label={t("formDemo.dependencyFields.rowAmount", {
                                  index: index + 1,
                                })}
                                required
                                helperText={t("formDemo.dependencyFields.integerHint")}
                                validators={{
                                  onChange: ({ value }) =>
                                    Number.isSafeInteger(value)
                                      ? undefined
                                      : t("formDemo.dependencyFields.integerHint"),
                                  onBlur: ({ value }) =>
                                    Number.isSafeInteger(value)
                                      ? undefined
                                      : t("formDemo.dependencyFields.integerHint"),
                                }}
                              />
                              <div
                                className="flex flex-wrap gap-1 sm:pt-7"
                                role="group"
                                aria-label={t("formDemo.dependencyFields.rowActions", {
                                  index: index + 1,
                                })}
                              >
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={index === 0 || config.disabled || config.readOnly}
                                  aria-label={t("formDemo.dependencyFields.moveUp", {
                                    index: index + 1,
                                  })}
                                  onClick={() => {
                                    cancelScenario();
                                    form.swapFieldValues("items", index, index - 1);
                                    focusRow(item.id);
                                    setAnnouncement(
                                      t("formDemo.dependencyFields.rowMoved", { index }),
                                    );
                                  }}
                                >
                                  <RiArrowUpLine aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={config.disabled || config.readOnly}
                                  aria-label={t("formDemo.dependencyFields.removeRow", {
                                    index: index + 1,
                                  })}
                                  onClick={() => {
                                    cancelScenario();
                                    const survivor =
                                      field.state.value[index + 1] ?? field.state.value[index - 1];
                                    void form
                                      .removeFieldValue("items", index)
                                      .then(() => focusRow(survivor?.id));
                                    setAnnouncement(
                                      t("formDemo.dependencyFields.rowRemoved", {
                                        count: form.state.values.items.length,
                                      }),
                                    );
                                  }}
                                >
                                  <RiCloseLine aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </form.Field>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        data-add-row=""
                        variant="outline"
                        disabled={config.disabled || config.readOnly}
                        onClick={() => {
                          cancelScenario();
                          const id = `line-${nextRowId.current++}`;
                          form.pushFieldValue("items", { id, description: "", amount: 0 });
                          focusRow(id);
                          setAnnouncement(t("formDemo.dependencyFields.rowAdded"));
                        }}
                      >
                        {t("formDemo.dependencyFields.addRow")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          cancelScenario();
                          form.reset();
                        }}
                      >
                        {t("formDemo.dependencyFields.resetRows")}
                      </Button>
                    </div>
                  </div>
                </TenonForm>
              </TenonFormConfigProvider>
              <span role="status" className="sr-only">
                {announcement}
              </span>
              <div className="mt-5 rounded-lg border bg-muted/40 p-4">
                <p className="text-sm text-muted-foreground">
                  {t("formDemo.dependencyFields.publishedTotal")}
                </p>
                <output
                  data-demo-total=""
                  className="mt-1 block text-3xl font-semibold tabular-nums"
                >
                  {total}
                </output>
                <form.Subscribe selector={(state) => state.values.items}>
                  {(items) => (
                    <p
                      className="mt-2 text-sm text-muted-foreground"
                      data-demo-publication-status=""
                    >
                      {t(
                        items.length === amounts.length &&
                          items.every((item, index) => Object.is(item.amount, amounts[index]))
                          ? "formDemo.dependencyFields.synchronized"
                          : "formDemo.dependencyFields.waiting",
                      )}
                    </p>
                  )}
                </form.Subscribe>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                {t("formDemo.dependencyFields.totalHint")}
              </p>
              <details open className="mt-5 border-t pt-4">
                <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
                  {t("formDemo.dependencyFields.timingScenarios")}
                </summary>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={config.disabled || config.readOnly}
                    onClick={() => {
                      cancelScenario();
                      if (form.state.values.items.length === 0) {
                        return;
                      }
                      form.setFieldValue("items[0].amount", 100);
                      scheduleWrite(200, 80);
                      scheduleWrite(300, 160);
                    }}
                  >
                    {t("formDemo.dependencyFields.burst")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={config.disabled || config.readOnly}
                    onClick={() => {
                      cancelScenario();
                      const previous = amounts[0];
                      if (previous === undefined) {
                        return;
                      }
                      form.setFieldValue("items[0].amount", 999);
                      scheduleWrite(previous, 80);
                    }}
                  >
                    {t("formDemo.dependencyFields.reverse")}
                  </Button>
                </div>
                <div className="mt-3">
                  <DependencyToolSelect
                    label={t("formDemo.dependencyFields.paths")}
                    value={mixedNames ? "mixed" : "amounts"}
                    onChange={(value) => {
                      cancelScenario();
                      setMixedNames(value === "mixed");
                    }}
                    items={[
                      { value: "amounts", label: "items[*].amount" },
                      { value: "mixed", label: t("formDemo.dependencyFields.mixedPaths") },
                    ]}
                  />
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  {t("formDemo.dependencyFields.timingHint")}
                </p>
              </details>
              <RawProjectionDemo />
            </section>
            <form.Subscribe selector={(state) => state.values}>
              {(values) => (
                <FormStateInspector
                  description={t("formDemo.dependencyFields.modelHint")}
                  model={values}
                  payload={null}
                  selection={{
                    description: t("formDemo.dependencyFields.amountsSelection"),
                    formattedValue: formatDependencySnapshot(published),
                  }}
                />
              )}
            </form.Subscribe>
          </div>
        );
      }}
    </TenonFormDependency>
  );
}
