import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import type { PageGuardApproval } from "#/lib/factories/page-guard-scope.factory.ts";
import { createPageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";
import type { PageGuardLocation, PageGuardTarget } from "#/lib/types/page-guard.types.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import {
  claimPageGuardNavigation,
  finishPageGuardNavigation,
  isPageGuardNavigationCurrent,
  notifyPageGuardAcceptance,
} from "#/lib/utils/page-guard-navigation.util.ts";

type Decision = { resolve: (accepted: boolean) => void };

// The session's bridge survives the keyed page outlet and owns one native blocker and prompt.
export function PageGuardProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const tabs = usePageTabsStore();
  const { t } = useTranslation(["common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  // Child refs attach first; enter on Keep editing before the modal hides its outside opener.
  const enterOnKeepEditing = useCallback((element: HTMLDivElement | null) => {
    if (element) {
      cancel.current?.focus({ preventScroll: true });
    }
  }, []);
  const [decision, setDecision] = useState<Decision>();
  const [scope] = useState(() =>
    createPageGuardScope(
      (_names, signal) =>
        new Promise<boolean>((resolve) => {
          // Retirement closes only its own confirmation, including a superseded navigation.
          function settle(accepted: boolean) {
            signal.removeEventListener("abort", abort);
            setDecision((current) => (current === next ? undefined : current));
            resolve(accepted);
          }
          function abort() {
            settle(false);
          }
          const next = { resolve: settle };
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted) {
            abort();
          } else {
            setDecision(next);
          }
        }),
    ),
  );
  const policyFailure = useStore(scope.store, (state) => state.policyFailure);

  // The shown tab's stored drafts, such as a settings section's left for another section, join a
  // Refresh decision as one owner, so Refresh asks once for them and the live forms; the accepted
  // refresh drops them as it remounts the page.
  useLayoutEffect(
    () =>
      scope.register({
        read: () => {
          const { revision, hasStoredDraft } = tabs.getState().getShownDraftState();
          return {
            session: tabs,
            revision,
            interactionRevision: 0,
            isDirty: hasStoredDraft,
            isPending: false,
          };
        },
        discard: () => tabs.getState().dropShownDrafts(),
        affects: (target) => target.kind === "refresh",
      }),
    [scope, tabs],
  );

  useEffect(() => {
    if (policyFailure !== undefined) {
      const text = getErrorMessage(policyFailure, t);
      if (text) {
        message.error(text);
      }
    }
  }, [policyFailure, t]);

  useEffect(() => {
    let generation = 0;
    let navigationApproval:
      | {
          approval: PageGuardApproval;
          fromHref: string;
          toHref: string;
          target: PageGuardTarget;
        }
      | undefined;
    let refreshApproval: PageGuardApproval | undefined;
    let acceptedNavigation: PageGuardApproval | undefined;

    // Match the installed useBlocker adapter: parse paths and raw search through Router itself.
    function getLocation(location: typeof router.history.location): PageGuardLocation {
      const parsed = router.parseLocation(location);
      const [, , route] = router.getMatchedRoutes(parsed.pathname);
      return {
        href: location.href,
        pathname: parsed.pathname,
        routeId: route?.id ?? "__notFound__",
        search: router.options.parseSearch(location.search),
      };
    }

    const unblock = router.history.block({
      // Drafts kept with page tabs live in memory, so a reload or unload loses them too.
      enableBeforeUnload: () => scope.hasProtection() || tabs.getState().hasDrafts(),
      blockerFn: async ({ currentLocation, nextLocation }) => {
        const request = ++generation;
        if (navigationApproval) {
          finishPageGuardNavigation(navigationApproval.target, false);
        }
        navigationApproval = undefined;
        const target: PageGuardTarget = {
          kind: "navigation",
          current: getLocation(currentLocation),
          next: getLocation(nextLocation),
        };
        claimPageGuardNavigation(router, target);
        // Page tabs decide whether this departure keeps retainable input with the shown tab.
        const departure = tabs.getState().getDeparture(target, nextLocation.state.tabNavigationId);
        const approval = await scope.prepare(undefined, target, departure);
        if (request !== generation || !approval || !isPageGuardNavigationCurrent(target)) {
          if (approval) {
            scope.finish(approval);
          }
          finishPageGuardNavigation(target, false);
          return true;
        }
        navigationApproval = {
          approval,
          fromHref: currentLocation.href,
          toHref: nextLocation.href,
          target,
        };
        return false;
      },
    });
    const unregisterRefresh = tabs.getState().registerRefreshGuard({
      confirm: async () => {
        generation++;
        if (navigationApproval) {
          finishPageGuardNavigation(navigationApproval.target, false);
        }
        navigationApproval = undefined;
        refreshApproval = await scope.prepare(undefined, { kind: "refresh" });
        return refreshApproval !== undefined;
      },
      isCurrent: () => refreshApproval !== undefined && scope.isCurrent(refreshApproval),
      accept: () => refreshApproval !== undefined && scope.accept(refreshApproval),
      release: () => {
        const approval = refreshApproval;
        refreshApproval = undefined;
        if (approval) {
          scope.finish(approval);
        }
      },
    });
    const unsubscribe = router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
      const pending = navigationApproval;
      navigationApproval = undefined;
      if (!pending) {
        return;
      }
      if (pending.fromHref === fromLocation?.href && pending.toHref === toLocation.href) {
        if (isPageGuardNavigationCurrent(pending.target) && scope.commit(pending.approval)) {
          notifyPageGuardAcceptance(pending.approval.entries.map((entry) => entry.owner));
          finishPageGuardNavigation(pending.target, true);
          acceptedNavigation = pending.approval;
        }
      } else {
        scope.retire();
      }
      finishPageGuardNavigation(pending.target, false);
    });
    // The seal blocks every other guarded navigation, so the next resolution settles the accepted one,
    // including a redirect or blocker-bypassing successor that resolves under another href.
    const resolved = router.subscribe("onResolved", () => {
      const accepted = acceptedNavigation;
      if (accepted) {
        acceptedNavigation = undefined;
        scope.finish(accepted);
      }
    });
    return () => {
      generation++;
      unblock();
      unregisterRefresh();
      unsubscribe();
      resolved();
      if (navigationApproval) {
        finishPageGuardNavigation(navigationApproval.target, false);
      }
      navigationApproval = undefined;
      if (acceptedNavigation) {
        scope.finish(acceptedNavigation);
      }
      if (refreshApproval) {
        scope.finish(refreshApproval);
      }
      scope.retire();
    };
  }, [scope, tabs, router]);

  return (
    <PageGuardContext value={scope}>
      {children}
      <AlertDialog
        open={decision !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            decision?.resolve(false);
          }
        }}
      >
        <AlertDialogContent
          render={<div ref={enterOnKeepEditing} tabIndex={-1} />}
          initialFocus={cancel}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discard.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discard.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" ref={cancel} onClick={() => decision?.resolve(false)}>
              {t("actions.keepEditing")}
            </Button>
            <Button variant="destructive" onClick={() => decision?.resolve(true)}>
              {t("actions.discard")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageGuardContext>
  );
}
