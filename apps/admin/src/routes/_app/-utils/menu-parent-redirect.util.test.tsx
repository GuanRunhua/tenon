import { RiSettings3Line } from "@remixicon/react";
import type { AnyRoute } from "@tanstack/react-router";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { listDescendantRoutes } from "#/lib/utils/navigation.util.ts";
import type { NavRoute } from "#/lib/utils/navigation.util.ts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

import { redirectFromMenuParent } from "./menu-parent-redirect.util.ts";

// A menu route; only its place, order and permission matter here.
function createMenuRoute(parent: AnyRoute, path: string, order: number, permission?: Permission) {
  return createRoute({
    getParentRoute: () => parent,
    path,
    staticData: {
      title: "navigation.systemGroup",
      nav: { icon: RiSettings3Line, group: "system", order, permission },
    },
    component: () => (
      <section data-page={path}>
        <Outlet />
      </section>
    ),
  });
}

// An application layout wired the way `_app` is, over Settings > (Overview, user.read, behind a
// pathless layout), (Access > Roles, user.read), (Security > Keys); Reports > Summary (user.read);
// and Audit > (Overview), Logs, for an account without grants. A client router in memory history
// starts at `/` and then visits the address.
async function visit(path: string) {
  const root = createRootRoute();
  const app = createRoute({
    getParentRoute: () => root,
    id: "_app",
    beforeLoad: ({ matches }) => {
      const ability = defineAbilityFor([]);
      const routes: readonly NavRoute[] = listDescendantRoutes(app);
      return { ability, emptyMenuParentId: redirectFromMenuParent({ matches, routes, ability }) };
    },
    shouldReload: true,
    loader: {
      handler: ({ context }) => {
        if (context.emptyMenuParentId) {
          throw notFound({ routeId: context.emptyMenuParentId });
        }
      },
      staleReloadMode: "blocking",
    },
    component: () => (
      <main data-app-layout="">
        <Outlet />
      </main>
    ),
  });
  const settings = createMenuRoute(app, "settings", 0);
  const shell = createRoute({ getParentRoute: () => settings, id: "_shell" });
  const overview = createMenuRoute(shell, "/", 0, "user.read");
  const access = createMenuRoute(settings, "access", 1);
  const roles = createMenuRoute(access, "roles", 0, "user.read");
  const security = createMenuRoute(settings, "security", 2);
  const keys = createMenuRoute(security, "keys", 0);
  const reports = createMenuRoute(app, "reports", 1);
  const summary = createMenuRoute(reports, "summary", 0, "user.read");
  const audit = createMenuRoute(app, "audit", 2);
  const auditOverview = createMenuRoute(audit, "/", 0);
  const logs = createMenuRoute(audit, "logs", 1);
  const history = createMemoryHistory({ initialEntries: ["/", path], initialIndex: 1 });
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren([
        settings.addChildren([
          shell.addChildren([overview]),
          access.addChildren([roles]),
          security.addChildren([keys]),
        ]),
        reports.addChildren([summary]),
        audit.addChildren([auditOverview, logs]),
      ]),
    ]),
    history,
    defaultNotFoundComponent: () => <p data-not-found="" />,
    origin: "http://localhost",
    isServer: false,
  });
  await router.load();
  return { router, history };
}

it("replaces a menu parent's address with its first visible page, past a hidden overview and through nested parents", async () => {
  const { router, history } = await visit("/settings");

  expect(router.state.location.pathname).toBe("/settings/security/keys");
  expect(router.state.matches.at(-1)).toMatchObject({
    routeId: "/_app/settings/security/keys",
    status: "success",
  });
  // Replaced rather than pushed, so Back returns to where the visit started.
  expect(history.length).toBe(2);
  history.back();
  expect(history.location.pathname).toBe("/");
});

it("shows the 404 inside the app layout when the account sees none of a parent's pages", async () => {
  const opened = await visit("/reports");
  const { router } = await visit("/settings/security/keys");
  await router.navigate({ href: "/reports" });

  // Whether the parent's address is opened or reached from another page, the layout keeps its
  // context and only the parent's own route is not found, which also keeps it from opening a tab.
  for (const visited of [opened.router, router]) {
    expect(visited.state.location.pathname).toBe("/reports");
    expect(visited.state.matches.map(({ routeId, status }) => ({ routeId, status }))).toStrictEqual(
      [
        { routeId: "__root__", status: "success" },
        { routeId: "/_app", status: "success" },
        { routeId: "/_app/reports", status: "notFound" },
      ],
    );
    expect(visited.state.matches[1]?.context).toHaveProperty("ability");
    expect(renderToStaticMarkup(<RouterProvider router={visited} />)).toBe(
      '<main data-app-layout=""><p data-not-found=""></p></main>',
    );
  }
});

it("shows a visible overview at its parent's address", async () => {
  const { router, history } = await visit("/audit");

  expect(router.state.location.pathname).toBe("/audit");
  expect(router.state.matches.at(-1)).toMatchObject({ routeId: "/_app/audit/", status: "success" });
  expect(history.length).toBe(2);
});

it("leaves ordinary pages alone", async () => {
  const { router, history } = await visit("/settings/security/keys");

  expect(router.state.location.pathname).toBe("/settings/security/keys");
  expect(router.state.matches.at(-1)).toMatchObject({
    routeId: "/_app/settings/security/keys",
    status: "success",
  });
  expect(history.length).toBe(2);
  expect(renderToStaticMarkup(<RouterProvider router={router} />)).toBe(
    '<main data-app-layout=""><section data-page="settings"><section data-page="security"><section data-page="keys"></section></section></section></main>',
  );
});
