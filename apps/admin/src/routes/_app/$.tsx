import { createFileRoute } from "@tanstack/react-router";

import { PageNotFound } from "#/components/errors/page-not-found/page-not-found.tsx";

// Unknown addresses under the app layout: `_app` sends a signed-out visit to sign-in first, and a
// signed-in one sees this page inside the app layout. Its breadcrumb title does not open a page tab.
export const Route = createFileRoute("/_app/$")({
  staticData: { title: "navigation.notFound", tab: false },
  component: PageNotFound,
});
