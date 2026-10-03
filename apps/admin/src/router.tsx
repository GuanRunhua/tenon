import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";

import { PageNotFound } from "#/components/page-not-found.tsx";
import { RouteError } from "#/components/route-error.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";

import { routeTree } from "./route-tree.gen.ts";

export function getRouter() {
  const queryClient = createQueryClient();
  const i18n = createI18n();
  return createRouter({
    routeTree,
    context: { queryClient, i18n },
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: PageNotFound,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
      </QueryClientProvider>
    ),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
