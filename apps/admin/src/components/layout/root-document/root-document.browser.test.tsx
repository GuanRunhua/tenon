import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { createPortal } from "react-dom";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, onTestFinished } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { RootDocument } from "./root-document.tsx";

const originalLanguage = document.documentElement.lang;

afterEach(() => {
  document.documentElement.lang = originalLanguage;
});

it("renders the document shell and keeps its language and fallback title in the active locale", async () => {
  const i18n = createI18n();
  const history = createMemoryHistory({ initialEntries: ["/"] });
  const router = createRouter({ routeTree: createRootRoute(), history });
  await router.load();
  // A separate document lets the real shell render html/head/body without replacing Vitest's page.
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const shell = frame.contentDocument;
  if (!shell) {
    throw new Error("Missing shell document");
  }
  const screen = await render(
    <RouterContextProvider router={router}>
      <I18nextProvider i18n={i18n}>
        {createPortal(
          <RootDocument>
            <p>Shell content</p>
          </RootDocument>,
          shell.documentElement,
        )}
      </I18nextProvider>
    </RouterContextProvider>,
  );
  onTestFinished(async () => {
    await screen.unmount();
    history.destroy();
    frame.remove();
  });
  await expect.poll(() => document.documentElement.lang).toBe("en");
  expect(shell.title).toBe(i18n.t("brand.name"));
  expect(shell.body.textContent).toContain("Shell content");
  await i18n.changeLanguage("zh-CN");
  await expect.poll(() => document.documentElement.lang).toBe("zh-CN");
  await expect.poll(() => shell.title).toBe(i18n.t("brand.name"));
});
