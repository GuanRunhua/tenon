import NiceModal, { unregister as unregisterModal } from "@ebay/nice-modal-react";
import type { ReactNode } from "react";

import { DialogOpenerHost } from "#/routes/_app/-components/dialog-opener-host/dialog-opener-host.tsx";
import type { HostedDialogOpening } from "#/routes/_app/-components/dialog-opener-host/dialog-opener-host.tsx";
import { acceptDialogOpening } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";

// What an opener gives its business wrapper besides the wrapper's own props.
export type DialogOpenerProps<Result = undefined> = {
  // Records the opening's result; callable any time, the last call before the ending wins.
  setResult: (result: Result) => void;
};

// How an opening ended, reported once its UI is disposed: closed by the overlay, or interrupted
// by a page change or the provider unmounting. The result is the last one set before the ending.
export type DialogOpeningOutcome<Result> = {
  reason: "closed" | "interrupted";
  result: Result | undefined;
};

// A wrapper's own props, which its open function takes, and the result type its setResult records.
type OwnPropsOf<Props> = Omit<Props, keyof DialogOpenerProps>;
type ResultOf<Props> = Props extends DialogOpenerProps<infer Result> ? Result : undefined;

type Ending<Result> =
  | { isFailure: false; outcome: DialogOpeningOutcome<Result> }
  | { isFailure: true; error: unknown };

// NiceModal indexes mounted wrappers and callbacks by id, so every interaction gets its own.
let lastOpeningId = 0;

// Creates the open function of one dialog type. Each call opens one interaction of the business
// wrapper and resolves its outcome after the UI is disposed, or null while this type is busy;
// technical failures, including render failures, reject after cleanup.
export function createDialogOpener<Props extends object>(
  // Inferred from the wrapper's own signature, and also checked against the props the opener
  // renders it with: its own props plus setResult.
  Wrapper: ((props: Props) => ReactNode) &
    ((props: OwnPropsOf<Props> & DialogOpenerProps<ResultOf<Props>>) => ReactNode),
) {
  type Result = ResultOf<Props>;
  const Business: (props: OwnPropsOf<Props> & DialogOpenerProps<Result>) => ReactNode = Wrapper;
  // Held synchronously from the call until disposal.
  let isBusy = false;
  return function openDialog(
    props: OwnPropsOf<Props>,
  ): Promise<DialogOpeningOutcome<Result> | null> {
    // Another open neither queues nor replaces the current interaction's arguments.
    if (isBusy) {
      return Promise.resolve(null);
    }
    isBusy = true;
    return new Promise((resolve, reject) => {
      lastOpeningId += 1;
      const id = `dialog-opening-${lastOpeningId}`;
      let result: Result | undefined;
      let ending: Ending<Result> | undefined;
      let hasMounted = false;
      let isMounted = false;
      let isRetired = false;
      let isDisposed = false;
      let removeEntry: (() => void) | undefined;
      // The ending snapshots the result, so later calls no longer reach the outcome.
      function setResult(next: Result) {
        result = next;
      }
      // Runs once the UI is gone: the first ending stands, or the opening was interrupted. Every
      // NiceModal trace goes first, then the outcome settles and the dialog type is free again.
      function dispose() {
        if (isDisposed) {
          return;
        }
        isDisposed = true;
        isRetired = true;
        ending ??= { isFailure: false, outcome: { reason: "interrupted", result } };
        NiceModal.remove(id);
        unregisterModal(id);
        removeEntry?.();
        if (ending.isFailure) {
          reject(ending.error);
        } else {
          resolve(ending.outcome);
        }
        isBusy = false;
      }
      const opening: HostedDialogOpening = {
        render: () => <Business {...props} setResult={setResult} />,
        mount() {
          hasMounted = true;
          isMounted = true;
          isRetired = false;
        },
        unmount() {
          isMounted = false;
          // Retired before the popup's focus manager computes its return element.
          isRetired = true;
          queueMicrotask(() => {
            if (!isMounted) {
              dispose();
            }
          });
        },
        close() {
          if (ending) {
            return undefined;
          }
          const outcome: DialogOpeningOutcome<Result> = { reason: "closed", result };
          ending = { isFailure: false, outcome };
          return outcome;
        },
        fail(error) {
          ending ??= { isFailure: true, error };
        },
        isRetired: () => isRetired,
      };
      try {
        // An opening the page change drops before its host mounts ends here.
        removeEntry = acceptDialogOpening({
          id,
          retire: () => {
            if (!hasMounted) {
              dispose();
            }
          },
        });
        NiceModal.register(id, DialogOpenerHost);
        void NiceModal.show(id, { opening });
      } catch (error) {
        removeEntry?.();
        unregisterModal(id);
        isBusy = false;
        reject(error);
      }
    });
  };
}
