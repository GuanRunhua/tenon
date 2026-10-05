import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { PageHeader } from "#/components/layout/page-header/page-header.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { useUserList } from "#/lib/apis/user/list-users.api.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { AdvancedFilter } from "#/routes/_app/-components/advanced-filter/advanced-filter.tsx";
import { ListEmpty } from "#/routes/_app/-components/list-empty/list-empty.tsx";
import { ListToolbar } from "#/routes/_app/-components/list-toolbar/list-toolbar.tsx";
import { PaginationBar } from "#/routes/_app/-components/pagination-bar/pagination-bar.tsx";
import { countFilterRules, toQueryBuilder } from "#/routes/_app/-utils/filter-tree.util.ts";
import { toListInput } from "#/routes/_app/-utils/list-input.util.ts";
import {
  changeListSearch,
  clearListFilters,
  getPaginationCorrection,
  getListSearchCorrection,
} from "#/routes/_app/-utils/list-navigation.util.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { createQueryBuilderFields } from "#/routes/_app/-utils/query-builder-fields.util.ts";
import type { FilterOperator } from "#/routes/_app/-utils/query-builder-fields.util.ts";
import { userListDefinition } from "@tenon/contracts";
import type { UserStatus, FilterTree } from "@tenon/contracts";

import { UserTable } from "./-components/user-table/user-table.tsx";
const userListSearchSchema = createListSearchSchema(userListDefinition);
const OPERATOR_KEYS = {
  contains: "common:filterOperators.contains",
  doesNotContain: "common:filterOperators.doesNotContain",
  "=": "common:filterOperators.equal",
  "!=": "common:filterOperators.notEqual",
  beginsWith: "common:filterOperators.beginsWith",
  endsWith: "common:filterOperators.endsWith",
  "<": "common:filterOperators.less",
  "<=": "common:filterOperators.lessOrEqual",
  ">": "common:filterOperators.greater",
  ">=": "common:filterOperators.greaterOrEqual",
  between: "common:filterOperators.between",
  in: "common:filterOperators.in",
  notIn: "common:filterOperators.notIn",
  null: "common:filterOperators.null",
  notNull: "common:filterOperators.notNull",
} as const satisfies Record<FilterOperator, string>;
export const Route = createFileRoute("/_app/users/")({
  validateSearch: userListSearchSchema,
  staticData: { title: "navigation.users", ns: ["user"] },
  component: UsersPage,
});

// Router-owned list state makes refresh, sharing and history use the same declared query semantics.
function UsersPage() {
  const { t } = useTranslation(["user", "common"]);
  const matchedSearch = Route.useSearch();
  // Router merges parent raw search into matches; render only this list's normalized values.
  const search = useMemo(() => userListSearchSchema.parse(matchedSearch), [matchedSearch]);
  const navigate = Route.useNavigate();
  const rawSearch = useRouterState({ select: (state) => state.location.search });
  const [isExpanded, setIsExpanded] = useState(false);
  const input = useMemo(() => toListInput(search, userListDefinition), [search]);
  const query = useUserList(input);
  const labels = {
    name: { label: t("fields.name") },
    email: { label: t("fields.email") },
    createdAt: { label: t("fields.createdAt") },
  } satisfies Record<keyof typeof userListDefinition.filters, { label: string }>;
  const fields = createQueryBuilderFields(userListDefinition.filters, labels, (operator) =>
    t(OPERATOR_KEYS[operator]),
  );
  const statuses = [
    { value: "all", label: t("status.all") },
    ...userListDefinition.quickFilters.status.options.map((value) => ({
      value,
      label: t(`status.${value}`),
    })),
  ];
  const hasFilters = Boolean(search.q || search.status || search.filter);
  const conditionCount = search.filter
    ? countFilterRules(toQueryBuilder(search.filter, userListDefinition.filters))
    : 0;
  // Text and discrete controls share normalization; only text replaces the current history entry.
  const change = useCallback(
    (patch: Partial<z.output<typeof userListSearchSchema>>, replace = false) => {
      void navigate({
        search: userListSearchSchema.parse(changeListSearch(search, patch)),
        replace,
      });
    },
    [navigate, search],
  );
  const changeKeyword = useCallback((q: string) => change({ q }, true), [change]);
  useEffect(() => {
    const corrected = getListSearchCorrection(rawSearch, userListDefinition);
    if (corrected) {
      void navigate({ search: corrected, replace: true });
    }
  }, [rawSearch, navigate]);
  useEffect(() => {
    if (!query.data) {
      return;
    }
    const corrected = getPaginationCorrection(search, query.data.pagination, userListDefinition, {
      isPlaceholderData: query.isPlaceholderData,
      currentSearch: rawSearch,
      isSuccess: query.isSuccess && !query.isFetching && query.isFetchedAfterMount,
    });
    if (corrected) {
      void navigate({ search: corrected, replace: true });
    }
  }, [
    query.data,
    query.isSuccess,
    query.isPlaceholderData,
    query.isFetching,
    query.isFetchedAfterMount,
    rawSearch,
    search,
    navigate,
  ]);
  // Filter application is explicit and resets pagination alongside every other result-set change.
  function applyFilter(filter: FilterTree) {
    change({ filter });
  }
  return (
    <>
      <PageHeader title={t("page.title")} description={t("page.description")} />
      <div className="overflow-hidden rounded-xl border bg-card">
        <ListToolbar
          keyword={search.q ?? ""}
          onKeywordChange={changeKeyword}
          placeholder={t("labels.search")}
          isExpanded={isExpanded}
          conditionCount={conditionCount}
          onToggle={() => setIsExpanded((value) => !value)}
          filterPanelId="user-advanced-filter"
          quickFilters={
            <Select
              items={statuses}
              value={search.status ?? "all"}
              onValueChange={(value) => {
                const status: UserStatus | undefined =
                  userListDefinition.quickFilters.status.options.find((option) => option === value);
                change({ status });
              }}
            >
              <SelectTrigger
                type="button"
                className="h-10 min-w-40 pointer-coarse:h-11"
                aria-label={t("fields.status")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statuses.map((status) => (
                  <SelectItem key={status.value} value={status.value}>
                    {status.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        {isExpanded && (
          <AdvancedFilter
            key={JSON.stringify(search.filter)}
            id="user-advanced-filter"
            filter={search.filter}
            definition={userListDefinition.filters}
            fields={fields}
            onApply={applyFilter}
            onClear={() => change({ filter: undefined })}
          />
        )}
        {query.isError && (
          <div
            role="alert"
            className="mx-4 mb-4 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm"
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
        )}
        {query.data ? (
          <>
            <UserTable
              items={query.data.items}
              pagination={query.data.pagination}
              sort={search.sort}
              onSortChange={(sort) => change({ sort: userListSearchSchema.parse({ sort }).sort })}
              isFetching={query.isFetching}
              empty={
                <ListEmpty
                  hasFilters={hasFilters}
                  emptyTitle={t("labels.noUsers")}
                  onClear={() =>
                    void navigate({ search: clearListFilters(search, userListDefinition) })
                  }
                />
              }
            />
            <PaginationBar
              pagination={query.data.pagination}
              onPageChange={(page) => change({ page })}
              onPageSizeChange={(pageSize) => change({ pageSize })}
              disabled={query.isPlaceholderData}
            />
          </>
        ) : query.isPending ? (
          <output className="px-4 py-16 text-center text-sm text-muted-foreground">
            {t("common:lists.loading")}
          </output>
        ) : null}
      </div>
    </>
  );
}
