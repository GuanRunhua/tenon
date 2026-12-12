import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useEffect } from "react";

import { LayoutError } from "#/components/errors/layout-error/layout-error.tsx";
import { AppLayout } from "#/components/layout/app-layout/app-layout.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { sweepTableSettings } from "#/components/tenon/tenon-table/utils/table-settings-storage.util.ts";
import { loadCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import { switchAndRememberLocale } from "#/lib/utils/locale.util.ts";
import { listDescendantRoutes } from "#/lib/utils/navigation.util.ts";
import { loadRouteNamespaces } from "#/lib/utils/route-namespaces.util.ts";

import { DialogProvider } from "./-components/dialog-provider/dialog-provider.tsx";
import { usePermissionSync } from "./-hooks/use-permission-sync.ts";
import { getAccountAbility } from "./-utils/account-ability.util.ts";
import { redirectFromMenuParent } from "./-utils/menu-parent-redirect.util.ts";
import { redirectLegacyDemo } from "./demo/-utils/legacy-demo.util.ts";

let hasSweptTableSettings = false;

export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: async ({ context, location, matches, preload }) => {
    const me = await loadCurrentAccount(context.queryClient);
    if (!me) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    }
    if (me.isPasswordSetupRequired) {
      throw redirect({ to: "/password-setup", search: { redirect: location.href } });
    }
    // A preload, such as a completed sign-in's, readies the page without restyling or translating
    // the page on screen; the account's look and language apply when the page opens.
    if (!preload) {
      applyAccountAppearance(me);
    }
    await loadRouteNamespaces(context.i18n, matches);
    if (!preload) {
      await switchAndRememberLocale(context.i18n, me.locale);
    }
    const ability = getAccountAbility(me.permissions);
    // The router is out of reach here, so the menu comes from this layout's own route objects.
    const routes = listDescendantRoutes(Route);
    redirectLegacyDemo(location.pathname, location.hash);
    const emptyMenuParentId = redirectFromMenuParent({ matches, routes, ability });
    return { me, ability, emptyMenuParentId };
  },
  // A 404 thrown from `beforeLoad` would leave this layout pending without its context, so the
  // loader throws it at the menu parent's own route, inside the layout. It runs on every
  // navigation, before the page commits, because the layout's match outlives its pages. The
  // parent-address regression test mirrors these options, so change both together.
  shouldReload: true,
  loader: {
    handler: ({ context }) => {
      if (context.emptyMenuParentId) {
        throw notFound({ routeId: context.emptyMenuParentId });
      }
    },
    staleReloadMode: "blocking",
  },
  component: AuthenticatedLayout,
  errorComponent: LayoutError,
});

// The tab owner survives a hidden bar on phones and the account's tabs preference.
function AuthenticatedLayout() {
  usePermissionSync();
  useEffect(() => {
    if (!hasSweptTableSettings) {
      hasSweptTableSettings = true;
      sweepTableSettings();
    }
  }, []);
  return (
    <PageTabsProvider>
      <DialogProvider>
        <AppLayout />
      </DialogProvider>
    </PageTabsProvider>
  );
}
