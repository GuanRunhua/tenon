import { Collapsible } from "@base-ui/react/collapsible";
import { RiListCheck, RiWifiOffLine } from "@remixicon/react";
import type { FlatNamespace } from "i18next";
import {
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { SearchHighlightContext } from "#/components/tenon/tenon-search-highlight/hooks/use-search-highlight.ts";
import { Button } from "#/components/ui/button.tsx";
import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { DEFAULT_PAGE_SIZE, VALUE_TYPES } from "@tenon/contracts";
import type { FilterFields, ListPagination } from "@tenon/contracts";

import { FILTER_OPERATOR_KEYS } from "../../constants/tenon-table.constants.ts";
import { ReferenceFieldsContext, useReferenceFields } from "../../hooks/use-reference-fields.ts";
import { TableActionsContext } from "../../hooks/use-table-actions-context.ts";
import { useTableFullscreen } from "../../hooks/use-table-fullscreen.ts";
import { useTableSettings } from "../../hooks/use-table-settings.ts";
import type {
  FilterLabel,
  FilterValue,
  TenonTableDefinition,
  TenonTableProps,
} from "../../types/tenon-table.types.ts";
import { getColumnLabels } from "../../utils/column-labels.util.ts";
import { countFilterRules } from "../../utils/filter-tree.util.ts";
import {
  changeOrdinaryFilterValue,
  readOrdinaryFilterValue,
  toOrdinaryFilterTree,
} from "../../utils/ordinary-filter.util.ts";
import { createQueryBuilderFields } from "../../utils/query-builder-fields.util.ts";
import { captureTableIntent, invalidateTableKeyword } from "../../utils/table-intent.util.ts";
import { AdvancedFilter } from "../advanced-filter/advanced-filter.tsx";
import { DataTable } from "../data-table/data-table.tsx";
import { ListEmpty } from "../list-empty/list-empty.tsx";
import { ListToolbar } from "../list-toolbar/list-toolbar.tsx";
import { PaginationBar } from "../pagination-bar/pagination-bar.tsx";
import { QuickFilter } from "../quick-filter/quick-filter.tsx";
import { TableSettings } from "../table-settings/table-settings.tsx";
import { TableTools } from "../table-tools/table-tools.tsx";

type TableViewProps<
  Definition extends TenonTableDefinition,
  Pagination extends ListPagination,
> = TenonTableProps<Definition, Pagination> & {
  // Presentation-only retained rows never replace Query data or its response metadata.
  renderedItems?: readonly z.output<NoInfer<Definition>["item"]>[];
  // Keep the returned session component type/key stable while its editor is retained.
  renderDataRegion?: (region: ReactNode) => ReactNode;
  temporarilyVisibleColumnIds?: readonly string[];
  columnPreferenceChangesDisabled?: boolean;
};

// The kit shares one renderer/settings owner; only the data region can join a row Form.
export function TableView<
  Definition extends TenonTableDefinition,
  Pagination extends ListPagination = "offset",
>({
  table,
  columns,
  label,
  toolbar,
  empty,
  filterLabels,
  referenceSources,
  actions,
  settings,
  height = "viewport",
  loadingDelayMs,
  enableColumnResizing = true,
  renderedItems,
  renderDataRegion,
  temporarilyVisibleColumnIds,
  columnPreferenceChangesDisabled = false,
}: TableViewProps<Definition, Pagination>) {
  const { t } = useTranslation<FlatNamespace[]>(["common"]);
  const pageGuard = useContext(PageGuardContext);
  const columnSettings = useTableSettings(columns, settings);
  const boundaryRef = useRef<HTMLDivElement>(null);
  const fullscreenRef = useRef<HTMLButtonElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const fullscreenEnabled = toolbar !== false && toolbar?.tools?.fullscreen === true;
  const fullscreen = fullscreenEnabled && isFullscreen;
  const exitFullscreen = useCallback(() => setIsFullscreen(false), []);
  const captureFullscreenScroll = useTableFullscreen(
    fullscreen,
    boundaryRef,
    fullscreenRef,
    exitFullscreen,
  );
  if (!fullscreenEnabled && isFullscreen) {
    setIsFullscreen(false);
  }
  const bounded = fullscreen || (height === "viewport" && columnSettings.desktop);
  // From 768px the viewport mode fills the rest of a filling page container's body.
  const fillsPage = bounded && !fullscreen;
  const [isPinCapped, setIsPinCapped] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [advancedDraftKey, setAdvancedDraftKey] = useState(0);
  const [isDraftDirty, setIsDraftDirty] = useState(false);
  // Every explicit opening starts from committed filters, even if an exit was interrupted.
  function toggleAdvanced() {
    if (!isExpanded) {
      setAdvancedDraftKey((key) => key + 1);
    }
    setIsDraftDirty(false);
    setIsExpanded((open) => !open);
  }
  const panelId = useId();
  const panelRef = useRef<HTMLElement>(null);
  // The controller and its query are new objects on every page render. React Compiler caches a
  // closure that calls a method through its owner on the whole owner, so take members out first.
  const {
    definition,
    search,
    query,
    pagination,
    syncToUrl,
    searchSchema: schema,
    filterValues,
    setSearch,
    setFilter,
    setFilterValues,
    clearFilters,
  } = table;
  const { refetch } = query;
  const highlightContext = useMemo(
    () => ({ keyword: search.q ?? "", searchKeys: definition.search }),
    [search.q, definition.search],
  );
  // Generated controls cross from runtime declaration keys to the controller's inferred search type.
  function commit(patch: Record<string, unknown>) {
    const parsed = schema.parse(patch);
    for (const key of Object.keys(patch)) {
      if (!Object.hasOwn(parsed, key)) {
        Reflect.set(parsed, key, undefined);
      }
    }
    return setSearch(parsed, { replace: Object.hasOwn(patch, "q") });
  }
  // React Compiler counts a returned Map as mutable while its methods are called and caches nothing
  // built from it across the hooks below; a memoized value counts as frozen.
  const columnLabels = useMemo(() => getColumnLabels(columns), [columns]);
  let page: number | undefined;
  if (query.data && "page" in query.data.pagination) {
    page = query.data.pagination.page;
  } else if (pagination === "offset") {
    page = search.page ?? 1;
  }
  const sortFields = useMemo(
    () => new Map(definition.sort.map((name) => [columnLabels.get(name)?.id ?? name, name])),
    [definition.sort, columnLabels],
  );
  function columnSort(sort: string | undefined) {
    if (sort === undefined) {
      return undefined;
    }
    const field = sort.replace(/^-/, "");
    return `${sort.startsWith("-") ? "-" : ""}${columnLabels.get(field)?.id ?? field}`;
  }
  function commitSort(sort: string | undefined) {
    if (sort === undefined) {
      return commit({ sort });
    }
    const name = sortFields.get(sort.replace(/^-/, ""));
    if (name !== undefined) {
      return commit({ sort: `${sort.startsWith("-") ? "-" : ""}${name}` });
    }
  }
  const labels: Record<string, FilterLabel<FilterValue> | undefined> = filterLabels ?? {};
  function valueGroups(name: string) {
    const label = labels[name];
    return typeof label === "object" ? label.groups : undefined;
  }
  const referenceFields = useReferenceFields(definition.filters, referenceSources ?? {});
  // A reference field needs its page source to be offered; other fields always qualify.
  function isOffered(name: string) {
    const reference = referenceFields.get(name);
    return reference === undefined || reference.source !== undefined;
  }
  // Namespaced enum keys resolve against the route's already-loaded module namespace;
  // reference IDs use remembered, page-known or short-ID labels.
  function labelValue(name: string, value: FilterValue) {
    const reference = referenceFields.get(name);
    if (reference && typeof value === "string") {
      return reference.resolveOption(value).label;
    }
    const options = columnLabels.get(name)?.enumOptions;
    const metadata =
      options && Object.hasOwn(options, String(value)) ? options[String(value)] : undefined;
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
  const fieldLabels = Object.fromEntries(
    Object.entries(definition.filters).map(([name, field]) => {
      let values: readonly FilterValue[] = [];
      if (field.type === VALUE_TYPES.ENUM) {
        values = field.values;
      } else if (field.type === VALUE_TYPES.BOOLEAN) {
        values = [true, false];
      }
      return [
        name,
        {
          label: labelField(name),
          groups: valueGroups(name),
          values: Object.fromEntries(
            values.map((value) => [String(value), labelValue(name, value)]),
          ),
        },
      ];
    }),
  );
  const advancedDefinition: FilterFields = Object.fromEntries(
    Object.entries(definition.filters).filter(([name]) => {
      const visibility = columnLabels.get(name)?.search;
      return isOffered(name) && visibility !== false && visibility?.advancedFilter !== false;
    }),
  );
  const fields = createQueryBuilderFields(definition.filters, fieldLabels, (operator) =>
    t(FILTER_OPERATOR_KEYS[operator]),
  );
  const hasFilters = Boolean(search.q || search.filter || Object.keys(filterValues).length);
  const conditionCount = search.filter
    ? countFilterRules(search.filter)
    : Object.keys(filterValues).length;
  const showAdvanced =
    toolbar !== false &&
    toolbar?.advancedFilter !== false &&
    Object.keys(advancedDefinition).length > 0;
  const columnFilters = new Map<string, ReactNode>();
  if (toolbar !== false && toolbar?.quickFilters !== false) {
    for (const [name, field] of Object.entries(definition.filters)) {
      const column = columnLabels.get(name);
      if (
        !column?.isLeaf ||
        column.search === false ||
        column.search?.quickFilter === false ||
        !isOffered(name)
      ) {
        continue;
      }
      const descriptor = labels[name];
      columnFilters.set(
        column.id,
        <QuickFilter
          key={name}
          config={definition}
          name={name}
          field={field}
          label={labelField(name)}
          allLabel={typeof descriptor === "object" ? descriptor.allLabel : undefined}
          value={readOrdinaryFilterValue(filterValues, name)}
          onChange={(value) => {
            const next = changeOrdinaryFilterValue(filterValues, name, value, definition);
            if (!toOrdinaryFilterTree(next, definition).success) {
              return false;
            }
            return captureTableIntent(setSearch, () => setFilterValues(next)).then((accepted) =>
              accepted ? true : "cancelled",
            );
          }}
          labelValue={(value) => labelValue(name, value)}
          groups={valueGroups(name)}
          appliedBuilder={search.filter !== undefined}
          disabled={isDraftDirty || (search.filter !== undefined && !showAdvanced)}
          onOpenAdvanced={() => {
            if (!isExpanded || search.filter !== undefined) {
              setAdvancedDraftKey((key) => key + 1);
            }
            setIsExpanded(true);
          }}
        />,
      );
    }
  }
  // The newly revealed form precedes its trigger in DOM order; focus it only when opened.
  useEffect(() => {
    if (showAdvanced && isExpanded) {
      panelRef.current?.focus();
    }
  }, [isExpanded, showAdvanced, advancedDraftKey]);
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
          onClear={() => void clearFilters()}
        />
      );
    }
    return empty === undefined ? (
      <ListEmpty
        hasFilters={hasFilters}
        emptyTitle={t("common:lists.noData")}
        icon={RiListCheck}
        onClear={() => void clearFilters()}
      />
    ) : (
      empty
    );
  }
  const items = renderedItems ?? query.data?.items ?? [];
  const pausedMessage = usePausedReadMessage(
    query.isPaused,
    query.isPlaceholderData && items.length > 0,
  );
  const readError =
    query.isError && !query.isPaused ? (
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
          onClick={() => {
            if (!pageGuard?.isSealed()) {
              void refetch();
            }
          }}
        >
          {t("common:navigation.retry")}
        </Button>
      </div>
    ) : null;
  let emptyContent: ReactNode = null;
  if (query.data && !query.isPaused && !query.isFetching && !query.isPlaceholderData) {
    emptyContent = renderEmpty();
  }
  // Retained editors stay under the same parent across pending/error/empty Query transitions.
  const dataRegion = (
    <DataTable
      items={items}
      columns={columns}
      sortFields={[...sortFields.keys()]}
      sort={columnSort(search.sort)}
      defaultSort={columnSort(definition.defaultSort) ?? definition.defaultSort}
      onSortChange={(sort) => void commitSort(sort)}
      page={page}
      pageSize={
        query.data?.pagination.pageSize ??
        search.pageSize ??
        definition.defaultPageSize ??
        DEFAULT_PAGE_SIZE
      }
      total={
        query.data && "total" in query.data.pagination ? query.data.pagination.total : undefined
      }
      isFetching={query.isFetching}
      isPending={query.isPending}
      isPaused={query.isPaused}
      loadingDelayMs={loadingDelayMs}
      empty={emptyContent}
      focusRef={actions?.registerTable}
      label={label}
      settings={columnSettings}
      onPinCapChange={setIsPinCapped}
      columnFilters={columnFilters}
      bounded={bounded}
      temporarilyVisibleColumnIds={temporarilyVisibleColumnIds}
      columnPreferenceChangesDisabled={columnPreferenceChangesDisabled}
      enableColumnResizing={enableColumnResizing && columnSettings.value.enableColumnResizing}
    />
  );
  return (
    <TableActionsContext.Provider value={actions}>
      <SearchHighlightContext.Provider value={highlightContext}>
        <ReferenceFieldsContext value={referenceFields}>
          <Collapsible.Root
            ref={boundaryRef}
            open={showAdvanced && isExpanded}
            className={cn(
              // Isolation keeps the sticky header, pins and progress bar under a sticky page
              // header or footer; in full screen this same root is the fixed z-40 layer.
              "isolate flex min-w-0 flex-col",
              fillsPage && "grow",
              fullscreen &&
                "fixed inset-(--float-gap) z-40 min-h-0 overflow-hidden rounded-(--float-radius) border border-transparent bg-panel shadow-float forced-colors:border-[CanvasText]",
            )}
          >
            {showAdvanced && (
              <Collapsible.Panel
                inert={!isExpanded}
                aria-hidden={!isExpanded}
                className={cn(
                  "tenon-disclosure-motion -mx-1 overflow-hidden",
                  fullscreen && "max-h-[45%] shrink-0 overflow-y-auto",
                )}
              >
                <div className="px-1 pt-1 pb-4">
                  <AdvancedFilter
                    key={`${advancedDraftKey}:${JSON.stringify({ filter: search.filter, values: filterValues })}`}
                    ref={panelRef}
                    id={panelId}
                    config={definition}
                    filter={search.filter}
                    values={filterValues}
                    definition={advancedDefinition}
                    fields={fields}
                    labelField={labelField}
                    labelValue={labelValue}
                    valueGroups={valueGroups}
                    onDirtyChange={setIsDraftDirty}
                    onApply={(filter) => void setFilter(filter)}
                    onApplyOrdinary={(values) => void setFilterValues(values)}
                    onClear={(mode) => {
                      if (mode === "builder") {
                        void setFilter(undefined);
                      } else if (search.filter === undefined) {
                        void setFilterValues({});
                      }
                    }}
                  />
                </div>
              </Collapsible.Panel>
            )}
            {/* Filling the page, this area below the filter section keeps at least 320px and the
                card shrinks within it from its natural height, so a short table stays short and a
                cramped page scrolls. Otherwise it leaves the card to the composite's own layout. */}
            <div className={fillsPage ? "flex min-h-80 grow basis-0 flex-col" : "contents"}>
              <section
                data-slot="table-card"
                aria-label={label}
                className={cn(
                  "overflow-hidden rounded-xl border bg-card",
                  bounded && "flex min-h-0 flex-col",
                  fullscreen && "flex-1 rounded-none border-0 bg-panel",
                )}
              >
                {toolbar !== false && (
                  <ListToolbar
                    keyword={search.q ?? ""}
                    onKeywordChange={(q) => {
                      void captureTableIntent(setSearch, () => commit({ q }), true);
                    }}
                    onKeywordDraftChange={() => invalidateTableKeyword(setSearch)}
                    placeholder={
                      typeof toolbar?.search === "object" ? toolbar.search.placeholder : undefined
                    }
                    showSearch={toolbar?.search !== false && definition.search.length > 0}
                    searchState={{ syncToUrl, search }}
                    isExpanded={isExpanded}
                    conditionCount={conditionCount}
                    onToggle={toggleAdvanced}
                    showAdvanced={showAdvanced}
                    filterPanelId={panelId}
                    extra={toolbar?.extra}
                    tools={
                      <TableTools
                        tools={toolbar?.tools}
                        isFetching={query.isFetching}
                        onRefresh={() => {
                          if (!pageGuard?.isSealed()) {
                            void refetch();
                          }
                        }}
                        fullscreen={fullscreen}
                        onFullscreenChange={() => {
                          captureFullscreenScroll();
                          setIsFullscreen((value) => !value);
                        }}
                        fullscreenRef={fullscreenRef}
                        settings={
                          <TableSettings
                            columns={columns}
                            settings={columnSettings}
                            isCapped={isPinCapped}
                            enableColumnResizing={enableColumnResizing}
                            disabled={columnPreferenceChangesDisabled}
                          />
                        }
                      />
                    }
                  />
                )}
                {pausedMessage && (
                  <div className="mx-4 mb-4 shrink-0">
                    <TenonAlert status="warning" icon={RiWifiOffLine} title={pausedMessage} />
                  </div>
                )}
                {readError && <div className="mx-4 mb-4 shrink-0">{readError}</div>}
                {renderDataRegion ? renderDataRegion(dataRegion) : dataRegion}
                {query.data && (
                  <PaginationBar
                    mode={pagination}
                    pagination={query.data.pagination}
                    hasPosition={Boolean(search.after || search.before)}
                    onFirstPage={() =>
                      void commit({ after: undefined, before: undefined, page: undefined })
                    }
                    onCursorChange={(anchor) => void commit(anchor)}
                    onPageChange={(page) => void commit({ page })}
                    onPageSizeChange={(pageSize) => void commit({ pageSize })}
                    disabled={query.isPlaceholderData}
                  />
                )}
              </section>
            </div>
          </Collapsible.Root>
        </ReferenceFieldsContext>
      </SearchHighlightContext.Provider>
    </TableActionsContext.Provider>
  );
}
