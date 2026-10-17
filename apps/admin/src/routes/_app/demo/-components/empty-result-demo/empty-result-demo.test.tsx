// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { EmptyResultDemo } from "./empty-result-demo.tsx";

let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("compares compact and default popup empty states and shows TenonResult pages and presets", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("demo");
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <RouterContextProvider router={router}>
        <I18nextProvider i18n={i18n}>
          <EmptyResultDemo />
        </I18nextProvider>
      </RouterContextProvider>,
    ),
  );
  const sizes = () =>
    [...container.querySelectorAll('[data-slot="empty"]:not([data-status])')].map((empty) =>
      empty.getAttribute("data-size"),
    );
  // Two table states keep the default size; the three popups start compact.
  expect(sizes()).toEqual(["default", "default", "compact", "compact", "compact"]);
  await act(async () => container.querySelector<HTMLElement>('[role="checkbox"]')?.click());
  expect(sizes()).toEqual(["default", "default", "default", "default", "default"]);
  const statuses = [...container.querySelectorAll('[data-slot="empty"][data-status]')].map(
    (result) => [result.getAttribute("data-status"), result.querySelector("h3")?.textContent],
  );
  expect(statuses).toEqual([
    ["403", "You don't have access"],
    ["404", "Page not found"],
    ["success", "Role created"],
    ["error", "Couldn't import users"],
    ["info", "Export is being prepared"],
    ["warning", "Some permissions were skipped"],
  ]);
  // The access page keeps its reference, and both pages offer the way home.
  expect(container.querySelector('[data-status="403"]')?.textContent).toContain(
    "Error 10002 · Request req_01JAB2E5H8K1M4P7R0T3V6XYZA",
  );
  expect(container.querySelectorAll('a[href="/"]')).toHaveLength(2);
});
