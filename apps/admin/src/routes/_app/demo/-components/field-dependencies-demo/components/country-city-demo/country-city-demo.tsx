import { useForm } from "@tanstack/react-form";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonFormSelectSourceParameters } from "#/components/tenon/tenon-form/types/tenon-form-fields.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

import { formatDependencySnapshot } from "../../utils/format-dependency-snapshot.util.ts";
import { DependencyToolSelect } from "../dependency-tool-select/dependency-tool-select.tsx";

type AddressModel = { address: { country: string | null; city: string | null } };
const DEFAULTS: AddressModel = { address: { country: null, city: null } };
const HYDRATED: AddressModel = { address: { country: "AU", city: "SYD" } };
const CITIES = [
  { value: "SYD", label: "Sydney", country: "AU" },
  { value: "MEL", label: "Melbourne", country: "AU" },
  { value: "SIN", label: "Singapore", country: "SG" },
  { value: "AKL", label: "Auckland", country: "NZ" },
];

// The fixture uses real Query keys/cancellation/cache, with one deliberately failing read on demand.
function createCityReader() {
  let shouldFail = false;
  return {
    failNext: () => {
      shouldFail = true;
    },
    read: async (country: string | null, search: string, signal: AbortSignal) => {
      const fails = shouldFail;
      shouldFail = false;
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer);
          reject(signal.reason);
        };
        const timer = setTimeout(() => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        }, 650);
        signal.addEventListener("abort", onAbort, { once: true });
        if (signal.aborted) {
          onAbort();
        }
      });
      if (fails) {
        throw new Error("Demo city read failed");
      }
      return CITIES.filter(
        (city) =>
          city.country === country && city.label.toLowerCase().includes(search.toLowerCase()),
      );
    },
  };
}

// Country-specific keys keep an older country's request from supplying this country's rows.
function getCityQueryOptions(
  country: string | null,
  search: string,
  revision: number,
  reader: ReturnType<typeof createCityReader>,
) {
  return queryOptions({
    queryKey: ["demo-dependent-cities", country, search, revision],
    queryFn: ({ signal }) => reader.read(country, search, signal),
    staleTime: Infinity,
    retry: false,
  });
}

// Complete reset/hydration is deliberate; only ordinary Country changes invoke the clearing listener.
function useAddressForm(onSubmit: (value: AddressModel) => void) {
  return useForm({ defaultValues: DEFAULTS, onSubmit: ({ value }) => onSubmit(value) });
}

// A real child owns its hooks and source assembly; the dependency callback remains a pure render.
function DependentCity({
  form,
  country,
  sourceMode,
  paused,
  revision,
  reader,
}: {
  form: ReturnType<typeof useAddressForm>;
  country: string | null;
  sourceMode: "async" | "static";
  paused: boolean;
  revision: number;
  reader: ReturnType<typeof createCityReader>;
}) {
  const { t } = useTranslation(["demo", "common"]);
  const { TenonFormSelect } = useTenonFormFields(form);
  const presentation = {
    name: "address.city",
    label: t("formDemo.dependencyFields.city"),
    placeholder: t("formDemo.dependencyFields.chooseCity"),
    required: true,
    disabled: country === null ? true : undefined,
    helperText: t(
      country === null
        ? "formDemo.dependencyFields.prerequisite"
        : "formDemo.dependencyFields.cityHelper",
    ),
    allowClear: true,
    selectedOptions: CITIES,
    validators: {
      onSubmit: ({ value }: { value: string | null }) =>
        value ? undefined : t("common:validation.required"),
    },
  } as const;
  if (sourceMode === "static") {
    return (
      <TenonFormSelect
        {...presentation}
        options={CITIES.filter((city) => city.country === country)}
      />
    );
  }
  return (
    <TenonFormSelect
      {...presentation}
      source={{
        getQueryOptions: ({ search }: TenonFormSelectSourceParameters<never>) => ({
          ...getCityQueryOptions(country, search, revision, reader),
          enabled: country !== null && !paused,
        }),
        transform: (options) => ({ options, nextPageParam: null }),
      }}
    />
  );
}

