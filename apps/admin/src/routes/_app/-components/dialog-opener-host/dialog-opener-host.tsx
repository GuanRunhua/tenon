import NiceModal from "@ebay/nice-modal-react";
import { Component, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { TenonOverlayInteractionContext } from "#/components/tenon/tenon-overlay-form/hooks/use-tenon-overlay-interaction.ts";
import type { TenonOverlayInteraction } from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";

// One accepted opening as its host drives it; the opener owns the ending and its settlement.
export type HostedDialogOpening = {
  // The business wrapper with its own props and setResult.
  render: () => ReactNode;
  // StrictMode rehearses an unmount and mounts the same host again; only a real unmount disposes.
  mount: () => void;
  unmount: () => void;
  // Freezes a closed ending and returns it, or nothing when another ending came first.
  close: () => object | undefined;
  // Records a technical failure unless another ending came first.
  fail: (error: unknown) => void;
  isRetired: () => boolean;
};

type OpeningBoundaryProps = { onError: (error: unknown) => void; children: ReactNode };
// A render failure ends the opening rather than reaching the page's error handling.
class OpeningBoundary extends Component<OpeningBoundaryProps, { hasFailed: boolean }> {
  state = { hasFailed: false };
  static getDerivedStateFromError() {
    return { hasFailed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}

// Hosts one interaction under its own NiceModal id: provides the overlay interaction, catches
// render failures and reports mount and unmount, so the opening settles only after disposal.
function DialogOpenerHostContent({ opening }: { opening: HostedDialogOpening }) {
  const modal = NiceModal.useModal();
  // The overlay finished its exit or failed to render: the host can go.
  const [isFinished, setIsFinished] = useState(false);
  useLayoutEffect(() => {
    opening.mount();
    return () => opening.unmount();
  }, [opening]);
  // Base UI ends the exit inside the commit that unmounts the popup, whose focus return still
  // belongs to this interaction, so removal waits for a later commit. That also keeps it after
  // NiceModal's own first-mount show, which would undo an earlier removal.
  useEffect(() => {
    if (isFinished) {
      modal.resolveHide();
      modal.remove();
    }
  }, [isFinished, modal]);
  const interaction = useMemo<TenonOverlayInteraction>(
    () => ({
      open: modal.visible,
      // A completed submission and a dismissal both end the opening as closed. The container's
      // close entries live in the open popup, so an accepted close always has an exit to finish.
      acceptClose: () => {
        const outcome = opening.close();
        if (outcome) {
          modal.resolve(outcome);
          void modal.hide();
        }
      },
      exitComplete: () => setIsFinished(true),
      isRetired: opening.isRetired,
    }),
    [modal, opening],
  );
  return (
    <TenonOverlayInteractionContext.Provider value={interaction}>
      <OpeningBoundary
        onError={(error) => {
          opening.fail(error);
          setIsFinished(true);
        }}
      >
        {opening.render()}
      </OpeningBoundary>
    </TenonOverlayInteractionContext.Provider>
  );
}

export const DialogOpenerHost = NiceModal.create(DialogOpenerHostContent);
