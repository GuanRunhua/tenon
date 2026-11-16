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

import { ReadErrorAlert } from "#/components/errors/read-error-alert/read-error-alert.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { SearchHighlightContext } from "#/components/tenon/tenon-search-highlight/hooks/use-search-highlight.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { DEFAULT_PAGE_SIZE } from "@tenon/contracts";
import type { ListPagination } from "@tenon/contracts";

import { useFilterFieldLabels } from "../../hooks/use-filter-field-labels.ts";
import { useQuickFilters } from "../../hooks/use-quick-filters.tsx";
import { ReferenceFieldsContext, useReferenceFields } from "../../hooks/use-reference-fields.ts";
import { TableActionsContext } from "../../hooks/use-table-actions-context.ts";
import { useTableFullscreen } from "../../hooks/use-table-fullscreen.ts";
import { useTableSettings } from "../../hooks/use-table-settings.ts";
import type { TenonTableDefinition, TenonTableProps } from "../../types/tenon-table.types.ts";
import { getColumnLabels } from "../../utils/column-labels.util.ts";
import { countFilterRules } from "../../utils/filter-tree.util.ts";
import { captureTableIntent, invalidateTableKeyword } from "../../utils/table-intent.util.ts";
import { AdvancedFilter } from "../advanced-filter/advanced-filter.tsx";
import { DataTable } from "../data-table/data-table.tsx";
import { ListEmpty } from "../list-empty/list-empty.tsx";
import { ListToolbar } from "../list-toolbar/list-toolbar.tsx";
import { PaginationBar } from "../pagination-bar/pagination-bar.tsx";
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

