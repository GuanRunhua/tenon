import NiceModal from "@ebay/nice-modal-react";
import { RiLoader4Line } from "@remixicon/react";
import { useEffect, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { Translation } from "react-i18next";
import { createStore } from "zustand/vanilla";

import { toast } from "#/components/ui/toast.tsx";
import { TOAST_LONG_TIMEOUT, TOAST_TIMEOUT } from "#/lib/constants/toast.constants.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { runWithCleanupAsync } from "#/lib/utils/cleanup.util.ts";
import { getErrorMessageKey, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import type { LocalizedText } from "@tenon/contracts/schemas";

import { UndoFailureTitle } from "../components/undo-failure-title/undo-failure-title.tsx";
import { WriteFeedback } from "../components/write-feedback/write-feedback.tsx";
import type { TableRowFeedbackState } from "../types/table-actions.types.ts";

export type TableAcknowledgement = {
  rowId?: string;
  message?: ReactNode;
  flashWhenVisible?: boolean;
  // Shows the message in a bottom-right toast that offers to reverse the write, instead of the
  // top-centre success message; a failed undo names the record by `name`, resolving a locale map
  // on render.
  undo?: {
    write: (idempotencyKey: string) => Promise<unknown>;
    success: ReactNode;
    name: string | LocalizedText;
  };
};
export type TableDialogProps<Props = object> = Props & {
  onAcknowledged?: (acknowledgement: TableAcknowledgement) => void;
  returnFocus?: () => HTMLElement | null;
};
// Toast labels follow the active language while their toast stays open.
const UNDO_LABEL = <Translation ns="common">{(t) => t("actions.undo")}</Translation>;
const RETRY_LABEL = <Translation ns="common">{(t) => t("navigation.retry")}</Translation>;
type TableActionsQuery = {
  data?: { items: readonly { id: string }[] };
  isSuccess: boolean;
  isPlaceholderData: boolean;
};

// One table owns presentation state; the returned facade and every operation retain their identities.
export function useTableActions({ query }: { query: TableActionsQuery }) {
  const [owner] = useState(() => {
    const store = createStore<TableRowFeedbackState>(() => ({
      flashRowId: undefined,
      busyRowId: undefined,
    }));
    let table: HTMLDivElement | null = null;
    let flashFrame: number | undefined;
    let focusFrame: number | undefined;
    let focusedTarget: { rowId?: string; element: HTMLElement } | undefined;
    let flashTimer: ReturnType<typeof setTimeout> | undefined;
    let pendingFlashId: string | undefined;
    let currentQuery = query;
    let isMounted = true;
    // Retry and Undo toasts belong to this list; they close with the list rather than offering a
    // dead button on another page.
    const actionToastIds = new Set<string>();
    // Refetch can remove a trigger; the named table remains the last usable focus target.
    function findFocus(rowId?: string, captured?: HTMLElement | null) {
      if (captured?.isConnected) {
        return captured;
      }
      const trigger = Array.from(
        table?.querySelectorAll<HTMLElement>("[data-row-action-id]") ?? [],
      ).find((element) => element.dataset.rowActionId === rowId);
      return trigger ?? table;
    }
    // Query commits and Base UI restoration can remove or replace the original target after ACK.
    function returnFocus(rowId?: string, captured?: HTMLElement | null) {
      if (!isMounted) {
        return null;
      }
      if (focusFrame !== undefined) {
        cancelAnimationFrame(focusFrame);
      }
      focusedTarget = undefined;
      focusFrame = requestAnimationFrame(() => {
        focusFrame = undefined;
        // A still-open or newer popup owns focus, including a StrictMode mount rehearsal.
        if (
          isMounted &&
          !document.querySelector(
            '[role="menu"][data-open], [role="dialog"][data-open], [role="alertdialog"][data-open]',
          )
        ) {
          const element = findFocus(rowId, captured);
          element?.focus({ preventScroll: true });
          if (element && document.activeElement === element) {
            focusedTarget = { rowId, element };
          }
        }
      });
      return findFocus(rowId, captured);
    }
    // Clearing before the next frame restarts the same row's CSS animation.
    function flash(rowId: string) {
      store.setState({ flashRowId: undefined });
      if (flashFrame !== undefined) {
        cancelAnimationFrame(flashFrame);
      }
      if (flashTimer !== undefined) {
        clearTimeout(flashTimer);
      }
      flashFrame = requestAnimationFrame(() => {
        flashFrame = undefined;
        store.setState({ flashRowId: rowId });
        flashTimer = setTimeout(() => {
          store.setState({ flashRowId: undefined });
          flashTimer = undefined;
        }, 1200);
      });
    }
    // Acknowledgement drives presentation only; the owning API already invalidated its lists.
    function onAcknowledged({
      rowId,
      message: text,
      flashWhenVisible,
      undo,
    }: TableAcknowledgement) {
      if (!isMounted) {
        return;
      }
      if (rowId) {
        if (flashWhenVisible) {
          pendingFlashId = rowId;
          updateQuery(currentQuery);
        } else {
          flash(rowId);
        }
      }
      if (undo) {
        offerUndo(rowId, text, undo);
      } else if (text) {
        message.success(text);
      }
    }
    // One toast owns one key, kept across manual retries. Every update names its timeout: Base UI
    // restarts its timer only then, while the countdown bar restarts on each update.
    function offerUndo(
      rowId: string | undefined,
      text: ReactNode,
      { write, success, name }: NonNullable<TableAcknowledgement["undo"]>,
    ) {
      const idempotencyKey = crypto.randomUUID();
      let isUndoing = false;
      // The pressed button, Undo or a later Retry, stays in place and busy until the answer.
      async function undo(label: ReactNode, toastElement: HTMLElement | null) {
        if (!isMounted || isUndoing) {
          return;
        }
        isUndoing = true;
        toast.update(id, {
          timeout: 0,
          actionProps: {
            "aria-busy": true,
            "aria-disabled": true,
            children: (
              <>
                <RiLoader4Line
                  aria-hidden="true"
                  className="animate-spin motion-reduce:animate-none"
                />
                {label}
              </>
            ),
          },
        });
        // A closed list closed its toast, which then ignores updates; acknowledgement and focus
        // check the owner themselves.
        try {
          await write(idempotencyKey);
          const buttonHadFocus = holdToastFocus(toastElement);
          // A retry after an unconfirmed attempt replaces that attempt's error.
          toast.update(id, {
            type: "success",
            title: success,
            description: undefined,
            timeout: TOAST_TIMEOUT,
            actionProps: undefined,
          });
          onAcknowledged({ rowId, flashWhenVisible: true });
          if (buttonHadFocus) {
            returnFocus(rowId);
          }
        } catch (error) {
          if (getErrorMessageKey(error, "write") === undefined) {
            toast.close(id);
            return;
          }
          const isUnconfirmed = isUnconfirmedWrite(error);
          // Retry replaces Undo in the same button, which keeps its focus.
          const buttonHadFocus = !isUnconfirmed && holdToastFocus(toastElement);
          toast.update(id, {
            type: "error",
            title: <UndoFailureTitle name={name} isUnconfirmed={isUnconfirmed} />,
            description: <WriteFeedback error={error} />,
            timeout: isUnconfirmed ? 0 : TOAST_LONG_TIMEOUT,
            actionProps: isUnconfirmed ? action(RETRY_LABEL) : undefined,
          });
          if (buttonHadFocus) {
            returnFocus(rowId);
          }
        } finally {
          isUndoing = false;
        }
      }
      // An answer removes the button; only a user still in this toast continues from the row, and
      // focus elsewhere, another toast included, stays put. Focus waits on the toast first: Base UI
      // misses the blur of a removed button, so its toast would stay expanded with the bar paused
      // while a later focus outside resumes its timer.
      function holdToastFocus(element: HTMLElement | null) {
        if (!element?.contains(document.activeElement)) {
          return false;
        }
        element.focus({ preventScroll: true });
        return true;
      }
      function action(label: ReactNode) {
        return {
          children: label,
          onClick: (event: MouseEvent<HTMLButtonElement>) =>
            void undo(label, event.currentTarget.closest<HTMLElement>('[data-slot="toast"]')),
        };
      }
      const id = toast.add({
        type: "success",
        title: text,
        timeout: TOAST_LONG_TIMEOUT,
        actionProps: action(UNDO_LABEL),
        onRemove: () => {
          actionToastIds.delete(id);
        },
      });
      actionToastIds.add(id);
    }
    // Query's DOM commit can remove a target after our frame; preserve focus only while still owned.
    function updateQuery(current: TableActionsQuery) {
      currentQuery = current;
      if (isMounted && focusedTarget && !focusedTarget.element.isConnected) {
        const { rowId } = focusedTarget;
        focusedTarget = undefined;
        if (document.activeElement === document.body) {
          returnFocus(rowId);
        }
      }
      // Deleted-email recovery waits for that address's real successful data.
      if (
        pendingFlashId &&
        current.isSuccess &&
        !current.isPlaceholderData &&
        current.data?.items.some((row) => row.id === pendingFlashId)
      ) {
        flash(pendingFlashId);
        pendingFlashId = undefined;
      }
    }
    // Capture the actual opening control before the popup takes focus; a row menu item stands
    // for its row's trigger.
    function buildTableDialogProps<Props extends object>(props: Props): TableDialogProps<Props> {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const captured = active?.closest("[role=menu]")
        ? (table?.querySelector<HTMLElement>("[data-row-action-id][aria-expanded=true]") ?? active)
        : active;
      const rowId = captured?.dataset.rowActionId;
      return { ...props, onAcknowledged, returnFocus: () => returnFocus(rowId, captured) };
    }
    const actions = {
      store,
      registerTable: (element: HTMLDivElement | null) => {
        table = element;
      },
      returnFocus,
      onAcknowledged,
      open<Props extends object>(
        Dialog: ReturnType<typeof NiceModal.create<TableDialogProps<Props>>>,
        props: Props,
      ) {
        return NiceModal.show(Dialog, buildTableDialogProps(props));
      },
      // Opens through a route-level opener with the same focus capture and acknowledgement, and
      // returns the opener's own outcome.
      openWith<Props extends object, Outcome>(
        opener: (props: TableDialogProps<Props>) => Outcome,
        props: Props,
      ) {
        return opener(buildTableDialogProps(props));
      },
      // A new run owns one key; only its unconfirmed toast can request a manual retry with that key.
      async run(
        rowId: string,
        write: (idempotencyKey: string) => Promise<unknown>,
        { success }: { success: ReactNode },
      ) {
        const idempotencyKey = crypto.randomUUID();
        // Recovery toasts belong to this mounted owner and share its synchronous write guard.
        async function attempt() {
          if (!isMounted || store.getState().busyRowId !== undefined) {
            return;
          }
          store.setState({ busyRowId: rowId });
          await runWithCleanupAsync(
            async () => {
              try {
                await write(idempotencyKey);
                onAcknowledged({ rowId, message: success });
              } catch (error) {
                if (isMounted && getErrorMessageKey(error, "write") !== undefined) {
                  const isUnconfirmed = isUnconfirmedWrite(error);
                  const id = toast.add({
                    type: "error",
                    description: <WriteFeedback error={error} />,
                    timeout: isUnconfirmed ? 0 : TOAST_LONG_TIMEOUT,
                    actionProps: isUnconfirmed
                      ? {
                          children: RETRY_LABEL,
                          onClick: () => {
                            if (!isMounted || store.getState().busyRowId !== undefined) {
                              return;
                            }
                            toast.close(id);
                            void attempt();
                          },
                        }
                      : undefined,
                    onRemove: () => {
                      actionToastIds.delete(id);
                    },
                  });
                  if (isUnconfirmed) {
                    actionToastIds.add(id);
                  }
                }
              }
            },
            () => {
              store.setState({ busyRowId: undefined });
              if (isMounted) {
                returnFocus(rowId);
              }
            },
          );
        }
        return attempt();
      },
    };
    return {
      actions,
      updateQuery,
      // StrictMode rehearses cleanup and mounts the same owner again.
      mount() {
        isMounted = true;
      },
      // Retire presentation work without aborting a transport request.
      dispose() {
        isMounted = false;
        focusedTarget = undefined;
        if (flashFrame !== undefined) {
          cancelAnimationFrame(flashFrame);
        }
        if (focusFrame !== undefined) {
          cancelAnimationFrame(focusFrame);
        }
        if (flashTimer !== undefined) {
          clearTimeout(flashTimer);
        }
        for (const id of actionToastIds) {
          toast.close(id);
        }
        actionToastIds.clear();
      },
    };
  });
  useEffect(() => {
    owner.mount();
    return () => owner.dispose();
  }, [owner]);
  useEffect(() => owner.updateQuery(query), [owner, query]);
  return owner.actions;
}
