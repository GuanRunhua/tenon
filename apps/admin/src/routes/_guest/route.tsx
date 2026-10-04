import { createFileRoute } from "@tanstack/react-router";

import { LayoutError } from "#/components/errors/layout-error/layout-error.tsx";
import { GuestLayout } from "#/components/layout/guest-layout/guest-layout.tsx";
import { loadCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import { applyLocale, readBrowserLocale } from "#/lib/utils/locale.util.ts";
import { loadRouteNamespaces } from "#/lib/utils/route-namespaces.util.ts";
import { localeSchema } from "@tenon/contracts";

// Child routes decide where a signed-in account goes, so this layout only loads it.
export const Route = createFileRoute("/_guest")({
  ssr: false,
  staticData: { ns: ["auth"] },
  beforeLoad: async ({ context, matches }) => {
    const me = await loadCurrentAccount(context.queryClient);
    applyAccountAppearance(me);
    await loadRouteNamespaces(context.i18n, matches);
    await applyLocale(
      context.i18n,
      me?.locale ?? readBrowserLocale() ?? localeSchema.parse(context.i18n.language),
    );
    return { me };
  },
  component: GuestLayout,
  errorComponent: LayoutError,
});
