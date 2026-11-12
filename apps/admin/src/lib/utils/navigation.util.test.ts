import { RiHome5Line, RiSettings3Line, RiShieldUserLine, RiTeamLine } from "@remixicon/react";
import type { AnyRoute } from "@tanstack/react-router";
import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vite-plus/test";

import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

import {
  buildNavigation,
  findMenuParentPage,
  findNavItem,
  listDescendantRoutes,
} from "./navigation.util.ts";
import type { NavItem, NavSection } from "./navigation.util.ts";

// Reads routes the way the app layout does, from a router built on the given tree.
function listRoutes(routeTree: AnyRoute) {
  return Object.values(createRouter({ routeTree }).routesById);
}

// A menu route for structure tests, where only its place, order and permission matter.
function createMenuRoute(parent: AnyRoute, path: string, order: number, permission?: Permission) {
  return createRoute({
    getParentRoute: () => parent,
    path,
    staticData: {
      title: "navigation.systemGroup",
      nav: { icon: RiSettings3Line, group: "system", order, permission },
    },
  });
}

type MenuOutline = { id: string; children: MenuOutline[] };

// The menu's route IDs level by level, which the structure tests compare.
function outlineMenu(sections: readonly NavSection[]) {
  const outlineItems = (items: readonly NavItem[]): MenuOutline[] =>
    items.map((item) => ({ id: item.id, children: outlineItems(item.children) }));
  return sections.map((section) => ({ id: section.id, items: outlineItems(section.items) }));
}

// Home, which keeps its section when every system item is hidden.
function createHomeRoute(app: AnyRoute) {
  return createRoute({
    getParentRoute: () => app,
    path: "/",
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
  });
}

