import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { EmptyResultDemo } from "./empty-result-demo.tsx";

afterEach(() => {
  vi.restoreAllMocks();
});

it("switches the popup empty states to the default size and shows every TenonResult page and preset", async () => {
  const i18n = createI18n();
  await i18n.loadNamespaces("demo");
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const screen = await render(
    <RouterContextProvider router={router}>
      <I18nextProvider i18n={i18n}>
        <EmptyResultDemo />
      </I18nextProvider>
    </RouterContextProvider>,
  );
  // Size and result status are public data attributes; these regions have no unique ARIA role.
  const sizes = () =>
    [...screen.container.querySelectorAll('[data-slot="empty"]:not([data-status])')].map((empty) =>
      empty.getAttribute("data-size"),
    );
  // Two table states keep the default size; the three popups start compact.
  expect(sizes()).toEqual(["default", "default", "compact", "compact", "compact"]);
  await userEvent.click(page.getByRole("checkbox"));
  expect(sizes()).toEqual(["default", "default", "default", "default", "default"]);
  const statuses = [...screen.container.querySelectorAll('[data-slot="empty"][data-status]')].map(
    (result) => [result.getAttribute("data-status"), result.querySelector("h3")?.textContent],
  );
  expect(statuses.map(([status]) => status)).toEqual([
    "403",
    "404",
    "success",
    "error",
    "info",
    "warning",
  ]);
});
