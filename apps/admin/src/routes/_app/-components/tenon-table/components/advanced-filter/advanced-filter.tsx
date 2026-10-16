import { Tabs } from "@base-ui/react/tabs";
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import type { Field } from "react-querybuilder";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import type {
  OrdinaryFilterValue,
  OrdinaryFilterValues,
} from "#/routes/_app/-types/list-search.types.ts";
import { toQueryBuilder, toFilterTree } from "#/routes/_app/-utils/filter-tree.util.ts";
import type { FilterQuery } from "#/routes/_app/-utils/filter-tree.util.ts";
import {
  createOrdinaryFilterSchema,
  toOrdinaryFilterTree,
} from "#/routes/_app/-utils/ordinary-filter.util.ts";
import { MAX_FILTER_RULES } from "@tenon/contracts";
import type { FilterFields, FilterTree, SearchConfig } from "@tenon/contracts";

import { NormalFilterFields } from "./components/normal-filter-fields/normal-filter-fields.tsx";

const ConditionBuilder = lazy(() => import("./components/condition-builder/condition-builder.tsx"));
export type FilterMode = "normal" | "builder";
type AdvancedFilterProps<Config extends SearchConfig> = {
  ref?: Ref<HTMLElement>;
  id: string;
  config: Config;
  filter: FilterTree<Config["filters"]> | undefined;
  values: OrdinaryFilterValues<Config>;
  definition: FilterFields;
  fields: Field[];
  labelField: (name: string) => string;
  labelValue: (name: string, value: string | boolean) => string;
  valueGroups?: (
    name: string,
  ) => readonly { label: string; values: readonly (string | boolean)[] }[] | undefined;
  onApply: (filter: FilterTree<Config["filters"]>) => void;
  onApplyOrdinary: (values: OrdinaryFilterValues<Config>) => void;
  onClear: (mode: FilterMode) => void;
  onDirtyChange: (dirty: boolean) => void;
};

