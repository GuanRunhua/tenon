import { useMatch, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

import type { PageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import { getCommittedPage } from "#/lib/utils/tabs-router.util.ts";

type TabTitleReportProps = { store: PageTabsStore; title: string };

// Names the signed-in page's tab after its title. A report made before the page's navigation
// commits is rejected, so it repeats once the commit lands.
export function TabTitleReport({ store, title }: TabTitleReportProps) {
  const path = useMatch({ strict: false, select: (match) => match.pathname });
  const committedPath = useRouterState({ select: (state) => getCommittedPage(state)?.tab.path });
  useEffect(() => {
    store.getState().reportTitle(path, title);
  }, [committedPath, path, store, title]);
  return null;
}
