import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { QueryBuilder, isOptionGroupArray, isRuleGroupType } from "react-querybuilder";
import type { Field, FieldSelectorProps } from "react-querybuilder";

import { countFilterRules, getFilterValidation } from "#/routes/_app/-utils/filter-tree.util.ts";
import type { FilterQuery } from "#/routes/_app/-utils/filter-tree.util.ts";
import type { FilterFields } from "@tenon/contracts";

import { QueryBuilderAction } from "../../../query-builder-action/query-builder-action.tsx";
import { QueryBuilderSelector } from "../../../query-builder-selector/query-builder-selector.tsx";
import { QueryBuilderValueEditor } from "../../../query-builder-value-editor/query-builder-value-editor.tsx";

type ConditionBuilderProps = {
  query: FilterQuery;
  definition: FilterFields;
  fields: Field[];
  visibleFields: readonly string[];
  onChange: (query: FilterQuery) => void;
};

const VisibleFieldsContext = createContext<ReadonlySet<string>>(new Set());

// Retained hidden rules keep their current metadata without making that field a new-rule choice.
function ConditionFieldSelector(props: FieldSelectorProps) {
  const visible = useContext(VisibleFieldsContext);
  const options = isOptionGroupArray(props.options)
    ? props.options.flatMap((group) => group.options)
    : props.options;
  return (
    <QueryBuilderSelector
      {...props}
      options={options.filter((option) => visible.has(option.name) || option.name === props.value)}
    />
  );
}

// Rule identities and the runtime RQB model are loaded only when advanced expression editing is used.
export default function ConditionBuilder({
  query,
  definition,
  fields,
  visibleFields,
  onChange,
}: ConditionBuilderProps) {
  const { t } = useTranslation(["common"]);
  const ruleCount = countFilterRules(query);
  return (
    <VisibleFieldsContext value={new Set(visibleFields)}>
      <QueryBuilder
        fields={fields}
        query={query}
        getDefaultField={visibleFields[0]}
        onQueryChange={onChange}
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
          actionElement: QueryBuilderAction,
          fieldSelector: ConditionFieldSelector,
          operatorSelector: QueryBuilderSelector,
          combinatorSelector: QueryBuilderSelector,
          valueSelector: QueryBuilderSelector,
          valueEditor: QueryBuilderValueEditor,
        }}
        translations={{
          fields: { title: t("lists.field") },
          operators: { title: t("lists.operator") },
          value: { title: t("lists.value") },
          combinators: { title: t("lists.combinator") },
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
    </VisibleFieldsContext>
  );
}
