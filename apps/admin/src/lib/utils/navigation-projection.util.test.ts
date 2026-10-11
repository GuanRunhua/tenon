import { RiHome5Line, RiSettings3Line, RiTeamLine } from "@remixicon/react";
import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";

import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

import { projectNavigation } from "./navigation-projection.util.ts";
import { buildNavigation } from "./navigation.util.ts";

function createMenu() {
  const root = createRootRoute();
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
  });
  const other = createRoute({
    getParentRoute: () => root,
    path: "other",
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 1 } },
  });
  const settings = createRoute({
    getParentRoute: () => root,
    path: "settings",
    staticData: {
      title: "navigation.systemGroup",
      nav: { icon: RiSettings3Line, group: "system", order: 0 },
    },
  });
  const overview = createRoute({
    getParentRoute: () => settings,
    path: "/",
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "system", order: 0 } },
  });
  const users = createRoute({
    getParentRoute: () => settings,
    path: "users",
    staticData: {
      title: "navigation.users",
      nav: { icon: RiTeamLine, group: "system", order: 1, permission: "user.read" },
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([home, other, settings.addChildren([overview, users])]),
  });
  return { routes: Object.values(router.routesById), home, settings, overview, users };
}

it("keeps independent untitled pages and explicit titled groups over the filtered menu", () => {
  const { routes } = createMenu();
  const projection = projectNavigation(buildNavigation(routes), [], "horizontal");
  expect(projection.primaryEntries.map((entry) => entry.to ?? entry.id)).toEqual([
    "/",
    "/other",
    "section:system",
  ]);
  expect(projection.primaryEntries.at(-1)?.icon).toBe(RiSettings3Line);
  expect(projection.pages.map((page) => page.to)).toEqual(["/", "/other", "/settings/"]);
  expect(projection.hasSide).toBe(false);
});

it("retains every eligible overview and deep page in all six layouts", () => {
  const { routes, settings, users } = createMenu();
  const sections = buildNavigation(routes, defineAbilityFor(["user.read"]));
  const modes: LayoutPreferences["navigationMode"][] = [
    "vertical",
    "horizontal",
    "top-hybrid-header-first",
    "top-hybrid-sidebar-first",
    "vertical-mix",
    "vertical-hybrid-header-first",
  ];
  for (const mode of modes) {
    const projection = projectNavigation(sections, [settings.id, users.id], mode);
    expect(projection.pages.map((page) => page.to)).toEqual([
      "/",
      "/other",
      "/settings/",
      "/settings/users",
    ]);
    expect(projection.currentPrimaryId).toBe("section:system");
  }
});

it("browses a group independently of the current route and leaves leaf scenes without empty regions", () => {
  const { routes, home, settings, users } = createMenu();
  const sections = buildNavigation(routes, defineAbilityFor(["user.read"]));
  const atHome = projectNavigation(sections, [home.id], "top-hybrid-header-first");
  expect(atHome.hasSide).toBe(false);
  const browsing = projectNavigation(
    sections,
    [home.id],
    "top-hybrid-header-first",
    "section:system",
  );
  expect(browsing.hasSide).toBe(true);
  expect(browsing.currentPrimaryId).toBe(home.id);
  expect(browsing.sideSections.flatMap((section) => section.items).map((item) => item.id)).toEqual([
    settings.id,
  ]);
  const deep = projectNavigation(sections, [settings.id, users.id], "vertical-hybrid-header-first");
  expect(deep.railEntries.map((entry) => entry.id)).toEqual([settings.id]);
  expect(deep.panelItems.map((entry) => entry.id)).toEqual(["/settings/", users.id]);
});

it("drops a stale browsed branch after access pruning", () => {
  const { routes, users } = createMenu();
  const projection = projectNavigation(
    buildNavigation(routes),
    [users.id],
    "vertical-mix",
    "/missing",
  );
  expect(projection.pages.some((page) => page.id === users.id)).toBe(false);
  expect(projection.panelItems).toEqual([]);
});
