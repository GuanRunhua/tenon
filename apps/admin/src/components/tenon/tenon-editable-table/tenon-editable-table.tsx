import type { FormAsyncValidateOrFn, FormValidateOrFn } from "@tanstack/react-form";
import { deepEqual } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import { createStore } from "zustand/vanilla";

import { TableView } from "#/components/tenon/tenon-table/components/table-view/table-view.tsx";
import type { TableRowFeedbackState } from "#/components/tenon/tenon-table/types/table-actions.types.ts";
import type { TenonTableDefinition } from "#/components/tenon/tenon-table/types/tenon-table.types.ts";
import { getColumnLabels } from "#/components/tenon/tenon-table/utils/column-labels.util.ts";
import { toListInput } from "#/components/tenon/tenon-table/utils/list-input.util.ts";
import type { TableIntentChannel } from "#/components/tenon/tenon-table/utils/table-intent.util.ts";
import { getTableIntentChannel } from "#/components/tenon/tenon-table/utils/table-intent.util.ts";
import { usePageGuardIsSealed, usePageGuardScope } from "#/hooks/use-page-guard.ts";
import { message } from "#/lib/instances/message.instance.ts";
import type { PageGuardTarget } from "#/lib/types/page-guard.types.ts";
import { runWithCleanup } from "#/lib/utils/cleanup.util.ts";
import { isPageGuardReadNavigation } from "#/lib/utils/page-guard-navigation.util.ts";
import type { ListPagination } from "@tenon/contracts";

import { EditableTableActions } from "./components/editable-table-actions/editable-table-actions.tsx";
import { EditableTableSession } from "./components/editable-table-session/editable-table-session.tsx";
import { EditableTableContext } from "./hooks/use-editable-table-context.ts";
import type { TenonEditableTableProps } from "./types/tenon-editable-table.types.ts";
import { focusEditableExit } from "./utils/editable-focus.util.ts";
import type { EditableRowOwner } from "./utils/editable-row-owner.util.ts";

export type {
  TenonEditableTableProps,
  TenonEditableTableConfiguration,
  TenonEditableTableFormOptions,
  TenonEditableTableCompletion,
  TenonEditableTableSession,
  TenonEditableTableEditor,
  TenonEditableTableEditState,
} from "./types/tenon-editable-table.types.ts";

// The renderer and settings owner stay mounted while only the native editing generation changes.
export function TenonEditableTable<
  Definition extends TenonTableDefinition,
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
  Pagination extends ListPagination = "offset",
