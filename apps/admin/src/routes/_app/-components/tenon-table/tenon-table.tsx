import { Collapsible } from "@base-ui/react/collapsible";
import { RiListCheck } from "@remixicon/react";
import type { FlatNamespace } from "i18next";
import { isValidElement, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { SearchHighlightContext } from "#/routes/_app/-hooks/use-search-highlight.ts";
import { TableActionsContext } from "#/routes/_app/-hooks/use-table-actions-context.ts";
import { countFilterRules, toQueryBuilder } from "#/routes/_app/-utils/filter-tree.util.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { createQueryBuilderFields } from "#/routes/_app/-utils/query-builder-fields.util.ts";
import { DEFAULT_PAGE_SIZE, FILTER_FIELD_TYPES } from "@tenon/contracts";

import { AdvancedFilter } from "./advanced-filter.tsx";
import { ColumnSettings } from "./column-settings.tsx";
import { FILTER_OPERATOR_KEYS } from "./constants/tenon-table.constants.ts";
import { DataTable } from "./data-table.tsx";
import { useTableSettings } from "./hooks/use-table-settings.ts";
import { ListEmpty } from "./list-empty.tsx";
import { ListToolbar } from "./list-toolbar.tsx";
import { PaginationBar } from "./pagination-bar.tsx";
import { QuickFilter } from "./quick-filter.tsx";
import type {
  FilterLabel,
  FilterValue,
  TenonTableDefinition,
  TenonTableProps,
} from "./types/tenon-table.types.ts";
import { getColumnLabels } from "./utils/column-labels.util.ts";

export { TENON_TABLE_FEATURES } from "./constants/tenon-table.constants.ts";
export type {
  TenonTableSettings,
  TenonTableSettingsProp,
  EnumOptions,
  TableFilterLabels,
  TenonValueType,
  TenonTableProps,
} from "./types/tenon-table.types.ts";

// Advanced editing precedes the list card; declared controls share its query and correction state.
export function TenonTable<Definition extends TenonTableDefinition>({
  table,
  query,
  columns,
  label,
  toolbar,
  empty,
  filterLabels,
  actions,
  settings,
}: TenonTableProps<Definition>) {
  const { t } = useTranslation<FlatNamespace[]>(["common"]);
  const columnSettings = useTableSettings(columns, settings);
  const [isPinCapped, setIsPinCapped] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [advancedDraftKey, setAdvancedDraftKey] = useState(0);
  // Every explicit opening starts from committed filters, even if an exit was interrupted.
  function toggleAdvanced() {
    if (!isExpanded) {
      setAdvancedDraftKey((key) => key + 1);
    }
    setIsExpanded((open) => !open);
  }
  const panelId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const { definition, search } = table;
  const highlightContext = useMemo(
    () => ({ keyword: search.q ?? "", searchKeys: definition.search }),
    [search.q, definition.search],
  );
  const schema = createListSearchSchema(definition);
  // Generated controls cross from runtime declaration keys to the controller's inferred search type.
  function commit(patch: Record<string, unknown>) {
    const parsed = schema.parse(patch);
    for (const key of Object.keys(patch)) {
      if (!Object.hasOwn(parsed, key)) {
        Reflect.set(parsed, key, undefined);
      }
    }
    return table.setSearch(parsed, { replace: Object.hasOwn(patch, "q") });
  }
  const columnLabels = getColumnLabels(columns);
  const labels: Record<string, FilterLabel<FilterValue> | undefined> = filterLabels ?? {};
  // Namespaced enum keys resolve against the route's already-loaded module namespace.
  function labelValue(name: string, value: FilterValue) {
    const metadata = columnLabels.get(name)?.enumOptions?.[String(value)];
    if (metadata) {
      return t(metadata.label);
    }
    const descriptor = labels[name];
    const option =
      typeof descriptor === "object"
        ? descriptor.options?.find((option) => Object.is(option.value, value))
        : undefined;
    return (
      option?.label ??
      (typeof value === "boolean"
        ? t(value ? "common:lists.true" : "common:lists.false")
        : String(value))
    );
  }
  // Column headings remain the first label source even for grouped or hidden definitions.
  function labelField(name: string) {
    const descriptor = labels[name];
    return (
      columnLabels.get(name)?.label ??
      (typeof descriptor === "string" ? descriptor : descriptor?.label) ??
      name
    );
  }
  const columnFilters = new Map<string, ReactNode>();
  const quickFilters: ReactNode[] = [];
  if (toolbar !== false && toolbar?.quickFilters !== false) {
    for (const [name, filterSchema] of Object.entries(definition.quickFilters)) {
      const column = columnLabels.get(name);
      const control = (
        <QuickFilter
          key={name}
          isColumnFilter={column?.isLeaf}
          schema={filterSchema}
          label={labelField(name)}
          descriptor={labels[name]}
          enumOptions={column?.enumOptions}
          value={Reflect.get(search, name)}
          onChange={(value) => void commit({ [name]: value })}
          labelValue={(value) => labelValue(name, value)}
        />
      );
      if (column?.isLeaf) {
        columnFilters.set(name, control);
      } else {
        quickFilters.push(control);
      }
    }
  }
  const fieldLabels = Object.fromEntries(
    Object.entries(definition.filters).map(([name, field]) => {
      let values: readonly FilterValue[] = [];
      if (field.type === FILTER_FIELD_TYPES.ENUM) {
        values = field.values;
      } else if (field.type === FILTER_FIELD_TYPES.BOOLEAN) {
        values = [true, false];
      }
      return [
        name,
        {
          label: labelField(name),
          values: Object.fromEntries(
            values.map((value) => [String(value), labelValue(name, value)]),
          ),
        },
      ];
    }),
  );
  const fields = createQueryBuilderFields(definition.filters, fieldLabels, (operator) =>
    t(FILTER_OPERATOR_KEYS[operator]),
  );
  const hasFilters = Boolean(
    search.q ||
    search.filter ||
    Object.keys(definition.quickFilters).some((name) => Reflect.get(search, name) !== undefined),
  );
  const conditionCount = search.filter
    ? countFilterRules(toQueryBuilder(search.filter, definition.filters))
    : 0;
  const showAdvanced = toolbar !== false && toolbar?.advancedFilter !== false && fields.length > 0;
  // The newly revealed form precedes its trigger in DOM order; focus it only when opened.
  useEffect(() => {
    if (showAdvanced && isExpanded) {
      panelRef.current?.focus();
    }
  }, [isExpanded, showAdvanced]);
  useEffect(() => {
    if (
      query.data &&
      query.isSuccess &&
      !query.isPlaceholderData &&
      !query.isFetching &&
      query.isFetchedAfterMount
    ) {
      void table.correctPagination(query.data.pagination, table.input);
    }
  }, [
    query.data,
    query.isSuccess,
    query.isPlaceholderData,
    query.isFetching,
    query.isFetchedAfterMount,
    table,
  ]);
  // Descriptors retain the standard filtered-empty recovery; custom content owns its presentation.
  function renderEmpty() {
    if (
      empty &&
      typeof empty === "object" &&
      !isValidElement(empty) &&
      "title" in empty &&
      "icon" in empty
    ) {
      return (
        <ListEmpty
          hasFilters={hasFilters}
          emptyTitle={empty.title}
          icon={empty.icon}
          onClear={() => void table.clearFilters()}
        />
      );
    }
    return empty === undefined ? (
      <ListEmpty
        hasFilters={hasFilters}
        emptyTitle={t("common:lists.noData")}
        icon={RiListCheck}
        onClear={() => void table.clearFilters()}
      />
    ) : (
      empty
    );
  }
  const readError = query.isError ? (
    <div
      role="alert"
      className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm"
    >
      <p>
        {query.data ? t("common:errors.backgroundRefresh") : getErrorMessage(query.error, t)}
        <ErrorReference error={query.error} />
      </p>
      <Button
        type="button"
        variant="link"
        className="h-10 px-0 pointer-coarse:h-11"
        onClick={() => void query.refetch()}
      >
        {t("common:navigation.retry")}
      </Button>
    </div>
  ) : null;
  const pending = (
    <output className="block px-4 py-16 text-center text-sm text-muted-foreground">
      {t("common:lists.loading")}
    </output>
  );
  let emptyContent: ReactNode = null;
  if (query.data) {
    emptyContent = renderEmpty();
  } else if (query.isPending) {
    emptyContent = pending;
  }
  return (
    <TableActionsContext.Provider value={actions}>
      <SearchHighlightContext.Provider value={highlightContext}>
        <Collapsible.Root open={showAdvanced && isExpanded} className="flex flex-col">
          {showAdvanced && (
            <Collapsible.Panel
              inert={!isExpanded}
              aria-hidden={!isExpanded}
              className="-mx-1 h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none"
            >
              <div className="px-1 pt-1 pb-4">
                <AdvancedFilter
                  key={`${advancedDraftKey}:${JSON.stringify(search.filter)}`}
                  ref={panelRef}
                  id={panelId}
                  filter={search.filter}
                  definition={definition.filters}
                  fields={fields}
                  onApply={(filter) => void commit({ filter })}
                  onClear={() => void commit({ filter: undefined })}
                />
              </div>
            </Collapsible.Panel>
          )}
          <section aria-label={label} className="overflow-hidden rounded-xl border bg-card">
            {toolbar !== false && (
              <ListToolbar
                keyword={search.q ?? ""}
                onKeywordChange={(q) => void commit({ q })}
                placeholder={
                  typeof toolbar?.search === "object" ? toolbar.search.placeholder : undefined
                }
                showSearch={toolbar?.search !== false && definition.search.length > 0}
                searchState={table}
                isExpanded={isExpanded}
                conditionCount={conditionCount}
                onToggle={toggleAdvanced}
                showAdvanced={showAdvanced}
                filterPanelId={panelId}
                extra={toolbar?.extra}
                quickFilters={quickFilters}
                tools={
                  toolbar?.tools?.columns !== false && (
                    <ColumnSettings
                      columns={columns}
                      settings={columnSettings}
                      isCapped={isPinCapped}
                    />
                  )
                }
              />
            )}
            {readError && <div className="mx-4 mb-4">{readError}</div>}
            <DataTable
              items={query.data?.items ?? []}
              columns={columns}
              sortFields={definition.sort}
              sort={search.sort}
              defaultSort={definition.defaultSort}
              onSortChange={(sort) => void commit({ sort })}
              page={query.data?.pagination.page ?? search.page ?? 1}
              pageSize={
                query.data?.pagination.pageSize ??
                search.pageSize ??
                definition.defaultPageSize ??
                DEFAULT_PAGE_SIZE
              }
              total={query.data?.pagination.total}
              isFetching={query.isFetching}
              empty={emptyContent}
              focusRef={actions?.registerTable}
              label={label}
              settings={columnSettings}
              onPinCapChange={setIsPinCapped}
              columnFilters={columnFilters}
            />
            {query.data && (
              <PaginationBar
                pagination={query.data.pagination}
                onPageChange={(page) => void commit({ page })}
                onPageSizeChange={(pageSize) => void commit({ pageSize })}
                disabled={query.isPlaceholderData}
              />
            )}
          </section>
        </Collapsible.Root>
      </SearchHighlightContext.Provider>
    </TableActionsContext.Provider>
  );
}
