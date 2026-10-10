import NiceModal from "@ebay/nice-modal-react";
import type { NiceModalAction, NiceModalStore } from "@ebay/nice-modal-react";
import { useRouterState } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import type { ReactNode } from "react";

type DialogProviderProps = { children: ReactNode };

// A new page retires only modal state; the provider and application layout stay mounted.
export function DialogProvider({ children }: DialogProviderProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [owner, setOwner] = useState<{ pathname: string; modals: NiceModalStore }>({
    pathname,
    modals: {},
  });
  if (owner.pathname !== pathname) {
    setOwner({ pathname, modals: {} });
  }
  const dispatch = useCallback((action: NiceModalAction) => {
    setOwner((previous) => ({
      ...previous,
      modals: NiceModal.reducer(previous.modals, action),
    }));
  }, []);
  return (
    <NiceModal.Provider modals={owner.modals} dispatch={dispatch}>
      {children}
    </NiceModal.Provider>
  );
}
