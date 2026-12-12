import type { FormAsyncValidateOrFn, FormValidateOrFn } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { ReactNode, SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { useTenonFormHasDraft } from "#/components/tenon/tenon-form/hooks/use-tenon-form-draft.ts";
import {
  TenonFormPresentedFailureContext,
  TenonFormStepContext,
  useTenonFormScope,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { runOwnedFormEvent } from "#/components/tenon/tenon-form/utils/owned-form-event.util.ts";
import {
  TableCellContentContext,
  TableEditedRowContext,
} from "#/components/tenon/tenon-table/components/table-cell-content/table-cell-content.tsx";
import {
  usePageGuardIsSealed,
  usePageGuardOwner,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import type { PageGuardTarget } from "#/lib/types/page-guard.types.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { registerPageGuardAcceptance } from "#/lib/utils/page-guard-navigation.util.ts";

import { EditableSessionContext } from "../../hooks/use-editable-table-context.ts";
import { useEditableTableForm } from "../../hooks/use-editable-table-form.ts";
import type {
  TenonEditableTableConfiguration,
  TenonEditableTableEditState,
} from "../../types/tenon-editable-table.types.ts";
import {
  findPendingEditableEntryField,
  focusEditableEntry,
  hasOwnLazyControlPlaceholder,
} from "../../utils/editable-focus.util.ts";
import { createEditableRowOwner } from "../../utils/editable-row-owner.util.ts";
import type { EditableRowOwner } from "../../utils/editable-row-owner.util.ts";

// Only this generation and its native Form region remount; the surrounding TableView stays put.
export function EditableTableSession<
  Row extends { id: string },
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
>({
  configuration,
  row,
  currentRow,
  token,
  isOutsideResults,
  children,
  label,
  affects,
  onEnd,
  onColumns,
  onOwner,
  focusFrom,
  allowedColumnIds,
}: {
  configuration: TenonEditableTableConfiguration<
    Row,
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
    Data
  >;
  row: Row;
  currentRow: Row;
  token: object;
  isOutsideResults: boolean;
  children: ReactNode;
  label: string;
  affects: (target: PageGuardTarget) => boolean;
  onEnd: (token: object, reason: "saved" | "cancel" | "transition") => void;
  onColumns: (token: object, ids: readonly string[]) => void;
  onOwner: (owner: EditableRowOwner) => () => void;
  focusFrom: Element | null;
  allowedColumnIds: ReadonlySet<string>;
}) {
  const { session, editors } = useEditableTableForm(configuration, row);
  const page = usePageGuardScope();
  const queryClient = useQueryClient();
  const formStore = session.form.store;
  const owner = useMemo(
    () => createEditableRowOwner({ store: formStore }, page, queryClient, token),
    [formStore, page, queryClient, token],
  );
  const allowedEditors = editors.filter((editor) => allowedColumnIds.has(editor.columnId));
  const editState = configuration.getEditState?.(currentRow) ?? { canEdit: true };
  useLayoutEffect(() =>
    owner.update({
      name: label,
      getEditState: () => configuration.getEditState?.(currentRow) ?? { canEdit: true },
      affects,
      end: (reason) => onEnd(token, reason),
    }),
  );
  useLayoutEffect(() => owner.mount(), [owner]);
  useLayoutEffect(() => onOwner(owner), [owner, onOwner]);
  useLayoutEffect(
    () =>
      onColumns(
        token,
        allowedEditors.map((editor) => editor.columnId),
      ),
    [onColumns, token, allowedEditors],
  );
  const formElement = useRef<HTMLFormElement>(null);
  return (
    <TenonFormPresentedFailureContext.Provider value={isUnconfirmedWrite}>
      <TenonForm
        form={session.form}
        ref={formElement}
        layout="vertical"
        className="flex min-h-0 flex-col"
        onSubmitCapture={(event) =>
          runOwnedFormEvent(event, undefined, () => {
            void owner.save();
          })
        }
        onResetCapture={(event) =>
          runOwnedFormEvent(event, undefined, () => {
            owner.reset();
          })
        }
        onKeyDown={(event) => {
          const target = event.target;
          if (
            event.key !== "Enter" ||
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229 ||
            !(target instanceof HTMLElement) ||
            !event.currentTarget.contains(target) ||
            target.closest(
              'textarea, button, [contenteditable="true"], [aria-multiline="true"], [aria-haspopup]',
            )
          ) {
            return;
          }
          event.preventDefault();
          void owner.save();
        }}
      >
        <SessionBody
          form={session.form}
          owner={owner}
          id={row.id}
          editors={allowedEditors}
          editState={editState}
          isOutsideResults={isOutsideResults}
          formElement={formElement}
          focusFrom={focusFrom}
        >
          {children}
        </SessionBody>
      </TenonForm>
    </TenonFormPresentedFailureContext.Provider>
  );
}

type SessionForm = Parameters<typeof createEditableRowOwner>[0];
type Editor = { columnId: string; name: string; render: () => ReactNode };

// Native scope and controls retain their own draft/error/focus owners inside the stable cell context.
function SessionBody({
  form,
  owner,
  id,
  editors,
  editState,
  isOutsideResults,
  formElement,
  focusFrom,
  children,
}: {
  form: SessionForm;
  owner: EditableRowOwner;
  id: string;
  editors: readonly Editor[];
  editState: TenonEditableTableEditState;
  isOutsideResults: boolean;
  formElement: { current: HTMLFormElement | null };
  focusFrom: Element | null;
  children: ReactNode;
}) {
  const scope = useTenonFormScope(form.store);
  const { t } = useTranslation(["common"]);
  const state = useStore(owner.store);
  const subscribe = useCallback(
    (listener: () => void) => {
      const subscription = form.store.subscribe(listener);
      return () => subscription.unsubscribe();
    },
    [form.store],
  );
  const getSnapshot = useCallback(() => form.store.get(), [form.store]);
  const native = useSyncExternalStore(subscribe, getSnapshot);
  const isSealed = usePageGuardIsSealed();
  const hasDraft = useTenonFormHasDraft(form.store);
  const isPending = state.pending || native.isSubmitting;
  const locked = isPending || isSealed || !editState.canEdit || editState.isDeleted === true;
  const feedback = useSelector(scope.serverFeedback, (current) =>
    current.formErrors.find(isUnconfirmedWrite),
  );
  const messageElement = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => owner.attach(scope), [owner, scope]);
  usePageGuardOwner(owner.guard);
  useLayoutEffect(
    () => registerPageGuardAcceptance(owner.guard, () => owner.end("transition")),
    [owner],
  );
  useEffect(() => {
    let observer: MutationObserver | undefined;
    let cleanupListeners: (() => void) | undefined;
    const canClaimEntryFocus = () =>
      owner.isActive() &&
      !owner.isPending() &&
      !document.querySelector(
        '[role="dialog"][data-open], [role="alertdialog"][data-open], [role="menu"][data-open]',
      );
    const frame = requestAnimationFrame(() => {
      const element = formElement.current;
      const active = document.activeElement;
      if (
        !element ||
        !canClaimEntryFocus() ||
        !(
          active === document.body ||
          active === focusFrom ||
          (active instanceof Node && element.contains(active))
        )
      ) {
        return;
      }
      const pendingField = findPendingEditableEntryField(element);
      focusEditableEntry(element);
      if (!pendingField || typeof MutationObserver === "undefined") {
        return;
      }
      // If the first editable field is still suspending on a lazy control, focus it once it mounts
      // as long as focus still belongs to this entry and the user has not moved away.
      const entryActive = document.activeElement;
      let userMovedFocus = false;
      const markUserMoved = () => {
        userMovedFocus = true;
      };
      cleanupListeners = () => {
        document.removeEventListener("pointerdown", markUserMoved, true);
        document.removeEventListener("keydown", markUserMoved, true);
      };
      document.addEventListener("pointerdown", markUserMoved, true);
      document.addEventListener("keydown", markUserMoved, true);
      observer = new MutationObserver(() => {
        if (hasOwnLazyControlPlaceholder(pendingField)) {
          return;
        }
        observer?.disconnect();
        cleanupListeners?.();
        if (!userMovedFocus && document.activeElement === entryActive && canClaimEntryFocus()) {
          focusEditableEntry(element);
        }
      });
      observer.observe(pendingField, { childList: true, subtree: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      cleanupListeners?.();
    };
  }, [owner, formElement, focusFrom]);
  useEffect(() => {
    if ((feedback || state.failure) && owner.isActive()) {
      messageElement.current
        ?.querySelector<HTMLElement>('[data-slot="alert"]')
        ?.focus({ preventScroll: true, focusVisible: true });
    }
  }, [feedback, state.failure, owner]);
  // DOM containment leaves business confirmation portals operable; owned popup controls also read canInteract.
  function ownsField(target: EventTarget | null) {
    return (
      target instanceof Element &&
      formElement.current?.contains(target) &&
      target.closest('[data-slot="editable-table-field"]')
    );
  }
  function block(event: SyntheticEvent) {
    if (!owner.canInteract() && ownsField(event.target)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  useEffect(() => {
    const element = formElement.current;
    function prevent(event: Event) {
      if (
        !owner.canInteract() &&
        event.target instanceof Element &&
        element?.contains(event.target) &&
        event.target.closest('[data-slot="editable-table-field"]')
      ) {
        event.preventDefault();
        if (event.type === "touchstart") {
          event.stopPropagation();
        }
      }
    }
    element?.addEventListener("beforeinput", prevent, true);
    element?.addEventListener("touchstart", prevent, { capture: true, passive: false });
    return () => {
      element?.removeEventListener("beforeinput", prevent, true);
      element?.removeEventListener("touchstart", prevent, true);
    };
  }, [owner, formElement]);
  const firstColumn = editors[0]?.columnId;
  const renderCell = ({
    rowId,
    columnId,
    children: display,
  }: {
    rowId: string;
    columnId: string;
    children: ReactNode;
  }) => {
    const editor = rowId === id ? editors.find((entry) => entry.columnId === columnId) : undefined;
    return editor ? (
      <div data-slot="editable-table-field">
        <p
          hidden={!isOutsideResults || columnId !== firstColumn}
          className="mb-2 text-xs text-muted-foreground"
        >
          {t("form.editableTable.outsideResults")}
        </p>
        {editor.render()}
      </div>
    ) : (
      display
    );
  };
  const interaction = {
    isActive: true,
    isLocked: locked,
    disablesWhenLocked: false,
    canInteract: owner.canInteract,
    ownsField: () => true,
  };
  let warning: string | undefined;
  if (editState.isDeleted) {
    warning = t("form.editableTable.deleted");
  } else if (!editState.canEdit) {
    warning = editState.reason ?? t("form.editableTable.unavailable");
  }
  return (
    <>
      <div ref={messageElement} className="px-4">
        <FormMessage tone="warning" message={warning} />
        <FormMessage
          tone="warning"
          error={feedback}
          message={feedback ? t("errors.writeUnconfirmed") : undefined}
          recovery={false}
          tabIndex={-1}
        />
        <FormMessage
          tone="error"
          error={state.failure?.error}
          message={state.failure ? getErrorMessage(state.failure.error, t) : undefined}
          recovery={false}
          tabIndex={-1}
        />
      </div>
      <EditableSessionContext.Provider
        value={{
          id,
          isPending,
          canSave: !locked && !editState.submitDisabled && (!native.isDefaultValue || hasDraft),
          canCancel: !isPending && !isSealed,
          cancel: owner.cancel,
        }}
      >
        <TenonFormStepContext.Provider value={interaction}>
          <TableCellContentContext.Provider value={renderCell}>
            <TableEditedRowContext.Provider value={id}>
              <div
                className="flex min-h-0 flex-col [&_td:has([data-slot=editable-table-field])]:align-top"
                onKeyDownCapture={(event) => {
                  if (event.key !== "Tab" && event.key !== "Escape") {
                    block(event);
                  }
                }}
                onPointerDownCapture={block}
                onMouseDownCapture={block}
                onClickCapture={block}
                onPasteCapture={block}
                onCutCapture={block}
                onDropCapture={block}
              >
                {children}
              </div>
            </TableEditedRowContext.Provider>
          </TableCellContentContext.Provider>
        </TenonFormStepContext.Provider>
      </EditableSessionContext.Provider>
    </>
  );
}
