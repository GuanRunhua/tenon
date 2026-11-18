import { hashKey, QueryClientProvider } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";

import { AppearanceFeedback } from "#/components/appearance/appearance-feedback/appearance-feedback.tsx";
import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { PageNotFound } from "#/components/errors/page-not-found/page-not-found.tsx";
import { RouteError } from "#/components/errors/route-error/route-error.tsx";
import { MessageViewport } from "#/components/layout/message-viewport/message-viewport.tsx";
import { Toaster } from "#/components/ui/toast.tsx";
import { getCachedAccount, leaveSession } from "#/lib/apis/account/me.api.ts";
import { loadSession } from "#/lib/apis/auth/get-session.api.ts";
import { signOut } from "#/lib/apis/auth/sign-out.api.ts";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { initializePreferences } from "#/lib/instances/appearance.instance.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { routeTree } from "./route-tree.gen.ts";

// Admin never shows a page restored from the back/forward cache: one restored after a session ended
// would show that session's data. The signed-out document no longer holds the account, so no cache
// check can tell, and every restored page loads again.
function reloadRestoredPage(event: PageTransitionEvent) {
  if (event.persisted) {
    window.location.reload();
  }
}

// Router-local caches and recovery state keep independent browser roots isolated.
export function getRouter() {
  initializePreferences();
  // The same function registers once per document, however many routers it creates.
  if (typeof window !== "undefined") {
    window.addEventListener("pageshow", reloadRestoredPage);
  }
  let sessionRecovery: Promise<void> | undefined;
  // Queries that failed while one recovery verifies the session; a live session refetches them.
  let failedQueryKeys: QueryKey[] = [];
  const queryClient = createQueryClient({
    onAuthError: (code, queryKey) => {
      if (code === TENON_ERRORS.UNAUTHORIZED.code && !getCachedAccount(queryClient)) {
        return;
      }
      if (queryKey) {
        failedQueryKeys.push(queryKey);
      }
      sessionRecovery ??= recoverSession(
        code === TENON_ERRORS.ACCOUNT_DISABLED.code ? endDisabledSession : endExpiredSession,
      ).catch(() => {
        // The original request still owns its visible failure; a failed recovery can be attempted manually.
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
          <PreferenceConfigProvider>
            <Toaster>
              {children}
              <AppearanceFeedback />
            </Toaster>
            <MessageViewport />
          </PreferenceConfigProvider>
        </I18nextProvider>
      </QueryClientProvider>
    ),
  });

  // A reply sent with an older cookie, such as one begun before password rotation, must not end the
  // current session: only a session native Auth no longer finds ends. A failed check keeps it.
  // Queries failing while it runs, including during its refetches, join it; each key refetches at
  // most once, so a server that keeps rejecting a request cannot start a verification loop.
  async function recoverSession(endSession: () => Promise<void>) {
    try {
      if (!(await loadSession())) {
        await endSession();
        return;
      }
      const refetched = new Set<string>();
      for (;;) {
        // The first sighting of a key claims its one refetch in this recovery.
        const batch = failedQueryKeys.filter((queryKey) => {
          const hash = hashKey(queryKey);
          if (refetched.has(hash)) {
            return false;
          }
          refetched.add(hash);
          return true;
        });
        failedQueryKeys = [];
        if (batch.length === 0) {
          return;
        }
        // Active queries refetch; an inactive one is marked invalid and follows its own rules.
        await Promise.all(
          batch.map((queryKey) => queryClient.invalidateQueries({ queryKey, exact: true })),
        );
      }
    } finally {
      // Released in the same step as the last check, so a later failure starts a new recovery.
      sessionRecovery = undefined;
      failedQueryKeys = [];
    }
  }

  // The layouts resolve a first unauthenticated visit; only an established session expires here.
  async function endExpiredSession() {
    const { href } = router.buildLocation({
      to: "/sign-in",
      search: { reason: "expired", redirect: router.state.location.href },
    });
    leaveSession(queryClient, href);
  }

  // The API rejects a disabled account's session on every request; end it so sign-in loads as a guest.
  async function endDisabledSession() {
    await signOut();
    const { href } = router.buildLocation({ to: "/sign-in", search: { reason: "disabled" } });
    leaveSession(queryClient, href);
  }

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