// Source-specific drafts stay local; only explicit Search/Apply replaces the committed query.
export function AdvancedFilter<Config extends SearchConfig>({
  ref,
  id,
  config,
  filter,
  values,
  definition,
  fields,
  labelField,
  labelValue,
  valueGroups,
  onApply,
  onApplyOrdinary,
  onClear,
  onDirtyChange,
}: AdvancedFilterProps<Config>) {
  const { t } = useTranslation(["common"]);
  const [mode, setMode] = useState<FilterMode>(filter ? "builder" : "normal");
  const [builder, setBuilder] = useState<FilterQuery | undefined>(() =>
    filter ? toQueryBuilder(filter, config.filters) : undefined,
  );
  const [badNative, setBadNative] = useState<ReadonlySet<string>>(new Set());
  const [hasTransitionError, setHasTransitionError] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [initialValues] = useState(() => values);
  const draftValues: Record<string, OrdinaryFilterValue | undefined> = initialValues;
  const form = useForm({
    defaultValues: { values: draftValues },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: ({ value }) =>
        toOrdinaryFilterTree(value.values, config).success ? undefined : "incomplete",
    },
    onSubmit: ({ value }) => {
      if (mode === "normal") {
        if (badNative.size === 0 && toOrdinaryFilterTree(value.values, config).success) {
          onApplyOrdinary(createOrdinaryFilterSchema(config).parse(value.values));
        }
      } else if (builder) {
        const result = toFilterTree<Config["filters"]>(builder, config.filters);
        if (result.success) {
          onApply(result.data);
        }
      }
    },
  });
  const ordinary = useSelector(form.store, (state) => state.values.values);
  const normalResult = toOrdinaryFilterTree(ordinary, config);
  const builderResult = builder
    ? toFilterTree<Config["filters"]>(builder, config.filters)
    : undefined;
  const initialResult = toOrdinaryFilterTree(initialValues, config);
  const initialTree = filter ?? (initialResult.success ? initialResult.data : undefined);
  const builderDirty = builderResult?.success
    ? JSON.stringify(builderResult.data) !== JSON.stringify(initialTree)
    : Boolean(builder?.rules.length || initialTree);
  const dirty =
    badNative.size > 0 ||
    (mode === "normal" ? JSON.stringify(ordinary) !== JSON.stringify(initialValues) : builderDirty);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const valid =
    mode === "normal"
      ? badNative.size === 0 && normalResult.success
      : builderResult?.success === true;
  // Reset native controls as well as field values, including partial parts with an empty exposed value.
  function resetDraft(clear: boolean) {
    formRef.current?.reset();
    form.setFieldValue("values", clear ? {} : initialValues);
    let nextBuilder: FilterQuery | undefined;
    if (clear) {
      nextBuilder = toQueryBuilder(undefined, config.filters);
    } else if (filter) {
      nextBuilder = toQueryBuilder(filter, config.filters);
    }
    setBuilder(nextBuilder);
    setBadNative(new Set());
    setHasTransitionError(false);
    setResetKey((key) => key + 1);
    if (!clear) {
      setMode(filter ? "builder" : "normal");
    }
  }
  return (
    <section
      ref={ref}
      tabIndex={-1}
      id={id}
      aria-label={t("lists.advanced")}
      className={cn(
        "rounded-xl border bg-card p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        "forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid",
      )}
    >
      <form
        id={`${id}-form`}
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <Tabs.Root
          value={mode}
          onValueChange={(next: unknown, details) => {
            if (next === "builder" && mode === "normal") {
              if (
                !normalResult.success ||
                badNative.size > 0 ||
                formRef.current?.reportValidity() === false
              ) {
                details.cancel();
                setHasTransitionError(true);
                return;
              }
              setBuilder(toQueryBuilder(normalResult.data, config.filters));
            } else if (next === "normal" && filter) {
              form.setFieldValue("values", {});
              setBadNative(new Set());
              setResetKey((key) => key + 1);
            }
            if (next === "normal" || next === "builder") {
              setHasTransitionError(false);
              setMode(next);
            }
          }}
        >
          <Tabs.List
            activateOnFocus
            aria-label={t("lists.filterMode")}
            className="mb-5 flex flex-wrap gap-1 border-b"
          >
            {[
              { value: "normal", label: t("lists.normalFilters") },
              { value: "builder", label: t("lists.conditionBuilder") },
            ].map((tab) => (
              <Tabs.Tab
                key={tab.value}
                type="button"
                data-form-action=""
                value={tab.value}
                className={cn(
                  "min-h-10 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground pointer-coarse:min-h-11 data-active:border-primary data-active:text-primary",
                  "outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2 forced-colors:focus-visible:outline-[Highlight] forced-colors:data-active:border-[Highlight]",
                )}
              >
                {tab.label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <Tabs.Panel value="normal" className="@container/normal-filter">
            <FormPresentation profile={{ layout: "inline" }} className="contents">
              <NormalFilterFields
                key={resetKey}
                config={config}
                fields={definition}
                values={ordinary}
                onChange={(next) => form.setFieldValue("values", next)}
                labelField={labelField}
                labelValue={labelValue}
                valueGroups={valueGroups}
                onValidityChange={(name, valid) =>
                  setBadNative((current) => {
                    const next = new Set(current);
                    if (valid) {
                      next.delete(name);
                    } else {
                      next.add(name);
                    }
                    return next;
                  })
                }
              />
            </FormPresentation>
          </Tabs.Panel>
          <Tabs.Panel value="builder">
            {builder && (
              <Suspense fallback={<output>{t("lists.loading")}</output>}>
                <ConditionBuilder
                  fields={fields}
                  query={builder}
                  definition={config.filters}
                  visibleFields={Object.keys(definition)}
                  onChange={setBuilder}
                />
              </Suspense>
            )}
          </Tabs.Panel>
        </Tabs.Root>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-muted-foreground">
            {mode === "builder" && <p>{t("lists.limit", { count: MAX_FILTER_RULES })}</p>}
            {(!valid || hasTransitionError) && (
              <output className="mt-1 text-destructive">
                {t(mode === "builder" ? "lists.incomplete" : "lists.incompleteFilters")}
              </output>
            )}
          </div>
          <FormPresentation profile={{ layout: "inline" }} className="flex flex-wrap gap-2">
            {dirty && (
              <Button
                type="button"
                data-form-action=""
                variant="ghost"
                className="h-10 pointer-coarse:h-11"
                onClick={() => resetDraft(false)}
              >
                {t("lists.discardFilters")}
              </Button>
            )}
            <Button
              type="button"
              data-form-action=""
              variant="outline"
              className="h-10 pointer-coarse:h-11"
              onClick={() => {
                resetDraft(true);
                onClear(mode);
              }}
            >
              {t("lists.clear")}
            </Button>
            <Button
              data-form-action=""
              type="submit"
              className="h-10 pointer-coarse:h-11"
              disabled={!valid}
            >
              {t(mode === "normal" ? "lists.search" : "lists.apply")}
            </Button>
          </FormPresentation>
        </div>
      </form>
    </section>
  );
}
