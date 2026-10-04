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
import { TenonCommunicationException } from "@tenon/exceptions";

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
});
