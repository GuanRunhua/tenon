import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import type { i18n } from "i18next";

import { RootDocument } from "#/components/layout/root-document/root-document.tsx";

import appCss from "#/styles.css?url";

// No route `head` sets a title: RootDocument renders the fallback and pages render DocumentTitle.
export const Route = createRootRouteWithContext<{ queryClient: QueryClient; i18n: i18n }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: Outlet,
  shellComponent: RootDocument,
});
