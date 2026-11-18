import NiceModal from "@ebay/nice-modal-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Translation } from "react-i18next";
import { createStore } from "zustand/vanilla";

import { toast } from "#/components/ui/toast.tsx";
import { message } from "#/lib/instances/message.instance.ts";
import { runWithCleanupAsync } from "#/lib/utils/cleanup.util.ts";
import { getErrorMessageKey, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

import { WriteFeedback } from "../components/write-feedback/write-feedback.tsx";
import type { TableRowFeedbackState } from "../types/table-actions.types.ts";

export type TableAcknowledgement = {
  rowId?: string;
  message?: ReactNode;
  flashWhenVisible?: boolean;
};
export type TableDialogProps<Props = object> = Props & {
  onAcknowledged?: (acknowledgement: TableAcknowledgement) => void;
  returnFocus?: () => HTMLElement | null;
};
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
    // A Retry toast belongs to this list; it closes with the list rather than offering a dead
    // button on another page.
    const retryToastIds = new Set<string>();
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
    function onAcknowledged({ rowId, message: text, flashWhenVisible }: TableAcknowledgement) {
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
      if (text) {
        message.success(text);
      }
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
                    timeout: isUnconfirmed ? 0 : 8000,
                    actionProps: isUnconfirmed
                      ? {
                          children: (
                            <Translation ns="common">{(t) => t("navigation.retry")}</Translation>
                          ),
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
                      retryToastIds.delete(id);
                    },
                  });
                  if (isUnconfirmed) {
                    retryToastIds.add(id);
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
        for (const id of retryToastIds) {
          toast.close(id);
        }
        retryToastIds.clear();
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
export type TableActions = ReturnType<typeof useTableActions>;
