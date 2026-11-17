import { RiMailSettingsLine } from "@remixicon/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { defineAbilityFor } from "@tenon/contracts/permissions";

import { useBreadcrumbCrumbs } from "./use-breadcrumb-crumbs.ts";

function Crumbs() {
  return useBreadcrumbCrumbs()
    .map(
      (crumb) =>
        `${crumb.title}@${crumb.pathname}${crumb.isPage ? "*" : ""}${crumb.nav ? `#${crumb.nav.group}` : ""}`,
    )
    .join(" | ");
}

// Renders the crumbs at an address under a signed-in `_app` layout holding these routes.
async function renderCrumbsAt(href: string, routes: (parent: AnyRoute) => AnyRoute[]) {
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({ ability: defineAbilityFor([]) }),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren(routes(app))]),
    history: createMemoryHistory({ initialEntries: [href] }),
  });
  await router.load();
  return renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <Crumbs />
    </RouterContextProvider>,
  );
}

// A titled layout whose index page has the same title, as the email templates list is, and a
// detail page beside it.
function templatesRoutes(app: AnyRoute) {
  const templates = createRoute({
    getParentRoute: () => app,
    path: "system/email-templates",
    staticData: {
      title: "navigation.emailTemplates",
      nav: { icon: RiMailSettingsLine, group: "system", order: 3 },
    },
  });
  return [
    templates.addChildren([
      createRoute({
        getParentRoute: () => templates,
        path: "/",
        staticData: { title: "navigation.emailTemplates" },
      }),
      createRoute({
        getParentRoute: () => templates,
        path: "$templateKey",
        staticData: { title: "navigation.emailTemplate" },
      }),
    ]),
  ];
}

it("shows a layout and its index page at the same address as one crumb under the layout's menu item", async () => {
  await expect(renderCrumbsAt("/system/email-templates", templatesRoutes)).resolves.toBe(
    "navigation.emailTemplates@/system/email-templates/*#system",
  );
});

it("keeps every crumb of a page below its layout", async () => {
  await expect(
    renderCrumbsAt("/system/email-templates/user.welcome", templatesRoutes),
  ).resolves.toBe(
    "navigation.emailTemplates@/system/email-templates#system | navigation.emailTemplate@/system/email-templates/user.welcome*",
  );
  const nested = await renderCrumbsAt("/system/users/42", (app) => {
    const users = createRoute({
      getParentRoute: () => app,
      path: "system/users",
      staticData: { title: "navigation.users" },
    });
    return [
      users.addChildren([
        createRoute({
          getParentRoute: () => users,
          path: "$id",
          staticData: { title: "navigation.detailTemplate" },
        }),
      ]),
    ];
  });
  expect(nested).toBe(
    "navigation.users@/system/users | navigation.detailTemplate@/system/users/42*",
  );
});
