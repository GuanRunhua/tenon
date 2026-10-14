import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";

import { AppearanceFeedback } from "#/components/appearance/appearance-feedback/appearance-feedback.tsx";
import { PageNotFound } from "#/components/errors/page-not-found/page-not-found.tsx";
import { RouteError } from "#/components/errors/route-error/route-error.tsx";
import { MessageViewport } from "#/components/layout/message-viewport/message-viewport.tsx";
import { Toaster } from "#/components/ui/toast.tsx";
import { getCachedAccount, removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { signOut } from "#/lib/apis/auth/sign-out.api.ts";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { routeTree } from "./route-tree.gen.ts";

// Router-local caches and recovery state keep independent browser roots isolated.
export function getRouter() {
  let sessionRecovery: Promise<void> | undefined;
  const queryClient = createQueryClient({
    onAuthError: (code) => {
      if (
        sessionRecovery ||
        (code === TENON_ERRORS.UNAUTHORIZED.code && !getCachedAccount(queryClient))
      ) {
        return;
      }
      sessionRecovery = (
        code === TENON_ERRORS.ACCOUNT_DISABLED.code ? endDisabledSession() : endExpiredSession()
      )
        .catch(() => {
          // The original request still owns its visible failure; a failed recovery can be attempted manually.
        })
        .finally(() => {
          sessionRecovery = undefined;
        });
    },
  });
  const i18n = createI18n();
  const router = createRouter({
    routeTree,
    context: { queryClient, i18n },
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: PageNotFound,
    scrollRestoration: true,
    // A tab visit creates a new history entry but resumes the same complete URL's scroll position.
    getScrollRestorationKey: (location) => location.href,
    // The signed-in app layout scrolls its `main`; an unseen URL still starts at the top.
    scrollToTopSelectors: [`[data-scroll-restoration-id="${MAIN_CONTENT_ID}"]`],
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <Toaster>
            {children}
            <AppearanceFeedback />
          </Toaster>
          <MessageViewport />
        </I18nextProvider>
      </QueryClientProvider>
    ),
  });

  // The layouts resolve a first unauthenticated visit; only an established session expires here.
  async function endExpiredSession() {
    removeCachedAccount(queryClient);
    await router.navigate({
      to: "/sign-in",
      search: { reason: "expired", redirect: router.state.location.href },
    });
  }

  // The API rejects a disabled account's session on every request; end it so sign-in loads as a guest.
  async function endDisabledSession() {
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