>({
  editable,
  ...tableProps
}: TenonEditableTableProps<
  Definition,
  Model,
  OnMount,
  OnChange,
  OnChangeAsync,
  OnBlur,
  OnBlurAsync,
  OnSubmit,
  OnSubmitAsync,
  OnDynamic,
  OnDynamicAsync,
  OnServer,
  Data,
  Pagination
>): ReactElement {
  type Row = z.output<Definition["item"]>;
  type ActiveEdit = { row: Row; token: object; generation: number; focusFrom: Element | null };
  const { t } = useTranslation(["common"]);
  const page = usePageGuardScope();
  const isSealed = usePageGuardIsSealed();
  const [activeEdit, setActiveEdit] = useState<ActiveEdit>();
  const [revealed, setRevealed] = useState<{ token: object; ids: readonly string[] }>();
  const ownerRef = useRef<EditableRowOwner | undefined>(undefined);
  const activeEditRef = useRef<ActiveEdit | undefined>(undefined);
  const generation = useRef(0);
  const latest = useRef({ table: tableProps.table, editable });
  const group = useRef<HTMLDivElement | null>(null);
  const exitFrame = useRef<number | undefined>(undefined);
  const [feedbackStore] = useState(() =>
    createStore<TableRowFeedbackState>(() => ({ flashRowId: undefined, busyRowId: undefined })),
  );
  useLayoutEffect(() => {
    latest.current = { table: tableProps.table, editable };
  });
  useLayoutEffect(
    () => () => {
      if (exitFrame.current !== undefined) {
        cancelAnimationFrame(exitFrame.current);
      }
    },
    [],
  );
  const registration = useRef<{ channel: TableIntentChannel; dispose: () => void } | undefined>(
    undefined,
  );
  useEffect(() => {
    const channel = getTableIntentChannel(tableProps.table);
    if (registration.current?.channel !== channel) {
      registration.current?.dispose();
      registration.current = channel
        ? {
            channel,
            dispose: channel.register({
              owner: () => (ownerRef.current?.isActive() ? ownerRef.current.guard : undefined),
              editGeneration: () => generation.current,
            }),
          }
        : undefined;
    }
  });
  useLayoutEffect(
    () => () => {
      const current = registration.current;
      registration.current = undefined;
      current?.dispose();
    },
    [],
  );
  const onOwner = useCallback((owner: EditableRowOwner) => {
    ownerRef.current = owner;
    return () => {
      if (ownerRef.current === owner) {
        ownerRef.current = undefined;
      }
    };
  }, []);
  const onColumns = useCallback((token: object, ids: readonly string[]) => {
    setRevealed((current) =>
      current?.token === token && deepEqual(current.ids, ids) ? current : { token, ids },
    );
  }, []);
  const onEnd = useCallback(
    (token: object, reason: "saved" | "cancel" | "transition") => {
      const ending = activeEditRef.current;
      if (ending?.token !== token) {
        return;
      }
      activeEditRef.current = undefined;
      setActiveEdit(undefined);
      if (reason === "saved") {
        message.success(t("form.editableTable.saved"));
      }
      if (exitFrame.current !== undefined) {
        cancelAnimationFrame(exitFrame.current);
      }
      if (reason !== "transition") {
        const from = document.activeElement;
        exitFrame.current = requestAnimationFrame(() => {
          const active = document.activeElement;
          if (
            !activeEditRef.current &&
            group.current &&
            (active === from || active === document.body) &&
            !document.querySelector(
              '[role="dialog"][data-open], [role="alertdialog"][data-open], [role="menu"][data-open]',
            )
          ) {
            focusEditableExit(group.current, ending.row.id);
          }
        });
      }
    },
    [t],
  );
  function findRow(id: string) {
    return latest.current.table.query.data?.items.find((row) => row.id === id);
  }
  function canEdit(row: Row) {
    const state = latest.current.editable.getEditState?.(row) ?? { canEdit: true };
    return state.canEdit && !state.isDeleted;
  }
  // Opens a row for editing; leaving a row with unsaved input asks the page guard first.
  async function edit(id: string) {
    if (page.isSealed() || ownerRef.current?.isPending() || activeEditRef.current?.row.id === id) {
      return;
    }
    const row = findRow(id);
    if (!row || !canEdit(row)) {
      return;
    }
    const previous = ownerRef.current;
    const approval = previous ? await page.prepare(previous.guard) : undefined;
    if (previous && !approval) {
      return;
    }
    runWithCleanup(
      () => {
        const currentRow = findRow(id);
        if (
          !currentRow ||
          !canEdit(currentRow) ||
          (previous && (ownerRef.current !== previous || !previous.isActive())) ||
          (approval && !page.isCurrent(approval))
        ) {
          return;
        }
        if (approval && !page.commit(approval)) {
          return;
        }
        const next = {
          row: currentRow,
          token: {},
          generation: ++generation.current,
          focusFrom: document.activeElement,
        };
        activeEditRef.current = next;
        setActiveEdit(next);
      },
      () => {
        if (approval) {
          page.finish(approval);
        }
      },
    );
  }
  function affects(target: PageGuardTarget) {
    if (target.kind !== "navigation") {
      return true;
    }
    if (isPageGuardReadNavigation(target)) {
      return false;
    }
    if (
      target.current.routeId !== target.next.routeId ||
      target.current.pathname !== target.next.pathname
    ) {
      return true;
    }
    const current = latest.current.table;
    if (!current.syncToUrl) {
      return false;
    }
    try {
      return !deepEqual(
        toListInput(current.searchSchema.parse(target.current.search), current.definition, {
          pagination: current.pagination,
        }),
        toListInput(current.searchSchema.parse(target.next.search), current.definition, {
          pagination: current.pagination,
        }),
      );
    } catch {
      return true;
    }
  }
  const currentRow = activeEdit
    ? (tableProps.table.query.data?.items.find((row) => row.id === activeEdit.row.id) ??
      activeEdit.row)
    : undefined;
  const isOutsideResults =
    activeEdit !== undefined &&
    !tableProps.table.query.data?.items.some((row) => row.id === activeEdit.row.id);
  const items =
    isOutsideResults && activeEdit
      ? [activeEdit.row, ...(tableProps.table.query.data?.items ?? [])]
      : tableProps.table.query.data?.items;
  const allowedColumnIds = new Set(
    [...getColumnLabels(tableProps.columns).values()]
      .filter((column) => column.isLeaf)
      .map((column) => column.id),
  );
  const columns = [
    ...tableProps.columns,
    {
      id: "tenon-editable-table-actions",
      header: t("form.editableTable.actions"),
      cell: EditableTableActions<Row, unknown>,
      size: 192,
      minSize: 192,
      maxSize: 240,
      enableHiding: false,
      enableResizing: false,
      enableSorting: false,
      meta: { label: t("form.editableTable.actions") },
    },
  ];
  const actions = {
    ...tableProps.actions,
    store: tableProps.actions?.store ?? feedbackStore,
    registerTable: (element: HTMLDivElement | null) => {
      group.current = element;
      tableProps.actions?.registerTable(element);
    },
    returnFocus: (id?: string, captured?: HTMLElement | null) =>
      tableProps.actions?.returnFocus(id, captured) ??
      (group.current ? focusEditableExit(group.current, id) : null),
  };
  return (
    <EditableTableContext.Provider
      value={{
        isSealed,
        edit,
        getEditState: (id) => {
          const row =
            tableProps.table.query.data?.items.find((item) => item.id === id) ??
            (activeEdit?.row.id === id ? activeEdit.row : undefined);
          return row ? (editable.getEditState?.(row) ?? { canEdit: true }) : { canEdit: false };
        },
      }}
    >
      <TableView<Definition, Pagination>
        {...tableProps}
        actions={actions}
        columns={columns}
        renderedItems={items}
        temporarilyVisibleColumnIds={
          activeEdit && revealed?.token === activeEdit.token ? revealed.ids : undefined
        }
        isColumnPreferenceLocked={activeEdit !== undefined || isSealed}
        renderDataRegion={(region) =>
          activeEdit && currentRow ? (
            <EditableTableSession
              key={activeEdit.generation}
              configuration={editable}
              row={activeEdit.row}
              currentRow={currentRow}
              token={activeEdit.token}
              isOutsideResults={isOutsideResults}
              allowedColumnIds={allowedColumnIds}
              label={tableProps.label}
              affects={affects}
              onEnd={onEnd}
              onOwner={onOwner}
              onColumns={onColumns}
              focusFrom={activeEdit.focusFrom}
            >
              {region}
            </EditableTableSession>
          ) : (
            region
          )
        }
      />
    </EditableTableContext.Provider>
  );
}
