import { Collapsible } from "@base-ui/react/collapsible";
import { RiArrowRightSLine, RiCloseLine, RiListCheck, RiWifiOffLine } from "@remixicon/react";
import type { FlatNamespace } from "i18next";
import {
  isValidElement,
  use,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { ReadErrorAlert } from "#/components/errors/read-error-alert/read-error-alert.tsx";
import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { SearchHighlightContext } from "#/components/tenon/tenon-search-highlight/hooks/use-search-highlight.ts";
import { Button } from "#/components/ui/button.tsx";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "#/components/ui/sheet.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";
import { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { DEFAULT_PAGE_SIZE } from "@tenon/contracts";
import type { ListPagination, SearchConfig } from "@tenon/contracts";

import { ROW_OPEN_COLUMN_ID } from "../../constants/tenon-table.constants.ts";
import { useFilterFieldLabels } from "../../hooks/use-filter-field-labels.ts";
import { useQuickFilters } from "../../hooks/use-quick-filters.tsx";
import { ReferenceFieldsContext, useReferenceFields } from "../../hooks/use-reference-fields.ts";
import { TableActionsContext } from "../../hooks/use-table-actions-context.ts";
import { useTableFullscreen } from "../../hooks/use-table-fullscreen.ts";
import { useTableSettings } from "../../hooks/use-table-settings.ts";
import type { TenonTableDefinition, TenonTableProps } from "../../types/tenon-table.types.ts";
import { getColumnLabels } from "../../utils/column-labels.util.ts";
import { countFilterRules } from "../../utils/filter-tree.util.ts";
import { changeNormalFilterValue } from "../../utils/normal-filter.util.ts";
import { captureTableIntent, invalidateTableKeyword } from "../../utils/table-intent.util.ts";
import type { AdvancedFilter } from "../advanced-filter/advanced-filter.tsx";
import { DataCards } from "../data-cards/data-cards.tsx";
import { DataTable } from "../data-table/data-table.tsx";
import { FilterChips } from "../filter-chips/filter-chips.tsx";
import { ListEmpty } from "../list-empty/list-empty.tsx";
import { ListToolbar } from "../list-toolbar/list-toolbar.tsx";
import { PaginationBar } from "../pagination-bar/pagination-bar.tsx";
import { SortMenu } from "../sort-menu/sort-menu.tsx";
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
  isColumnPreferenceLocked?: boolean;
};

const advancedFilterLoader = createLazyModuleLoader(
  () => import("../advanced-filter/advanced-filter.tsx"),
);

function LazyAdvancedFilter<Config extends SearchConfig>(
  props: ComponentProps<typeof AdvancedFilter<Config>>,
) {
  const { AdvancedFilter: Filter } = use(advancedFilterLoader.load());
  return <Filter {...props} />;
}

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
  onRowOpen,
  layout = "auto",
  renderedItems,
  renderDataRegion,
  temporarilyVisibleColumnIds,
  isColumnPreferenceLocked = false,
}: TableViewProps<Definition, Pagination>) {
  const { t } = useTranslation<FlatNamespace[]>(["common"]);
  const pageGuard = useContext(PageGuardContext);
  const columnSettings = useTableSettings(columns, settings);
  // Outside column settings, the chevron column is never stored, listed or reordered, and TanStack
  // places a column the saved order does not name after the others.
  const dataColumns = useMemo(
    (): typeof columns =>
      onRowOpen
        ? [
            ...columns,
            {
              id: ROW_OPEN_COLUMN_ID,
              size: 52,
              minSize: 52,
              maxSize: 52,
              enableHiding: false,
              enablePinning: false,
              enableResizing: false,
              enableSorting: false,
              meta: { align: "end" },
              cell: ({ row }) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("common:table.viewDetails")}
                  aria-haspopup="dialog"
                  data-row-action-id={row.original.id}
                  data-row-open=""
                  className="-my-1 text-muted-foreground group-hover:bg-accent group-hover:text-foreground"
                  onClick={() => onRowOpen(row.original)}
                >
                  <RiArrowRightSLine className="size-4.5" aria-hidden="true" />
                </Button>
              ),
            },
          ]
        : columns,
    [columns, onRowOpen, t],
  );
  const isDesktop = useMediaQuery("(min-width: 768px)");
  // Below 768px the toolbar, filter editor, column settings and pager take their phone forms.
  const isPhone = !isDesktop;
  const isCardLayout = layout === "cards" || (layout === "auto" && isPhone);
  // Invalid values throw rather than inherit; DataTable receives the checked value.
  const checkedLoadingDelayMs = useMemo(
    () => LOADING_DELAY_MS_SCHEMA.parse(loadingDelayMs),
    [loadingDelayMs],
  );
  const boundaryRef = useRef<HTMLDivElement>(null);
  const fullscreenRef = useRef<HTMLButtonElement>(null);
  const [isFullscreenRequested, setIsFullscreenRequested] = useState(false);
  // The phone toolbar has no full-screen control, so narrowing below 768px ends full screen.
  const isFullscreenAvailable =
    isDesktop && toolbar !== false && toolbar?.tools?.fullscreen === true;
  const isFullscreen = isFullscreenAvailable && isFullscreenRequested;
  const exitFullscreen = useCallback(() => setIsFullscreenRequested(false), []);
  const captureFullscreenScroll = useTableFullscreen(
    isFullscreen,
    boundaryRef,
    fullscreenRef,
    exitFullscreen,
  );
  if (!isFullscreenAvailable && isFullscreenRequested) {
    setIsFullscreenRequested(false);
  }
  const fillsHeight = isFullscreen || (height === "viewport" && isDesktop);
  // From 768px the viewport mode fills the rest of a filling page container's body.
  const fillsPage = fillsHeight && !isFullscreen;
  // Cards sit on the page, so the section drops the frame each card takes instead.
  const isUnframed = isCardLayout && !isFullscreen;
  const [isPinCapped, setIsPinCapped] = useState(false);
  const [isAdvancedFilterOpen, setIsAdvancedFilterOpen] = useState(false);
  const [hasOpenedAdvancedFilter, setHasOpenedAdvancedFilter] = useState(false);
  const [advancedDraftKey, setAdvancedDraftKey] = useState(0);
  const [isDraftDirty, setIsDraftDirty] = useState(false);
  // Crossing 768px moves the editor between the inline section and the sheet, which would remount
  // it open over the page with a fresh draft; it closes instead.
  const [isPhoneEditor, setIsPhoneEditor] = useState(isPhone);
  if (isPhoneEditor !== isPhone) {
    setIsPhoneEditor(isPhone);
    setIsAdvancedFilterOpen(false);
    setIsDraftDirty(false);
  }
  // Every explicit opening starts from committed filters, even if an exit was interrupted.
  function toggleAdvancedFilter() {
    if (!isAdvancedFilterOpen) {
      setHasOpenedAdvancedFilter(true);
      setAdvancedDraftKey((key) => key + 1);
    }
    setIsDraftDirty(false);
    setIsAdvancedFilterOpen((open) => !open);
  }
  const panelId = useId();
  // A chip action removes the focused chip; focus moves to Filters, which owns every filter.
  function focusFilters() {
    document.querySelector<HTMLElement>(`[aria-controls="${panelId}"]`)?.focus();
  }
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
    () => ({ keyword: search.q ?? "", searchKeys: definition.keywordFields }),
    [search.q, definition.keywordFields],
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
  // A list that fits one page at its default size has nothing to page through. A chosen page size
  // keeps the bar so it can be changed back, and a cursor position keeps First.
  const responsePagination = query.data?.pagination;
  const isSingleDefaultPage =
    search.pageSize === undefined &&
    responsePagination !== undefined &&
    ("page" in responsePagination
      ? responsePagination.total <= responsePagination.pageSize
      : !responsePagination.hasPreviousPage &&
        !responsePagination.hasNextPage &&
        !search.after &&
        !search.before);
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
  // On a phone a page change brings the list's top into view, at click time.
  function turnPage(patch: Record<string, unknown>) {
    if (isPhone) {
      boundaryRef.current?.scrollIntoView({ block: "start" });
    }
    return commit(patch);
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
    setHasOpenedAdvancedFilter(true);
    setIsAdvancedFilterOpen(true);
  }
  const quickFiltersDisabled = isDraftDirty || (search.filter !== undefined && !showAdvanced);
  const quickFilters = useQuickFilters(table, {
    // Cards have no header to hold them.
    isEnabled: !isCardLayout && toolbar !== false && toolbar?.quickFilters !== false,
    columnLabels,
    filterLabels,
    fieldLabels,
    disabled: quickFiltersDisabled,
    onOpenAdvanced: openAdvanced,
  });
  // The newly revealed container precedes its trigger in DOM order and stays outside Suspense, so
  // focus moves immediately on open and a late chunk arrival never steals focus if the user moved.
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
  const advancedFilter = (
    <section
      ref={panelRef}
      id={panelId}
      tabIndex={-1}
      aria-label={t("common:lists.advanced")}
      className={cn(
        "rounded-xl border bg-card p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        "forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid",
      )}
    >
      {hasOpenedAdvancedFilter && (
        <LazyBoundary
          fallback={<div data-tenon-table-filter-loading="" className="min-h-24" />}
          resetKey={advancedDraftKey}
          onRetry={advancedFilterLoader.reset}
        >
          <LazyAdvancedFilter
            key={`${advancedDraftKey}:${committedFiltersKey}`}
            id={panelId}
            embedded
            config={definition}
            filter={search.filter}
            values={filterValues}
            definition={advancedDefinition}
            fields={fields}
            labelField={labelField}
            labelValue={labelValue}
            valueGroups={valueGroups}
            builder={!isPhone}
            onDirtyChange={setIsDraftDirty}
            onApply={(filter) => void setFilter(filter)}
            onApplyNormal={(values) => {
              // A declined discard prompt keeps the phone sheet and its draft, as a quick filter's popup.
              void captureTableIntent(setSearch, () => setFilterValues(values)).then((accepted) => {
                if (accepted && isPhone) {
                  setIsDraftDirty(false);
                  setIsAdvancedFilterOpen(false);
                }
              });
            }}
            onClear={(mode) => {
              if (mode === "builder") {
                void setFilter(undefined);
              } else if (search.filter === undefined) {
                void setFilterValues({});
              }
            }}
          />
        </LazyBoundary>
      )}
    </section>
  );
  // Retained editors stay under the same parent across pending/error/empty Query transitions.
  const dataRegion = isCardLayout ? (
    <DataCards
      items={items}
      columns={dataColumns}
      isFetching={query.isFetching}
      isPending={query.isPending}
      isPaused={query.isPaused}
      loadingDelayMs={checkedLoadingDelayMs}
      empty={emptyContent}
      focusRef={actions?.registerTable}
      label={label}
      settings={{ value: columnSettings.value, defaults: columnSettings.defaults }}
      fillsHeight={fillsHeight}
      temporarilyVisibleColumnIds={temporarilyVisibleColumnIds}
      onRowOpen={onRowOpen}
    />
  ) : (
    <DataTable
      items={items}
      columns={dataColumns}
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
        update: columnSettings.update,
      }}
      onPinCapChange={setIsPinCapped}
      quickFilters={quickFilters}
      quickFiltersDisabled={quickFiltersDisabled}
      fillsHeight={fillsHeight}
      temporarilyVisibleColumnIds={temporarilyVisibleColumnIds}
      isColumnPreferenceLocked={isColumnPreferenceLocked}
      canShowPinItems={isDesktop}
      enableColumnResizing={enableColumnResizing}
      onRowOpen={onRowOpen}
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
              isFullscreen &&
                "fixed inset-(--tn-float-gap) z-(--tn-z-fullscreen) min-h-0 overflow-hidden rounded-(--tn-float-radius) border border-transparent bg-tn-panel shadow-tn-float forced-colors:border-[CanvasText]",
            )}
          >
            {showAdvanced && !isPhone && (
              <Collapsible.Panel
                inert={!isAdvancedFilterOpen}
                aria-hidden={!isAdvancedFilterOpen}
                className={cn(
                  "tenon-disclosure-motion -mx-1 overflow-hidden",
                  isFullscreen && "max-h-[45%] shrink-0 overflow-y-auto",
                )}
              >
                <div className="px-1 pt-1 pb-4">{advancedFilter}</div>
              </Collapsible.Panel>
            )}
            {/* A phone edits filters in a sheet; only its close requests reach the toggle. */}
            {showAdvanced && isPhone && (
              <Sheet
                open={isAdvancedFilterOpen}
                onOpenChange={(open) => {
                  if (!open) {
                    toggleAdvancedFilter();
                  }
                }}
              >
                <SheetContent
                  side="bottom"
                  showCloseButton={false}
                  className="max-h-[85dvh] gap-3 rounded-t-(--tn-float-radius) p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <SheetTitle className="font-semibold">{t("common:lists.advanced")}</SheetTitle>
                    <SheetClose
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="-me-3 size-11"
                          aria-label={t("common:actions.close")}
                        />
                      }
                    >
                      <RiCloseLine aria-hidden="true" />
                    </SheetClose>
                  </div>
                  {/* The sheet frames the editor; its padding keeps the editor's focus ring. */}
                  <div className="-mx-4 min-h-0 overflow-y-auto px-4 py-1 *:border-0 *:bg-transparent *:p-0">
                    {advancedFilter}
                  </div>
                </SheetContent>
              </Sheet>
            )}
            {/* Filling the page, this area below the filter section keeps at least 320px and the
                card shrinks within it from its natural height, so a short table stays short and a
                cramped page scrolls. Otherwise it leaves the card to the composite's own layout. */}
            <div className={fillsPage ? "flex min-h-80 grow basis-0 flex-col" : "contents"}>
              <section
                data-slot="table-card"
                data-layout={isCardLayout ? "cards" : undefined}
                aria-label={label}
                className={cn(
                  "overflow-hidden",
                  !isCardLayout && "rounded-xl border bg-card",
                  // Unframed, the toolbar, cards and pager line up with the page content; the
                  // full-screen panel keeps their inset.
                  isUnframed &&
                    "**:data-[slot=table-cards]:px-0 *:data-[slot=table-pagination]:border-t-0 *:data-[slot=table-pagination]:px-0 *:data-[slot=table-toolbar]:px-0",
                  fillsHeight && "flex min-h-0 flex-col",
                  isFullscreen && "flex-1 rounded-none border-0 bg-tn-panel",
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
                    showSearch={toolbar?.search !== false && definition.keywordFields.length > 0}
                    searchState={{ syncToUrl, search }}
                    isAdvancedFilterOpen={isAdvancedFilterOpen}
                    conditionCount={conditionCount}
                    onAdvancedFilterToggle={toggleAdvancedFilter}
                    showAdvanced={showAdvanced}
                    filterPanelId={panelId}
                    extra={toolbar?.extra}
                    isPhone={isPhone}
                    chips={
                      <FilterChips
                        config={definition}
                        values={filterValues}
                        filter={search.filter}
                        labelField={labelField}
                        labelValue={labelValue}
                        disabled={isDraftDirty}
                        onRemove={(name) => {
                          const next = changeNormalFilterValue(
                            filterValues,
                            name,
                            undefined,
                            definition,
                          );
                          void captureTableIntent(setSearch, () => setFilterValues(next)).then(
                            focusFilters,
                          );
                        }}
                        onClearConditions={() =>
                          void captureTableIntent(setSearch, () => setFilter(undefined)).then(
                            focusFilters,
                          )
                        }
                        onClearAll={() =>
                          void captureTableIntent(setSearch, () => setFilterValues({})).then(
                            focusFilters,
                          )
                        }
                      />
                    }
                    sort={
                      isCardLayout && (
                        <SortMenu
                          fields={[...sortFields].map(([id, name]) => ({
                            id,
                            label: columnLabels.get(name)?.label ?? id,
                          }))}
                          sort={columnSort(search.sort)}
                          defaultSort={columnSort(definition.defaultSort) ?? definition.defaultSort}
                          onSortChange={(sort) => void commitSort(sort)}
                          isPhone={isPhone}
                        />
                      )
                    }
                    tools={
                      <TableTools
                        tools={toolbar?.tools}
                        isFetching={query.isFetching}
                        onRefresh={() => {
                          if (!pageGuard?.isSealed()) {
                            void refetch();
                          }
                        }}
                        isFullscreen={isFullscreen}
                        onFullscreenChange={() => {
                          captureFullscreenScroll();
                          setIsFullscreenRequested((value) => !value);
                        }}
                        fullscreenRef={fullscreenRef}
                        labels={columnLabels}
                        settings={{
                          value: columnSettings.value,
                          defaults: columnSettings.defaults,
                          update: columnSettings.update,
                        }}
                        isColumnPreferenceLocked={isColumnPreferenceLocked}
                        isPinCapped={isPinCapped}
                        isCardLayout={isCardLayout}
                        isPhone={isPhone}
                      />
                    }
                  />
                )}
                {pausedMessage && (
                  <div className={cn("mb-4 shrink-0", !isUnframed && "mx-4")}>
                    <TenonAlert status="warning" icon={RiWifiOffLine} title={pausedMessage} />
                  </div>
                )}
                {readError && (
                  <div className={cn("mb-4 shrink-0", !isUnframed && "mx-4")}>{readError}</div>
                )}
                {renderDataRegion ? renderDataRegion(dataRegion) : dataRegion}
                {/* The response page has the binding's pagination mode, so its shape selects the bar. */}
                {query.data &&
                  !isSingleDefaultPage &&
                  ("page" in query.data.pagination ? (
                    <PaginationBar
                      mode="offset"
                      pagination={query.data.pagination}
                      onPageChange={(page) => void turnPage({ page })}
                      onPageSizeChange={(pageSize) => void commit({ pageSize })}
                      disabled={query.isPlaceholderData}
                      isPhone={isPhone}
                    />
                  ) : (
                    <PaginationBar
                      mode="cursor"
                      pagination={query.data.pagination}
                      hasPosition={Boolean(search.after || search.before)}
                      onFirstPage={() =>
                        void turnPage({ after: undefined, before: undefined, page: undefined })
                      }
                      onCursorChange={(anchor) => void turnPage(anchor)}
                      onPageSizeChange={(pageSize) => void commit({ pageSize })}
                      disabled={query.isPlaceholderData}
                      isPhone={isPhone}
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
