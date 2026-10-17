import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import {
  TENON_ERRORS,
  TenonForbiddenException,
  TenonCommunicationException,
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
    /^<div class="px-\(--page-gutter\) pt-\(--page-gutter\) pb-\(--page-bottom-gap\)">/,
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
