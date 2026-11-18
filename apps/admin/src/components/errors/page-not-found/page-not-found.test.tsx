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

import { PageNotFound } from "./page-not-found.tsx";

it.each([
  ["en", "Page not found", "Check the link", "Go to Home"],
  ["zh-CN", "找不到页面", "请检查链接", "返回首页"],
] as const)("explains an unknown %s address with a home action", async (language, ...texts) => {
  const i18n = createI18n();
  await i18n.changeLanguage(language);
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const markup = renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <I18nextProvider i18n={i18n}>
        <PageNotFound />
      </I18nextProvider>
    </RouterContextProvider>,
  );
  expect(markup).toContain('data-status="404"');
  expect(markup).toMatch(new RegExp(`<h1 tabindex="-1"[^>]*>${texts[0]}</h1>`));
  for (const text of texts) {
    expect(markup).toContain(text);
  }
  expect(markup).toMatch(/<a [^>]*href="\/"/);
  // It names the document and pads itself as a page does, inside the layout's main.
  expect(markup).toMatch(
    new RegExp(
      `^<title>${texts[0]} · [^<]+</title><div class="px-\\(--page-inline-gutter\\) pt-\\(--page-gutter\\) pb-\\(--page-bottom-gap\\)">`,
    ),
  );
});
