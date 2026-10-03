import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";

import { PageNotFound } from "#/components/errors/page-not-found/page-not-found.tsx";
import { RouteError } from "#/components/errors/route-error/route-error.tsx";
import { getCachedAccount, removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { signOut } from "#/lib/apis/auth/sign-out.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";

import { routeTree } from "./route-tree.gen.ts";

export function getRouter() {
  const queryClient = createQueryClient({
    onAuthError: (code) =>
      void (code === "ACCOUNT_DISABLED" ? endDisabledSession() : endExpiredSession()),
  });
  const i18n = createI18n();
  const router = createRouter({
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

  async function endExpiredSession() {
    // The layouts resolve a 401 without a cached account to a guest; only a signed-in session expires.
    if (!getCachedAccount(queryClient)) {
      return;
    }
    removeCachedAccount(queryClient);
    await router.navigate({
      to: "/sign-in",
      search: { reason: "expired", redirect: router.state.location.href },
    });
  }

  async function endDisabledSession() {
    // The API rejects a disabled account's session on every request; end it so sign-in loads as a guest.
    await signOut();
    removeCachedAccount(queryClient);
    await router.navigate({ to: "/sign-in", search: { reason: "disabled" } });
  }

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
