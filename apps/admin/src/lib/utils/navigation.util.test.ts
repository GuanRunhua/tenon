import { RiHome5Line, RiSettings3Line, RiShieldUserLine, RiTeamLine } from "@remixicon/react";
import type { AnyRoute } from "@tanstack/react-router";
import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vite-plus/test";

import { defineAbilityFor } from "@tenon/contracts/permissions";

import { buildNavigation } from "./navigation.util.ts";

// Reads routes the way the app layout does, from a router built on the given tree.
function listRoutes(routeTree: AnyRoute) {
  return Object.values(createRouter({ routeTree }).routesById);
}

describe("buildNavigation", () => {
  it("orders groups from home to system and items by order, ignoring routes without a menu item", () => {
    const root = createRootRoute();
    const app = createRoute({ getParentRoute: () => root, id: "_app" });
    const users = createRoute({
      getParentRoute: () => app,
      path: "users",
      staticData: { title: "account.menu", nav: { icon: RiTeamLine, group: "system", order: 2 } },
    });
    const roles = createRoute({
      getParentRoute: () => app,
      path: "roles",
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
        items: [
          {
            id: "/_app/roles",
            to: "/roles",
            title: "navigation.systemGroup",
            icon: RiShieldUserLine,
            children: [],
          },
          {
            id: "/_app/users",
            to: "/users",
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

  it("rejects a third menu level", () => {
    const root = createRootRoute();
    const settings = createRoute({
      getParentRoute: () => root,
      path: "settings",
      staticData: {
        title: "navigation.systemGroup",
        nav: { icon: RiSettings3Line, group: "system", order: 0 },
      },
    });
    const access = createRoute({
      getParentRoute: () => settings,
      path: "access",
      staticData: {
        title: "navigation.home",
        nav: { icon: RiTeamLine, group: "system", order: 0 },
      },
    });
    const users = createRoute({
      getParentRoute: () => access,
      path: "users",
      staticData: { title: "account.menu", nav: { icon: RiTeamLine, group: "system", order: 0 } },
    });

    expect(() =>
      buildNavigation(
        listRoutes(root.addChildren([settings.addChildren([access.addChildren([users])])])),
      ),
    ).toThrow("/settings/access/users");
  });

  it("rejects a menu item without a title", () => {
    const root = createRootRoute();
    const users = createRoute({
      getParentRoute: () => root,
      path: "users",
      staticData: { nav: { icon: RiTeamLine, group: "system", order: 0 } },
    });

    expect(() => buildNavigation(listRoutes(root.addChildren([users])))).toThrow("/users");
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
    path: "users",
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
