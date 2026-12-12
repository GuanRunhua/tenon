import { Tabs } from "@base-ui/react/tabs";
import { useSelector } from "@tanstack/react-form";
import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { CSSProperties, Ref } from "react";
import { useTranslation } from "react-i18next";
import type { Field } from "react-querybuilder";

import { TENON_FORM_CONTROL_HEIGHTS } from "#/components/tenon/tenon-form/constants/tenon-form-config.constants.ts";
import { useTenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormDraftRevision } from "#/components/tenon/tenon-form/hooks/use-tenon-form-draft.ts";
import { useTenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type { TenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { MAX_FILTER_RULES } from "@tenon/contracts";
import type { FilterFields, FilterTree, SearchConfig } from "@tenon/contracts";

import type { NormalFilterValues } from "../../types/list-search.types.ts";
import { toQueryBuilder, toFilterTree } from "../../utils/filter-tree.util.ts";
import type { FilterQuery } from "../../utils/filter-tree.util.ts";
import { createNormalFilterSchema, toNormalFilterTree } from "../../utils/normal-filter.util.ts";
import { NormalFilterFields } from "./components/normal-filter-fields/normal-filter-fields.tsx";
import { useNormalFilterForm } from "./hooks/use-normal-filter-form.ts";
import { createNormalFilterModel, projectNormalFilters } from "./utils/normal-filter-model.util.ts";

const ConditionBuilder = lazy(() => import("./components/condition-builder/condition-builder.tsx"));
export type FilterMode = "normal" | "builder";
type AdvancedFilterProps<Config extends SearchConfig> = {
  ref?: Ref<HTMLElement>;
  id: string;
  config: Config;
  filter: FilterTree<Config["filters"]> | undefined;
  values: NormalFilterValues<Config>;
  definition: FilterFields;
  fields: Field[];
  labelField: (name: string) => string;
  labelValue: (name: string, value: string | boolean) => string;
  valueGroups?: (
    name: string,
  ) => readonly { label: string; values: readonly (string | boolean)[] }[] | undefined;
  onApply: (filter: FilterTree<Config["filters"]>) => void;
  onApplyNormal: (values: NormalFilterValues<Config>) => void;
  onClear: (mode: FilterMode) => void;
  onDirtyChange: (dirty: boolean) => void;
  // Without the builder (a phone's sheet), Normal is the only mode, even over an applied query.
  builder?: boolean;
  // When TableView hosts the focusable Filters landmark outside Suspense, omit a nested landmark.
  embedded?: boolean;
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
  onApplyNormal,
  onClear,
  onDirtyChange,
  builder: hasBuilder = true,
  embedded = false,
}: AdvancedFilterProps<Config>) {
  const { t } = useTranslation(["common"]);
  const presentation = useTenonFormConfig();
  const [mode, setMode] = useState<FilterMode>(filter && hasBuilder ? "builder" : "normal");
  const [builder, setBuilder] = useState<FilterQuery | undefined>(() =>
    filter ? toQueryBuilder(filter, config.filters) : undefined,
  );
  const [hasDraft, setHasDraft] = useState(false);
  const [hasTransitionError, setHasTransitionError] = useState(false);
  const lifecycle = useRef<TenonFormScope>(null);
  const [initialValues] = useState(() => values);
  const form = useNormalFilterForm(config, initialValues, (model) => {
    const normalValues = projectNormalFilters(config.filters, model);
    if (toNormalFilterTree(normalValues, config).success) {
      onApplyNormal(createNormalFilterSchema(config).parse(normalValues));
    }
  });
  const model = useSelector(form.store, (state) => state.values);
  const normalValues = projectNormalFilters(config.filters, model);
  const normalDirty = useSelector(form.store, (state) => !state.isDefaultValue);
  const normalResult = toNormalFilterTree(normalValues, config);
  const builderResult = builder
    ? toFilterTree<Config["filters"]>(builder, config.filters)
    : undefined;
  const initialResult = toNormalFilterTree(initialValues, config);
  const initialTree = filter ?? (initialResult.success ? initialResult.data : undefined);
  const builderDirty = builderResult?.success
    ? JSON.stringify(builderResult.data) !== JSON.stringify(initialTree)
    : Boolean(builder?.rules.length || initialTree);
  const dirty = hasDraft || (mode === "normal" ? normalDirty : builderDirty);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const valid =
    mode === "normal" ? !hasDraft && normalResult.success : builderResult?.success === true;
  // Reset native controls as well as field values, including partial parts with an empty exposed value.
  function resetDraft(clear: boolean) {
    lifecycle.current?.reset();
    form.reset(createNormalFilterModel(config.filters, clear ? {} : initialValues), {
      keepDefaultValues: true,
    });
    let nextBuilder: FilterQuery | undefined;
    if (clear) {
      nextBuilder = toQueryBuilder(undefined, config.filters);
    } else if (filter) {
      nextBuilder = toQueryBuilder(filter, config.filters);
    }
    setBuilder(nextBuilder);
    setHasTransitionError(false);
    if (!clear) {
      setMode(filter && hasBuilder ? "builder" : "normal");
    }
  }
  const footerStyle: CSSProperties & { "--form-control-height": string } = {
    "--form-control-height": TENON_FORM_CONTROL_HEIGHTS[presentation.size],
  };
  const footerActionClassName =
    mode === "normal" ? "h-(--form-control-height) pointer-coarse:min-h-tn-touch" : "h-10";
  const content = (
    <>
      <Tabs.Root
        value={mode}
        onValueChange={(next: unknown, details) => {
          if (next === "builder" && mode === "normal") {
            const result = toNormalFilterTree(
              projectNormalFilters(config.filters, form.store.get().values),
              config,
            );
            if (lifecycle.current?.checkDrafts().size || !result.success) {
              details.cancel();
              setHasTransitionError(true);
              return;
            }
            setBuilder(toQueryBuilder(result.data, config.filters));
          } else if (next === "normal" && filter) {
            lifecycle.current?.reset();
            form.reset(createNormalFilterModel(config.filters, {}), { keepDefaultValues: true });
          }
          if (next === "normal" || next === "builder") {
            setHasTransitionError(false);
            setMode(next);
          }
        }}
      >
        {hasBuilder && (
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
        )}
        <Tabs.Panel value="normal" keepMounted className="@container/normal-filter">
          <TenonForm id={`${id}-normal-form`} form={form}>
            <FilterDraftLifecycle store={form.store} ref={lifecycle} onDraftChange={setHasDraft} />
            <NormalFilterFields
              form={form}
              fields={definition}
              labelField={labelField}
              labelValue={labelValue}
              valueGroups={valueGroups}
              stacked={!hasBuilder}
            />
          </TenonForm>
        </Tabs.Panel>
        {hasBuilder && (
          <Tabs.Panel value="builder">
            <form
              id={`${id}-builder-form`}
              onSubmit={(event) => {
                event.preventDefault();
                if (builder) {
                  const result = toFilterTree<Config["filters"]>(builder, config.filters);
                  if (result.success) {
                    onApply(result.data);
                  }
                }
              }}
            >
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
            </form>
          </Tabs.Panel>
        )}
      </Tabs.Root>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          {mode === "builder" && <p>{t("lists.limit", { count: MAX_FILTER_RULES })}</p>}
          {(!valid || hasTransitionError) && (
            <output className="mt-1 text-tn-error-fg">
              {t(mode === "builder" ? "lists.incomplete" : "lists.incompleteFilters")}
            </output>
          )}
        </div>
        <div
          className="ml-auto flex flex-wrap gap-2"
          style={mode === "normal" ? footerStyle : undefined}
        >
          {dirty && (
            <Button
              type="button"
              data-form-action=""
              variant="ghost"
              className={footerActionClassName}
              onClick={() => resetDraft(false)}
            >
              {t("lists.discardFilters")}
            </Button>
          )}
          <Button
            type="button"
            data-form-action=""
            variant="outline"
            className={footerActionClassName}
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
            form={`${id}-${mode}-form`}
            className={footerActionClassName}
            disabled={!valid}
          >
            {t(mode === "normal" ? "lists.search" : "lists.apply")}
          </Button>
        </div>
      </div>
    </>
  );
  if (embedded) {
    return content;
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
      {content}
    </section>
  );
}

type FilterDraftLifecycleProps = {
  store: object;
  ref: Ref<TenonFormScope>;
  onDraftChange: (hasDraft: boolean) => void;
};

// The workflow observes native control drafts; it never copies their normal values or errors.
function FilterDraftLifecycle({ store, ref, onDraftChange }: FilterDraftLifecycleProps) {
  const scope = useTenonFormScope(store);
  const revision = useTenonFormDraftRevision(store);
  useImperativeHandle(ref, () => scope, [scope]);
  useEffect(() => {
    onDraftChange(scope.hasAnyDraft());
  }, [scope, revision, onDraftChange]);
  return null;
}
