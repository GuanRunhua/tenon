import { createContext, useContext, useLayoutEffect } from "react";
import { useStore } from "zustand";

import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { PageGuardOwner, PageGuardPolicy } from "#/lib/types/page-guard.types.ts";

export const PageGuardContext = createContext<PageGuardScope | undefined>(undefined);

// Every protected owner on the rendered page shares the central native blocker.
export function usePageGuardScope(): PageGuardScope {
  const scope = useContext(PageGuardContext);
  if (!scope) {
    throw new Error("Page protection requires PageGuardProvider inside PageTabsProvider");
  }
  return scope;
}

// Subscribe to the seal without rerendering the surrounding layout for draft edits.
export function usePageGuardIsSealed(): boolean {
  return useStore(usePageGuardScope().store, (state) => state.isSealed);
}

// The stable owner reads live native state; cleanup removes only that registration.
export function usePageGuardOwner(owner: PageGuardOwner): void {
  const scope = usePageGuardScope();
  useLayoutEffect(() => scope.register(owner), [scope, owner]);
}

// Async departure decisions participate here rather than adding independent native blockers.
export function usePageGuardPolicy(policy: PageGuardPolicy): void {
  const scope = usePageGuardScope();
  useLayoutEffect(() => scope.registerPolicy(policy), [scope, policy]);
}
