import { useRouteContext, useRouter, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { PageTabsContext } from "#/hooks/use-page-tabs.ts";
import { createPageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import { getCommittedPage } from "#/lib/utils/tabs-router.util.ts";

type PageTabsSessionProps = { children: ReactNode };

// This owner is mounted above layout visibility: hiding the bar never stops route or session
// tracking. It creates the session's store, feeds it committed pages and rethrows its failures to
// the layout's error boundary; consumers subscribe to the store directly, so a tab change never
// re-renders the whole layout.
export function PageTabsSession({ children }: PageTabsSessionProps) {
  const router = useRouter();
  const { me } = useRouteContext({ from: "/_app" });
  const [{ store, attach }] = useState(() => createPageTabsStore(router, me.id));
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
  return <PageTabsContext value={store}>{children}</PageTabsContext>;
}
