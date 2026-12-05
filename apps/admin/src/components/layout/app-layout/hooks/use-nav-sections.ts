import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";

import { buildNavigation } from "#/lib/utils/navigation.util.ts";

// The menu the account sees, shared by the sidebar and the breadcrumb. Revalidation replaces the
// derived ability; grants stay out of client stores.
export function useNavSections() {
  const router = useRouter();
  const ability = getRouteApi("/_app").useRouteContext({ select: (context) => context.ability });
  return useMemo(
    () => buildNavigation(Object.values(router.routesById), ability),
    [router, ability],
  );
}
