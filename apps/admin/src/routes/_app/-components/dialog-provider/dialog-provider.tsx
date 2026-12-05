import NiceModal from "@ebay/nice-modal-react";
import type { NiceModalAction, NiceModalStore } from "@ebay/nice-modal-react";
import { useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";

type DialogProviderProps = { children: ReactNode };

// An accepted route-level opening, as the provider hosting it sees it.
export type DialogOpeningEntry = {
  id: string;
  // Ends the opening unless its host has mounted; a mounted host ends through its own unmount.
  retire: () => void;
};
type DialogOpeningRegistry = Map<string, DialogOpeningEntry>;

const NO_IDS: readonly string[] = [];
// Business open functions are module-level and run from event handlers, so the mounted provider
// publishes its registry here, as NiceModal publishes its dispatch.
let activeRegistry: DialogOpeningRegistry | undefined;

// Registers one opening with the mounted provider and returns its removal. An opening without a
// provider could never be hosted, so it fails as a configuration error.
export function registerDialogOpening(entry: DialogOpeningEntry) {
  const registry = activeRegistry;
  if (!registry) {
    throw new Error("Route-level dialog openers need a mounted DialogProvider");
  }
  registry.set(entry.id, entry);
  return () => {
    registry.delete(entry.id);
  };
}

// A new page retires only modal state; the provider and application layout stay mounted.
export function DialogProvider({ children }: DialogProviderProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [owner, setOwner] = useState<{
    pathname: string;
    modals: NiceModalStore;
    // Modal ids the latest page change dropped; an opening among them whose host never mounted
    // never will. The router's store renders page changes synchronously, and React runs this
    // reset's effect before rendering the next one.
    dropped: readonly string[];
  }>({ pathname, modals: {}, dropped: NO_IDS });
  if (owner.pathname !== pathname) {
    // An updater, so a show that React replays beneath this reset is still recorded as dropped.
    setOwner((previous) =>
      previous.pathname === pathname
        ? previous
        : { pathname, modals: {}, dropped: Object.keys(previous.modals) },
    );
  }
  const [registry] = useState<DialogOpeningRegistry>(() => new Map());
  useLayoutEffect(() => {
    activeRegistry = registry;
    return () => {
      if (activeRegistry === registry) {
        activeRegistry = undefined;
      }
      // StrictMode attaches the same registry again at once; a real unmount retires every opening
      // whose host never mounted, and mounted hosts unmount with the provider.
      queueMicrotask(() => {
        if (activeRegistry !== registry) {
          for (const entry of registry.values()) {
            entry.retire();
          }
        }
      });
    };
  }, [registry]);
  // Openings the page change dropped before their host mounted end here; an opening the new page
  // starts while mounting was never dropped and stays.
  const { dropped } = owner;
  useEffect(() => {
    for (const id of dropped) {
      registry.get(id)?.retire();
    }
  }, [dropped, registry]);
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