// Use the global scalar contract for local overrides too; undefined inherits and zero survives.
const LOADING_DELAY_MS_SCHEMA =
  tenonConfigSchema.shape.components.shape.table.shape.loadingDelayMs.optional();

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
  const isDesktop = useMediaQuery("(min-width: 768px)");
  // Invalid values throw rather than inherit; DataTable receives the checked value.
  const checkedLoadingDelayMs = useMemo(
    () => LOADING_DELAY_MS_SCHEMA.parse(loadingDelayMs),
    [loadingDelayMs],
  );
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
  const fillsHeight = fullscreen || (height === "viewport" && isDesktop);
  // From 768px the viewport mode fills the rest of a filling page container's body.
  const fillsPage = fillsHeight && !fullscreen;
  const [isPinCapped, setIsPinCapped] = useState(false);
  const [isAdvancedFilterOpen, setIsAdvancedFilterOpen] = useState(false);
  const [advancedDraftKey, setAdvancedDraftKey] = useState(0);
  const [isDraftDirty, setIsDraftDirty] = useState(false);
  // Every explicit opening starts from committed filters, even if an exit was interrupted.
  function toggleAdvancedFilter() {
    if (!isAdvancedFilterOpen) {
      setAdvancedDraftKey((key) => key + 1);
    }
    setIsDraftDirty(false);
    setIsAdvancedFilterOpen((open) => !open);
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
  const referenceFields = useReferenceFields(definition.filters, referenceSources ?? {});
  const fieldLabels = useFilterFieldLabels(
    definition.filters,
    columnLabels,
    filterLabels,
    referenceFields,
  );
  const { labelField, labelValue, valueGroups, advancedDefinition, fields } = fieldLabels;
  const hasFilters = Boolean(search.q || search.filter || Object.keys(filterValues).length);
  const conditionCount = search.filter
    ? countFilterRules(search.filter)
    : Object.keys(filterValues).length;
  const showAdvanced =
    toolbar !== false &&
    toolbar?.advancedFilter !== false &&
    Object.keys(advancedDefinition).length > 0;
  function openAdvanced() {
    if (!isAdvancedFilterOpen || search.filter !== undefined) {
      setAdvancedDraftKey((key) => key + 1);
    }
    setIsAdvancedFilterOpen(true);
  }
  const quickFilters = useQuickFilters(table, {
    isEnabled: toolbar !== false && toolbar?.quickFilters !== false,
    columnLabels,
    filterLabels,
    fieldLabels,
    disabled: isDraftDirty || (search.filter !== undefined && !showAdvanced),
    onOpenAdvanced: openAdvanced,
  });
  // The newly revealed form precedes its trigger in DOM order; focus it only when opened.
  useEffect(() => {
    if (showAdvanced && isAdvancedFilterOpen) {
      panelRef.current?.focus();
    }
  }, [isAdvancedFilterOpen, showAdvanced, advancedDraftKey]);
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
      <ReadErrorAlert
        error={query.error}
        message={
          query.data ? t("common:errors.backgroundRefresh") : getErrorMessage(query.error, t)
        }
        onRetry={() => {
          if (!pageGuard?.isSealed()) {
            void refetch();
          }
        }}
      />
    ) : null;
  // The advanced filter remounts from committed filters whenever they change.
  const committedFiltersKey = useMemo(
    () => JSON.stringify({ filter: search.filter, values: filterValues }),
    [search.filter, filterValues],
  );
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
      loadingDelayMs={checkedLoadingDelayMs}
      empty={emptyContent}
      focusRef={actions?.registerTable}
      label={label}
      settings={{
        value: columnSettings.value,
        defaults: columnSettings.defaults,
        density: columnSettings.density,
        update: columnSettings.update,
      }}
      onPinCapChange={setIsPinCapped}
      quickFilters={quickFilters}
      fillsHeight={fillsHeight}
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
            open={showAdvanced && isAdvancedFilterOpen}
            className={cn(
              // Isolation keeps the sticky header, pins and progress bar under a sticky page
              // header or footer; in full screen this same root is the fixed full-screen layer.
              "isolate flex min-w-0 flex-col",
              fillsPage && "grow",
              fullscreen &&
                "fixed inset-(--tn-float-gap) z-(--tn-z-fullscreen) min-h-0 overflow-hidden rounded-(--tn-float-radius) border border-transparent bg-tn-panel shadow-tn-float forced-colors:border-[CanvasText]",
            )}
          >
            {showAdvanced && (
              <Collapsible.Panel
                inert={!isAdvancedFilterOpen}
                aria-hidden={!isAdvancedFilterOpen}
                className={cn(
                  "tenon-disclosure-motion -mx-1 overflow-hidden",
                  fullscreen && "max-h-[45%] shrink-0 overflow-y-auto",
                )}
              >
                <div className="px-1 pt-1 pb-4">
                  <AdvancedFilter
                    key={`${advancedDraftKey}:${committedFiltersKey}`}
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
                    onApplyNormal={(values) => void setFilterValues(values)}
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
                  fillsHeight && "flex min-h-0 flex-col",
                  fullscreen && "flex-1 rounded-none border-0 bg-tn-panel",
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
                    isAdvancedFilterOpen={isAdvancedFilterOpen}
                    conditionCount={conditionCount}
                    onAdvancedFilterToggle={toggleAdvancedFilter}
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
                {/* The response page has the binding's pagination mode, so its shape selects the bar. */}
                {query.data &&
                  ("page" in query.data.pagination ? (
                    <PaginationBar
                      mode="offset"
                      pagination={query.data.pagination}
                      onPageChange={(page) => void commit({ page })}
                      onPageSizeChange={(pageSize) => void commit({ pageSize })}
                      disabled={query.isPlaceholderData}
                    />
                  ) : (
                    <PaginationBar
                      mode="cursor"
                      pagination={query.data.pagination}
                      hasPosition={Boolean(search.after || search.before)}
                      onFirstPage={() =>
                        void commit({ after: undefined, before: undefined, page: undefined })
                      }
                      onCursorChange={(anchor) => void commit(anchor)}
                      onPageSizeChange={(pageSize) => void commit({ pageSize })}
                      disabled={query.isPlaceholderData}
                    />
                  ))}
              </section>
            </div>
          </Collapsible.Root>
        </ReferenceFieldsContext>
      </SearchHighlightContext.Provider>
    </TableActionsContext.Provider>
  );
}
