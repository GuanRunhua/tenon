import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PageHeader } from "./page-header.tsx";

it("keeps page and document titles available outside the signed-in tabs provider", () => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createI18n()}>
      <PageHeader title="Public error" description="The page remains available." />
    </I18nextProvider>,
  );
  expect(markup).toContain("<title>Public error · Tenon Admin</title>");
  expect(markup).toContain(">Public error</h1>");
  expect(markup).toContain("The page remains available.");
  // The content breadcrumb belongs to the signed-in frame.
  expect(markup).not.toContain('data-slot="breadcrumb"');
});

it("prerenders a sticky header in the page flow, with the description under the title", () => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createI18n()}>
      <PageHeader title="Form demo" description="Local examples." sticky />
    </I18nextProvider>,
  );
  expect(markup).not.toContain("sticky");
  expect(markup).not.toContain("contents");
  expect(markup).toMatch(/>Form demo<\/h1><p[^>]*>Local examples\.<\/p>/);
});

it("uses neutral tracking for Chinese and mixed titles even with English interface copy", () => {
  const samples = [
    ["Account settings", "tracking-tight"],
    ["用户设置", "tracking-normal"],
    ["Role 财务", "tracking-normal"],
  ] as const;
  expect(samples).toHaveLength(3);
  for (const [title, tracking] of samples) {
    const markup = renderToStaticMarkup(
      <I18nextProvider i18n={createI18n()}>
        <PageHeader title={title} />
      </I18nextProvider>,
    );
    expect(markup.match(/<h1[^>]*class="([^"]*)"/)?.[1]).toContain(tracking);
    expect(markup).toContain(`>${title}</h1>`);
  }
});
