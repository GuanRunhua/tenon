import { RiUserLine, RiUserAddLine } from "@remixicon/react";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { PageHeader } from "#/components/layout/page-header/page-header.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useEnableUser } from "#/lib/apis/user/enable-user.api.ts";
import { useUserList } from "#/lib/apis/user/list-users.api.ts";
import { useRestoreUser } from "#/lib/apis/user/restore-user.api.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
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
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import { userListDefinition } from "@tenon/contracts";
import type { User, UserOperation, UserStatus, FilterTree } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { ConfirmUserAction } from "./-components/confirm-user-action/confirm-user-action.tsx";
import { UserFeedback } from "./-components/user-feedback/user-feedback.tsx";
import { UserFormDialog } from "./-components/user-form-dialog/user-form-dialog.tsx";
import { UserTable } from "./-components/user-table/user-table.tsx";
type UserDialog =
  | { kind: "create" }
  | { kind: "rename"; user: User }
  | { kind: "reset"; user: User }
  | { kind: "disable"; user: User }
  | { kind: "delete"; user: User };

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
  beforeLoad: ({ context }) => requirePermission(context, "user.read"),
  staticData: {
    title: "navigation.users",
    ns: ["user"],
    nav: { icon: RiUserLine, group: "system", order: 0, permission: "user.read" },
  },
  component: UsersPage,
});

