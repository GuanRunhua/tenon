import { createFileRoute, redirect } from "@tanstack/react-router";

import { LayoutError } from "#/components/errors/layout-error/layout-error.tsx";
import { AppLayout } from "#/components/layout/app-layout/app-layout.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { loadCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import { applyLocale } from "#/lib/utils/locale.util.ts";
import { loadRouteNamespaces } from "#/lib/utils/route-namespaces.util.ts";
import { defineAbilityFor } from "@tenon/contracts/permissions";

export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: async ({ context, location, matches }) => {
    const me = await loadCurrentAccount(context.queryClient);
    if (!me) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    }
    if (me.isPasswordSetupRequired) {
      throw redirect({ to: "/password-setup", search: { redirect: location.href } });
    }
    applyAccountAppearance(me);
    await loadRouteNamespaces(context.i18n, matches);
    await applyLocale(context.i18n, me.locale);
    return { me, ability: defineAbilityFor(me.permissions) };
  },
  component: AuthenticatedLayout,
  errorComponent: LayoutError,
});

// The tab owner survives a hidden bar on phones and the account's tabs preference.
function AuthenticatedLayout() {
  return (
    <PageTabsProvider>
      <AppLayout />
    </PageTabsProvider>
  );
}
