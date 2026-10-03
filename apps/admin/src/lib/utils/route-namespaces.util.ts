import type { StaticDataRouteOption } from "@tanstack/react-router";
import type { i18n } from "i18next";

// The layouts call this before their pages render, with every matched route, so a page finds the
// namespaces that it or any route above it declares in `staticData.ns`.
export async function loadRouteNamespaces(
  i18n: i18n,
  matches: readonly { staticData: StaticDataRouteOption }[],
) {
  const namespaces = [...new Set(matches.flatMap((match) => match.staticData.ns ?? []))];
  await i18n.loadNamespaces(namespaces);
  // i18next resolves even when a file fails, so check the store: a page must not render raw keys.
  const missing = namespaces.filter(
    (namespace) => !i18n.hasResourceBundle(i18n.language, namespace),
  );
  if (missing.length > 0) {
    throw new Error(`Missing ${i18n.language} translations: ${missing.join(", ")}`);
  }
}
