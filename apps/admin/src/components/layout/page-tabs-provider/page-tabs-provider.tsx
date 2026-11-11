import { useRouteContext, useRouter, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { PageGuardProvider } from "#/components/layout/page-guard-provider/page-guard-provider.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { PageTabsContext } from "#/hooks/use-page-tabs.ts";
import { createPageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import { getCommittedPage } from "#/lib/utils/tabs-router.util.ts";

import { TabsPrompt } from "./components/tabs-prompt/tabs-prompt.tsx";

type PageTabsProviderProps = { children: ReactNode };

// One layout mount is one signed-in session: a session ends with a full page load and sign-in mounts
// the layout afresh, so its store is created once and never replaced. This owner is mounted above
// layout visibility, so hiding the bar never stops route tracking. It feeds the store committed
// pages and rethrows its failures to the layout's error boundary; consumers subscribe to the store
// directly, so a tab change never re-renders the whole layout. It also presents the store's own
// confirmations, such as closing tabs that hold unsaved input.
export function PageTabsProvider({ children }: PageTabsProviderProps) {
  const router = useRouter();
  const config = useTenonConfig();
  const accountId = useRouteContext({ from: "/_app", select: (context) => context.me.id });
  const [{ store, attach }] = useState(() =>
    createPageTabsStore(router, accountId, config.layout.isTabRestorationEnabled),
  );
  const committed = useRouterState({ select: getCommittedPage, structuralSharing: true });
  const committedPath = committed?.tab.path;
  const committedHref = committed?.tab.href;
  const error = useStore(store, (state) => state.error);

  useEffect(attach, [attach]);

  useEffect(() => {
    if (committedPath !== undefined && committedHref !== undefined) {
      store.getState().openTab({ path: committedPath, href: committedHref });
    }
  }, [committedHref, committedPath, store]);

  if (error !== undefined) {
    throw error;
  }
  return (
    <PageTabsContext value={store}>
      <PageGuardProvider>{children}</PageGuardProvider>
      <TabsPrompt />
    </PageTabsContext>
  );
}