describe("buildNavigation", () => {
  it("orders groups from home to system and items by order, ignoring routes without a menu item", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const users = createRoute({
      getParentRoute: () => app,
      path: "system/users",
      staticData: { title: "account.menu", nav: { icon: RiTeamLine, group: "system", order: 2 } },
    });
    const roles = createRoute({
      getParentRoute: () => app,
      path: "system/roles",
      staticData: {
        title: "navigation.systemGroup",
        nav: { icon: RiShieldUserLine, group: "system", order: 1 },
      },
    });
    const home = createRoute({
      getParentRoute: () => app,
      path: "/",
      staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
    });
    const notFound = createRoute({
      getParentRoute: () => app,
      path: "$",
      staticData: { title: "navigation.notFound" },
    });

    const sections = buildNavigation(
      listRoutes(root.addChildren([app.addChildren([users, roles, home, notFound])])),
    );

    expect(sections).toStrictEqual([
      {
        id: "home",
        items: [
          { id: "/_app/", to: "/", title: "navigation.home", icon: RiHome5Line, children: [] },
        ],
      },
      {
        id: "system",
        title: "navigation.systemGroup",
        icon: RiSettings3Line,
        items: [
          {
            id: "/_app/system/roles",
            to: "/system/roles",
            title: "navigation.systemGroup",
            icon: RiShieldUserLine,
            children: [],
          },
          {
            id: "/_app/system/users",
            to: "/system/users",
            title: "account.menu",
            icon: RiTeamLine,
            children: [],
          },
        ],
      },
    ]);
  });

  it("hides a group without items", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const home = createRoute({
      getParentRoute: () => app,
      path: "/",
      staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
    });

    const sections = buildNavigation(listRoutes(root.addChildren([app.addChildren([home])])));

    expect(sections.map((section) => section.id)).toStrictEqual(["home"]);
  });

  it("nests a menu route under the nearest menu route above it and orders its sub-items", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createRoute({
      getParentRoute: () => app,
      path: "settings",
      staticData: {
        title: "navigation.systemGroup",
        nav: { icon: RiSettings3Line, group: "system", order: 0 },
      },
    });
    // A route without a menu item between the two does not add a level.
    const section = createRoute({ getParentRoute: () => settings, path: "access" });
    const users = createRoute({
      getParentRoute: () => section,
      path: "users",
      staticData: { title: "account.menu", nav: { icon: RiTeamLine, group: "system", order: 2 } },
    });
    const roles = createRoute({
      getParentRoute: () => settings,
      path: "roles",
      staticData: {
        title: "navigation.home",
        nav: { icon: RiShieldUserLine, group: "system", order: 1 },
      },
    });

    const sections = buildNavigation(
      listRoutes(
        root.addChildren([
          app.addChildren([settings.addChildren([section.addChildren([users]), roles])]),
        ]),
      ),
    );

    expect(sections).toStrictEqual([
      {
        id: "system",
        title: "navigation.systemGroup",
        icon: RiSettings3Line,
        items: [
          {
            id: "/_app/settings",
            to: "/settings",
            title: "navigation.systemGroup",
            icon: RiSettings3Line,
            children: [
              {
                id: "/_app/settings/roles",
                to: "/settings/roles",
                title: "navigation.home",
                icon: RiShieldUserLine,
                children: [],
              },
              {
                id: "/_app/settings/access/users",
                to: "/settings/access/users",
                title: "account.menu",
                icon: RiTeamLine,
                children: [],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("nests menu routes to any depth and orders every level", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0);
    const access = createMenuRoute(settings, "access", 1);
    const audit = createMenuRoute(settings, "audit", 0);
    const roles = createMenuRoute(access, "roles", 1);
    const security = createMenuRoute(access, "security", 0);
    const sessions = createMenuRoute(security, "sessions", 1);
    const keys = createMenuRoute(security, "keys", 0);

    const sections = buildNavigation(
      listRoutes(
        root.addChildren([
          app.addChildren([
            settings.addChildren([
              access.addChildren([roles, security.addChildren([sessions, keys])]),
              audit,
            ]),
          ]),
        ]),
      ),
    );

    expect(outlineMenu(sections)).toStrictEqual([
      {
        id: "system",
        items: [
          {
            id: "/_app/settings",
            children: [
              { id: "/_app/settings/audit", children: [] },
              {
                id: "/_app/settings/access",
                children: [
                  {
                    id: "/_app/settings/access/security",
                    children: [
                      { id: "/_app/settings/access/security/keys", children: [] },
                      { id: "/_app/settings/access/security/sessions", children: [] },
                    ],
                  },
                  { id: "/_app/settings/access/roles", children: [] },
                ],
              },
            ],
          },
        ],
      },
    ]);
    expect(findNavItem(sections, "/_app/settings/access/security/keys")).toStrictEqual({
      id: "/_app/settings/access/security/keys",
      to: "/settings/access/security/keys",
      title: "navigation.systemGroup",
      icon: RiSettings3Line,
      children: [],
    });
  });

  it("hides a denied parent with its whole subtree", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0, "user.read");
    const access = createMenuRoute(settings, "access", 0);
    const roles = createMenuRoute(access, "roles", 0);
    const routes = listRoutes(
      root.addChildren([
        app.addChildren([
          createHomeRoute(app),
          settings.addChildren([access.addChildren([roles])]),
        ]),
      ]),
    );

    expect(outlineMenu(buildNavigation(routes, defineAbilityFor([])))).toStrictEqual([
      { id: "home", items: [{ id: "/_app/", children: [] }] },
    ]);
    expect(
      findNavItem(buildNavigation(routes, defineAbilityFor([])), "/_app/settings/access/roles"),
    ).toBeUndefined();
    expect(outlineMenu(buildNavigation(routes, defineAbilityFor(["user.read"])))).toStrictEqual([
      { id: "home", items: [{ id: "/_app/", children: [] }] },
      {
        id: "system",
        items: [
          {
            id: "/_app/settings",
            children: [
              {
                id: "/_app/settings/access",
                children: [{ id: "/_app/settings/access/roles", children: [] }],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("drops parents whose sub-items are all hidden, level by level, and then their empty group", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0);
    const access = createMenuRoute(settings, "access", 0);
    const roles = createMenuRoute(access, "roles", 0, "user.read");
    const audit = createMenuRoute(settings, "audit", 1, "user.update");
    const routes = listRoutes(
      root.addChildren([
        app.addChildren([
          createHomeRoute(app),
          settings.addChildren([access.addChildren([roles]), audit]),
        ]),
      ]),
    );

    expect(outlineMenu(buildNavigation(routes, defineAbilityFor(["user.update"])))).toStrictEqual([
      { id: "home", items: [{ id: "/_app/", children: [] }] },
      {
        id: "system",
        items: [{ id: "/_app/settings", children: [{ id: "/_app/settings/audit", children: [] }] }],
      },
    ]);
    expect(outlineMenu(buildNavigation(routes, defineAbilityFor([])))).toStrictEqual([
      { id: "home", items: [{ id: "/_app/", children: [] }] },
    ]);
  });

  it("rejects a parent whose own index page is not a menu item", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0);
    const overview = createRoute({
      getParentRoute: () => settings,
      path: "/",
      staticData: { title: "navigation.home" },
    });
    const roles = createMenuRoute(settings, "roles", 0);

    expect(() =>
      buildNavigation(
        listRoutes(root.addChildren([app.addChildren([settings.addChildren([overview, roles])])])),
      ),
    ).toThrow("Menu route /settings has sub-items");
  });

  it("rejects a parent's own index page behind a pathless layout that is not a menu item", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0);
    const shell = createRoute({ getParentRoute: () => settings, id: "_shell" });
    const overview = createRoute({
      getParentRoute: () => shell,
      path: "/",
      staticData: { title: "navigation.home" },
    });
    const roles = createMenuRoute(settings, "roles", 0);

    expect(() =>
      buildNavigation(
        listRoutes(
          root.addChildren([
            app.addChildren([settings.addChildren([shell.addChildren([overview]), roles])]),
          ]),
        ),
      ),
    ).toThrow("Menu route /settings has sub-items");
  });

  it("takes a parent's index page that is a menu item as one of its sub-items", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0);
    const overview = createMenuRoute(settings, "/", 0);
    const roles = createMenuRoute(settings, "roles", 1);

    const sections = buildNavigation(
      listRoutes(root.addChildren([app.addChildren([settings.addChildren([roles, overview])])])),
    );

    expect(outlineMenu(sections)).toStrictEqual([
      {
        id: "system",
        items: [
          {
            id: "/_app/settings",
            children: [
              { id: "/_app/settings/", children: [] },
              { id: "/_app/settings/roles", children: [] },
            ],
          },
        ],
      },
    ]);
    expect(findNavItem(sections, "/_app/settings/")?.to).toBe("/settings/");
  });

  it("rejects a menu item without a title", () => {
    const root = createRootRoute();
    const users = createRoute({
      getParentRoute: () => root,
      path: "system/users",
      staticData: { nav: { icon: RiTeamLine, group: "system", order: 0 } },
    });

    expect(() => buildNavigation(listRoutes(root.addChildren([users])))).toThrow("/system/users");
  });
});

it("filters protected routes and hides their now-empty group", () => {
  const root = createRootRoute();
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    staticData: {
      title: "navigation.home",
      nav: { icon: RiHome5Line, group: "home", order: 0 },
    },
  });
  const users = createRoute({
    getParentRoute: () => root,
    path: "system/users",
    staticData: {
      title: "navigation.users",
      nav: { icon: RiTeamLine, group: "system", order: 0, permission: "user.read" },
    },
  });
  const routes = listRoutes(root.addChildren([home, users]));
  expect(buildNavigation(routes, defineAbilityFor([])).map((section) => section.id)).toStrictEqual([
    "home",
  ]);
  expect(
    buildNavigation(routes, defineAbilityFor(["user.read"])).map((section) => section.id),
  ).toStrictEqual(["home", "system"]);
});

describe("findMenuParentPage", () => {
  // Settings > (Overview, user.read, behind a pathless layout), Access > (Roles, user.read),
  // (Security > Keys); Settings > Audit; Reports > (Overview), Summary.
  function createSettingsRoutes() {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0);
    const shell = createRoute({ getParentRoute: () => settings, id: "_shell" });
    const overview = createMenuRoute(shell, "/", 0, "user.read");
    const access = createMenuRoute(settings, "access", 1);
    const roles = createMenuRoute(access, "roles", 0, "user.read");
    const security = createMenuRoute(access, "security", 1);
    const keys = createMenuRoute(security, "keys", 0);
    const audit = createMenuRoute(settings, "audit", 2);
    const reports = createMenuRoute(app, "reports", 1);
    const reportsOverview = createMenuRoute(reports, "/", 0);
    const summary = createMenuRoute(reports, "summary", 1);
    return listRoutes(
      root.addChildren([
        app.addChildren([
          settings.addChildren([
            shell.addChildren([overview]),
            access.addChildren([roles, security.addChildren([keys])]),
            audit,
          ]),
          reports.addChildren([reportsOverview, summary]),
        ]),
      ]),
    );
  }

  it("follows the first visible sub-item through nested parents, skipping denied branches", () => {
    const routes = createSettingsRoutes();
    const settingsAddress = ["/_app/settings"];

    expect(findMenuParentPage(routes, defineAbilityFor([]), settingsAddress)).toStrictEqual({
      parentId: "/_app/settings",
      page: "/settings/access/security/keys",
    });
    expect(
      findMenuParentPage(routes, defineAbilityFor([]), ["/_app/settings/access/security"]),
    ).toStrictEqual({
      parentId: "/_app/settings/access/security",
      page: "/settings/access/security/keys",
    });
  });

  it("keeps a visible overview at its parent's address and passes over a hidden one", () => {
    const routes = createSettingsRoutes();
    const settingsOverview = ["/_app/settings", "/_app/settings/_shell", "/_app/settings/_shell/"];

    expect(
      findMenuParentPage(routes, defineAbilityFor(["user.read"]), settingsOverview),
    ).toBeUndefined();
    expect(findMenuParentPage(routes, defineAbilityFor([]), settingsOverview)).toStrictEqual({
      parentId: "/_app/settings",
      page: "/settings/access/security/keys",
    });
    expect(
      findMenuParentPage(routes, defineAbilityFor([]), ["/_app/reports", "/_app/reports/"]),
    ).toBeUndefined();
  });

  it("finds no page under a parent whose sub-items are all hidden or that is hidden itself", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const settings = createMenuRoute(app, "settings", 0);
    const access = createMenuRoute(settings, "access", 0, "user.update");
    const roles = createMenuRoute(access, "roles", 0);
    const audit = createMenuRoute(settings, "audit", 1, "user.read");
    const routes = listRoutes(
      root.addChildren([
        app.addChildren([settings.addChildren([access.addChildren([roles]), audit])]),
      ]),
    );
    const settingsAddress = ["/_app/settings"];

    expect(findMenuParentPage(routes, defineAbilityFor([]), settingsAddress)).toStrictEqual({
      parentId: "/_app/settings",
      page: null,
    });
    expect(
      findMenuParentPage(routes, defineAbilityFor([]), ["/_app/settings/access"]),
    ).toStrictEqual({ parentId: "/_app/settings/access", page: null });
    expect(
      findMenuParentPage(routes, defineAbilityFor(["user.read"]), settingsAddress),
    ).toStrictEqual({ parentId: "/_app/settings", page: "/settings/audit" });
  });

  // Callers pass only the matches at one address: the parent, pathless layouts and its overview.
  it("leaves addresses that no menu parent owns alone", () => {
    const routes = createSettingsRoutes();
    const ability = defineAbilityFor([]);

    expect(findMenuParentPage(routes, ability, ["/_app/settings/access/roles"])).toBeUndefined();
    expect(findMenuParentPage(routes, ability, ["__root__", "/_app"])).toBeUndefined();
    expect(findMenuParentPage(routes, ability, ["/_app/missing"])).toBeUndefined();
  });
});

it("lists a layout's routes from its route object as the router holds them", () => {
  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: "_app" });
  const guest = createRoute({ getParentRoute: () => root, id: "_guest" });
  const settings = createMenuRoute(app, "settings", 0);
  const roles = createMenuRoute(settings, "roles", 0);
  const signIn = createRoute({ getParentRoute: () => guest, path: "sign-in" });
  const routes = listRoutes(
    root.addChildren([
      app.addChildren([createHomeRoute(app), settings.addChildren([roles])]),
      guest.addChildren([signIn]),
    ]),
  );

  expect(listDescendantRoutes(app).map((route) => route.id)).toStrictEqual([
    "/_app/",
    "/_app/settings",
    "/_app/settings/roles",
  ]);
  expect(buildNavigation(listDescendantRoutes(app))).toStrictEqual(buildNavigation(routes));
});
