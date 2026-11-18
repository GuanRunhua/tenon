import { RiFileList3Line } from "@remixicon/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import {
  TENON_ERRORS,
  TenonForbiddenException,
  TenonCommunicationException,
  TenonNotFoundException,
  TenonRemoteException,
} from "@tenon/exceptions";

import { RouteError } from "./route-error.tsx";

it("keeps a retry action for a cancelled read without announcing an error", () => {
  const i18n = createI18n();
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const markup = renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <I18nextProvider i18n={i18n}>
        <RouteError error={new TenonCommunicationException("cancelled")} reset={() => {}} />
      </I18nextProvider>
    </RouterContextProvider>,
  );
  expect(markup).toContain("Try again");
  expect(markup).not.toContain('role="alert"');
  // The outlet no longer pads pages, so the error takes the page gutters and bottom gap itself.
  expect(markup).toMatch(
    /^<div class="px-\(--page-inline-gutter\) pt-\(--page-gutter\) pb-\(--page-bottom-gap\)">/,
  );
});

it("shows a local permission denial inside the page with a home action", () => {
  const i18n = createI18n();
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const markup = renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <I18nextProvider i18n={i18n}>
        <RouteError error={new TenonForbiddenException(TENON_ERRORS.FORBIDDEN)} reset={() => {}} />
      </I18nextProvider>
    </RouterContextProvider>,
  );
  expect(markup).toContain("You don&#x27;t have access");
  expect(markup).toContain("Go to Home");
  expect(markup).not.toContain("Reload page");
  // The denial is the 403 TenonResult, its title the page's focusable heading.
  expect(markup).toContain('data-status="403"');
  expect(markup).toMatch(/<h1 tabindex="-1"[^>]*>You don&#x27;t have access<\/h1>/);
});

// Renders RouteError at a loaded address: under a signed-in `_app` layout whose ability reveals every
// menu item, or under the bare root.
async function renderAt(href: string, routes: (parent: AnyRoute) => AnyRoute[], error: unknown) {
  const i18n = createI18n();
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
      <I18nextProvider i18n={i18n}>
        <RouteError error={error} reset={() => {}} />
      </I18nextProvider>
    </RouterContextProvider>,
  );
}

it("shows a missing item as the 404 outcome with a way back to the page the breadcrumb links", async () => {
  const markup = await renderAt(
    "/system/users/42",
    (app) => {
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
    },
    new TenonRemoteException({ ...TENON_ERRORS.NOT_FOUND, requestId: "req_missing_item" }),
  );
  expect(markup).toContain('data-status="404"');
  expect(markup).toMatch(/<h1 tabindex="-1"[^>]*>This item can&#x27;t be found<\/h1>/);
  expect(markup).toContain("It may have been deleted, or the link is wrong.");
  expect(markup).toContain("Error 10003");
  expect(markup).toContain("req_missing_item");
  expect(markup).toMatch(/<a [^>]*href="\/system\/users"[^>]*>Back to Users<\/a>/);
  expect(markup).not.toContain("Go to Home");
  expect(markup).not.toContain('role="alert"');
});

it("sends a missing item Home when every crumb above it is a menu parent or there is no layout", async () => {
  const icon = RiFileList3Line;
  const underMenuParent = await renderAt(
    "/templates/detail",
    (app) => {
      const templates = createRoute({
        getParentRoute: () => app,
        path: "templates",
        staticData: {
          title: "navigation.templatesDemo",
          nav: { icon, group: "demo", order: 0 },
        },
      });
      return [
        templates.addChildren([
          createRoute({
            getParentRoute: () => templates,
            path: "detail",
            staticData: {
              title: "navigation.detailTemplate",
              nav: { icon, group: "demo", order: 0 },
            },
          }),
        ]),
      ];
    },
    new TenonNotFoundException(TENON_ERRORS.NOT_FOUND),
  );
  expect(underMenuParent).toContain('data-status="404"');
  expect(underMenuParent).toMatch(/<a [^>]*href="\/"[^>]*>Go to Home<\/a>/);
  expect(underMenuParent).not.toContain("Back to");
  // A local exception carries no reference.
  expect(underMenuParent).not.toContain("Error 10003");

  const i18n = createI18n();
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  await router.load();
  const outsideLayout = renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <I18nextProvider i18n={i18n}>
        <RouteError error={new TenonNotFoundException(TENON_ERRORS.NOT_FOUND)} reset={() => {}} />
      </I18nextProvider>
    </RouterContextProvider>,
  );
  expect(outsideLayout).toContain("This item can&#x27;t be found");
  expect(outsideLayout).toMatch(/<a [^>]*href="\/"[^>]*>Go to Home<\/a>/);
});

it("shows other server errors as an error result announcing the message and reference, with Retry", async () => {
  const markup = await renderAt(
    "/system/users",
    (app) => [
      createRoute({
        getParentRoute: () => app,
        path: "system/users",
        staticData: { title: "navigation.users" },
      }),
    ],
    new TenonRemoteException({ ...TENON_ERRORS.CONFLICT, requestId: "conflict-request" }),
  );
  expect(markup).toContain('data-status="error"');
  // Its own title, since the preset would repeat the generic message.
  expect(markup).toMatch(/<h1 tabindex="-1"[^>]*>This page could not be loaded<\/h1>/);
  expect(markup).toMatch(
    /<span role="alert">[^<]+<span [^>]*>.*Request.*conflict-request.*<\/span><\/span>/,
  );
  expect(markup).toMatch(/<button[^>]*>Try again<\/button>/);
});
