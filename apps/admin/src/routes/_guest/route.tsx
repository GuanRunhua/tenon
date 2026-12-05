import { createFileRoute } from "@tanstack/react-router";

import { LayoutError } from "#/components/errors/layout-error/layout-error.tsx";
import { GuestLayout } from "#/components/layout/guest-layout/guest-layout.tsx";
import { loadCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import {
  switchAndRememberLocale,
  readBrowserLocale,
  switchLocale,
} from "#/lib/utils/locale.util.ts";
import { loadRouteNamespaces } from "#/lib/utils/route-namespaces.util.ts";
import { localeSchema } from "@tenon/contracts";

// Child routes decide where a signed-in account goes, so this layout only loads it.
export const Route = createFileRoute("/_guest")({
  ssr: false,
  staticData: { ns: ["auth"] },
  beforeLoad: async ({ context, matches, preload }) => {
    const me = await loadCurrentAccount(context.queryClient);
    // A preload, such as a completed reset's, leaves the page on screen as it is.
    if (!preload) {
      applyAccountAppearance(me);
    }
    await loadRouteNamespaces(context.i18n, matches);
    if (preload) {
      return { me };
    }
    if (me && !me.isPasswordSetupRequired) {
      await switchAndRememberLocale(context.i18n, me.locale);
      return { me };
    }
    // Only a choice in the language selector, or a signed-in load, is remembered. Until setup
    // completes, a remembered choice wins over the account's language, which setup then saves.
    await switchLocale(
      context.i18n,
      readBrowserLocale() ?? me?.locale ?? localeSchema.parse(context.i18n.language),
    );
    return { me };
  },
  component: GuestLayout,
  errorComponent: LayoutError,
});
