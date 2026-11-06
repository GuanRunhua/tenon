import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { DescriptionsDemo } from "./descriptions-demo.tsx";

const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("renders the synthetic record through every TenonDescriptions example", async () => {
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <DescriptionsDemo />
    </I18nextProvider>,
  );
  // Definition lists have no implicit ARIA role.
  // Sheet (two sections), detail page, map, both layouts, both label modes and two width frames.
  expect(screen.container.querySelectorAll("dl")).toHaveLength(10);
  const text = screen.container.textContent ?? "";
  for (const value of ["2 hours ago", "Verified", "Not recorded", "Chrome · macOS", "Operations"]) {
    expect(text).toContain(value);
  }
});
