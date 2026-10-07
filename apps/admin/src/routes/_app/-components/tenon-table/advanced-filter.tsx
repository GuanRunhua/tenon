import { useState } from "react";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import { QueryBuilder, isRuleGroupType } from "react-querybuilder";
import type { Field } from "react-querybuilder";

import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import {
  countFilterRules,
  toQueryBuilder,
  toFilterTree,
  getFilterValidation,
} from "#/routes/_app/-utils/filter-tree.util.ts";
import { MAX_FILTER_RULES } from "@tenon/contracts";
import type { FilterFields, FilterTree } from "@tenon/contracts";

import { ShadcnActionElement } from "./shadcn-action-element.tsx";
import { ShadcnValueEditor } from "./shadcn-value-editor.tsx";
import { ShadcnValueSelector } from "./shadcn-value-selector.tsx";
type AdvancedFilterProps<Fields extends FilterFields> = {
  ref?: Ref<HTMLElement>;
  id: string;
  filter: FilterTree<Fields> | undefined;
  definition: Fields;
  fields: Field[];
  onApply: (filter: FilterTree<Fields>) => void;
  onClear: () => void;
};
// Editing stays local until the complete tree passes the same schema used by URL validation.
export function AdvancedFilter<Fields extends FilterFields>({
  ref,
  id,
  filter,
  definition,
  fields,
  onApply,
  onClear,
}: AdvancedFilterProps<Fields>) {
  const { t } = useTranslation(["common"]);
  const [query, setQuery] = useState(() => toQueryBuilder(filter, definition));
  const result = toFilterTree(query, definition);
  const ruleCount = countFilterRules(query);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      id={id}
      aria-label={t("lists.advanced")}
      className={cn(
        // Keep the ordinary card surface and focus ring.
        "rounded-xl border bg-card p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        // Forced colours remove shadows; a solid system-coloured outline keeps opening focus visible.
        "forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid",
      )}
    >
      <QueryBuilder
        fields={fields}
        query={query}
        onQueryChange={setQuery}
        listsAsArrays
        resetOnFieldChange
        resetOnOperatorChange
        maxLevels={1}
        showNotToggle={false}
        showCloneButtons={false}
        enableDragAndDrop={false}
        context={{ ruleCount }}
        validator={(draft) =>
          isRuleGroupType(draft) ? getFilterValidation(draft, definition) : false
        }
        combinators={[
          { name: "and", label: t("lists.and") },
          { name: "or", label: t("lists.or") },
        ]}
        controlElements={{
          actionElement: ShadcnActionElement,
          fieldSelector: ShadcnValueSelector,
          operatorSelector: ShadcnValueSelector,
          combinatorSelector: ShadcnValueSelector,
          valueSelector: ShadcnValueSelector,
          valueEditor: ShadcnValueEditor,
        }}
        translations={{
          fields: { title: t("lists.field") },
          operators: { title: t("lists.operator") },
          value: { title: t("lists.value") },
          combinators: { title: t("lists.and") },
          addRule: { label: t("lists.addRule"), title: t("lists.addRule") },
          addGroup: { label: t("lists.addGroup"), title: t("lists.addGroup") },
          removeRule: { label: t("lists.removeRule"), title: t("lists.removeRule") },
          removeGroup: { label: t("lists.removeGroup"), title: t("lists.removeGroup") },
        }}
        controlClassnames={{
          queryBuilder: "flex flex-col gap-3",
          ruleGroup: "flex flex-col gap-3 rounded-lg border p-3",
          header: "flex flex-wrap items-center gap-2",
          body: "flex flex-col gap-3",
          rule: "flex flex-wrap items-start gap-2",
        }}
      />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          <p>{t("lists.limit", { count: MAX_FILTER_RULES })}</p>
          {!result.success && (
            <output className="mt-1 text-destructive">{t("lists.incomplete")}</output>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-10 pointer-coarse:h-11"
            onClick={() => {
              setQuery(toQueryBuilder(undefined, definition));
              onClear();
            }}
          >
            {t("lists.clear")}
          </Button>
          <Button
            type="button"
            className="h-10 pointer-coarse:h-11"
            disabled={!result.success}
            onClick={() => {
              if (result.success) {
                onApply(result.data);
              }
            }}
          >
            {t("lists.apply")}
          </Button>
        </div>
      </div>
    </section>
  );
}