// Demonstrate explicit native linkage alongside honest idle/loading/error/cache presentation.
export function CountryCityDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo", "common"]);
  const queryClient = useQueryClient();
  const [reader] = useState(createCityReader);
  const [sourceMode, setSourceMode] = useState<"async" | "static">("async");
  const [paused, setPaused] = useState(false);
  const [revision, setRevision] = useState(0);
  const [submitted, setSubmitted] = useState<AddressModel | null>(null);
  const [isSuccessful, setIsSuccessful] = useState(false);
  const form = useAddressForm((value) => {
    setSubmitted(value);
    setIsSuccessful(true);
  });
  const { TenonFormSelect, TenonFormDependency } = useTenonFormFields(form);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section
        className="min-w-0 rounded-xl border bg-card p-5 sm:p-6"
        aria-labelledby="dependency-location-title"
      >
        <h2 id="dependency-location-title" className="text-lg font-semibold">
          {t("formDemo.dependencyFields.locationTitle")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.dependencyFields.locationIntro")}
        </p>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm form={form} {...config} onSubmitCapture={() => setIsSuccessful(false)}>
            <FieldGroup>
              <TenonFormSelect
                name="address.country"
                label={t("formDemo.dependencyFields.country")}
                placeholder={t("formDemo.dependencyFields.chooseCountry")}
                required
                allowClear={false}
                options={[
                  { value: "AU", label: t("formDemo.dependencyFields.australia") },
                  { value: "SG", label: t("formDemo.dependencyFields.singapore") },
                  { value: "NZ", label: t("formDemo.dependencyFields.newZealand") },
                ]}
                helperText={t("formDemo.dependencyFields.countryHelper")}
                validators={{
                  onSubmit: ({ value }) => (value ? undefined : t("common:validation.required")),
                }}
                listeners={{
                  onChange: ({ fieldApi }) => fieldApi.form.setFieldValue("address.city", null),
                }}
              />
              <TenonFormDependency names={["address.country"]}>
                {({ "address.country": country }) => (
                  <DependentCity
                    form={form}
                    country={country}
                    sourceMode={sourceMode}
                    paused={paused}
                    revision={revision}
                    reader={reader}
                  />
                )}
              </TenonFormDependency>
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
                <span role="status" className="text-sm text-success">
                  {t("formDemo.submitted")}
                </span>
              )}
            </div>
          </TenonForm>
        </TenonFormConfigProvider>
        <details open className="mt-6 border-t pt-4">
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.dependencyFields.locationScenarios")}
          </summary>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <DependencyToolSelect
              label={t("formDemo.dependencyFields.optionSource")}
              value={sourceMode}
              onChange={(value) => setSourceMode(value === "static" ? "static" : "async")}
              items={[
                { value: "async", label: t("formDemo.dependencyFields.async") },
                { value: "static", label: t("formDemo.dependencyFields.static") },
              ]}
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={paused} onCheckedChange={(value) => setPaused(value === true)} />
              {t("formDemo.dependencyFields.pause")}
            </label>
          </div>
          <form.Subscribe selector={(state) => state.values.address.country}>
            {(country) => (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    form.reset(HYDRATED, { keepDefaultValues: true });
                    setSubmitted(null);
                    setIsSuccessful(false);
                  }}
                >
                  {t("formDemo.dependencyFields.hydrate")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!country || sourceMode === "static"}
                  onClick={() => {
                    // Query retains expected fixture errors for the source's Retry row to explain.
                    void queryClient
                      .fetchQuery(getCityQueryOptions(country, "", revision, reader))
                      .catch(() => undefined);
                  }}
                >
                  {t("formDemo.dependencyFields.loadCities")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!country || sourceMode === "static"}
                  onClick={() => {
                    reader.failNext();
                    setRevision(revision + 1);
                    void queryClient
                      .fetchQuery(getCityQueryOptions(country, "", revision + 1, reader))
                      .catch(() => undefined);
                  }}
                >
                  {t("formDemo.dependencyFields.failCities")}
                </Button>
              </div>
            )}
          </form.Subscribe>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("formDemo.dependencyFields.locationHint")}
          </p>
        </details>
      </section>
      <TenonFormDependency names={["address.country"]}>
        {(selection) => (
          <form.Subscribe selector={(state) => state.values}>
            {(values) => (
              <FormStateInspector
                description={t("formDemo.dependencyFields.modelHint")}
                model={values}
                payload={submitted}
                selection={{
                  description: t("formDemo.dependencyFields.locationSelection"),
                  formattedValue: formatDependencySnapshot({
                    ...selection,
                    source: sourceMode,
                    enabled: values.address.country !== null && !paused,
                  }),
                }}
              />
            )}
          </form.Subscribe>
        )}
      </TenonFormDependency>
    </div>
  );
}