// Router-owned list state makes refresh, sharing and history use the same declared query semantics.
function UsersPage() {
  const { t } = useTranslation(["user", "common"]);
  const { ability } = Route.useRouteContext();
  const [dialog, setDialog] = useState<UserDialog>();
  const [busyId, setBusyId] = useState<string>();
  const [writeFailure, setWriteFailure] = useState<{ error: unknown }>();
  const [flashId, setFlashId] = useState<string>();
  const [pendingFlashId, setPendingFlashId] = useState<string>();
  const tableRef = useRef<HTMLDivElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const flashFrame = useRef<number | undefined>(undefined);
  const enable = useEnableUser();
  const restore = useRestoreUser();
  const matchedSearch = Route.useSearch();
  // Router merges parent raw search into matches; render only this list's normalized values.
  const search = useMemo(() => userListSearchSchema.parse(matchedSearch), [matchedSearch]);
  const navigate = Route.useNavigate();
  const rawSearch = useRouterState({ select: (state) => state.location.search });
  const [isExpanded, setIsExpanded] = useState(false);
  const input = useMemo(() => toListInput(search, userListDefinition), [search]);
  const query = useUserList(input);
  const isWriteBlocked = Boolean(busyId || writeFailure);
  useEffect(() => {
    if (!flashId) {
      return;
    }
    const timer = setTimeout(() => setFlashId(undefined), 1200);
    return () => clearTimeout(timer);
  }, [flashId]);
  useEffect(
    () => () => {
      if (flashFrame.current !== undefined) {
        cancelAnimationFrame(flashFrame.current);
      }
    },
    [],
  );
  // The completed deleted-view read makes its target visible; commit this local presentation once.
  if (
    pendingFlashId &&
    query.isSuccess &&
    !query.isPlaceholderData &&
    query.data?.items.some((user) => user.id === pendingFlashId)
  ) {
    setFlashId(pendingFlashId);
    setPendingFlashId(undefined);
  }

  // Resolve focus after refetch: the original row can leave the view or be replaced in the DOM.
  function getFocusTarget(userId?: string) {
    return userId
      ? (document.getElementById(`user-actions-${userId}`) ?? tableRef.current)
      : (createButton.current ?? tableRef.current);
  }
  function focusUser(userId?: string) {
    requestAnimationFrame(() => getFocusTarget(userId)?.focus({ preventScroll: true }));
  }
  // Parent removal unmounts the popup; restore focus after its controls leave the document.
  function closeDialog() {
    setDialog(undefined);
    focusUser(dialog && dialog.kind !== "create" ? dialog.user.id : undefined);
  }
  // Restart the brief CSS flash even when two consecutive results concern the same visible row.
  function acknowledge(operation: UserOperation | "create", userId: string, name: string) {
    setFlashId(undefined);
    if (flashFrame.current !== undefined) {
      cancelAnimationFrame(flashFrame.current);
    }
    flashFrame.current = requestAnimationFrame(() => {
      flashFrame.current = undefined;
      setFlashId(userId);
    });
    toast.add({
      type: "success",
      description: <UserFeedback operation={operation} name={name} />,
      timeout: 4000,
    });
  }
  // One immediate write at a time prevents repeated row actions before React paints their busy state.
  async function runImmediate(operation: "enable" | "restore", user: User) {
    if (inFlight.current || writeFailure) {
      return;
    }
    inFlight.current = true;
    setBusyId(user.id);
    try {
      await (operation === "enable" ? enable : restore).mutateAsync({ userId: user.id }, (output) =>
        acknowledge(operation, output.userId, user.name),
      );
    } catch (error) {
      if (!(error instanceof TenonCommunicationException && error.reason === "cancelled")) {
        if (isUnconfirmedWrite(error)) {
          setWriteFailure({ error });
        }
        toast.add({
          type: "error",
          description: <UserFeedback operation={operation} name={user.name} error={error} />,
          timeout: isUnconfirmedWrite(error) ? 0 : 8000,
        });
      }
    } finally {
      inFlight.current = false;
      setBusyId(undefined);
      focusUser(user.id);
    }
  }
  // A state check is the only recovery for an unconfirmed write; it never sends that write again.
  async function refreshList() {
    const result = await query.refetch();
    if (result.isSuccess) {
      setWriteFailure(undefined);
    }
  }
  function selectAction(operation: UserOperation, user: User) {
    if (isWriteBlocked) {
      return;
    }
    switch (operation) {
      case "update":
        setDialog({ kind: "rename", user });
        break;
      case "resetPassword":
        setDialog({ kind: "reset", user });
        break;
      case "disable":
      case "delete":
        setDialog({ kind: operation, user });
        break;
      case "enable":
      case "restore":
        void runImmediate(operation, user);
        break;
    }
  }
  // This explicit recovery link replaces filters with the deleted account's email and pushes history.
  function viewDeleted(email: string, userId: string) {
    setDialog(undefined);
    setPendingFlashId(userId);
    void navigate({ search: userListSearchSchema.parse({ status: "deleted", q: email }) });
  }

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
      <PageHeader
        title={t("page.title")}
        description={t("page.description")}
        actions={
          ability.can("create", "user") ? (
            <Button
              ref={createButton}
              id="user-create"
              type="button"
              className="h-10 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
              disabled={isWriteBlocked}
              onClick={() => setDialog({ kind: "create" })}
            >
              <RiUserAddLine aria-hidden="true" />
              {t("actions.create")}
            </Button>
          ) : undefined
        }
      />
      {writeFailure && (
        <FormMessage
          tone="error"
          error={writeFailure.error}
          recovery={
            <Button
              type="button"
              variant="link"
              className="mt-2 h-10 px-0 pointer-coarse:h-11"
              onClick={() => void refreshList()}
            >
              {t("common:actions.refreshList")}
            </Button>
          }
        />
      )}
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
        {query.data && (
          <>
            <UserTable
              items={query.data.items}
              onAction={selectAction}
              tableRef={tableRef}
              isWriteBlocked={isWriteBlocked}
              flashId={flashId}
              busyId={busyId}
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
        )}
        {!query.data && query.isPending && (
          <output className="px-4 py-16 text-center text-sm text-muted-foreground">
            {t("common:lists.loading")}
          </output>
        )}
      </div>
      {dialog && (dialog.kind === "disable" || dialog.kind === "delete") && (
        <ConfirmUserAction
          operation={dialog.kind}
          user={dialog.user}
          onClose={closeDialog}
          onAcknowledged={acknowledge}
          onRefresh={() => void refreshList()}
          finalFocus={() => getFocusTarget(dialog.user.id)}
        />
      )}
      {dialog && dialog.kind !== "disable" && dialog.kind !== "delete" && (
        <UserFormDialog
          kind={dialog.kind}
          user={dialog.kind === "create" ? undefined : dialog.user}
          onClose={closeDialog}
          onAcknowledged={acknowledge}
          onViewDeleted={viewDeleted}
          onRefresh={() => void refreshList()}
          finalFocus={() => getFocusTarget(dialog.kind === "create" ? undefined : dialog.user.id)}
        />
      )}
    </>
  );
}
