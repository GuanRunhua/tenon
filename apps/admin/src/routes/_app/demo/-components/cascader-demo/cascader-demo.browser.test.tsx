import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { CascaderDemo } from "./cascader-demo.tsx";
// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});
function model() {
  return document.querySelector("[data-demo-model]")?.textContent;
}
afterEach(() => {
  vi.restoreAllMocks();
});
it("shows current complete native values, atomic selection, submit and semantic reset", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <CascaderDemo
        config={{ variant: "filled", size: "large", cascader: { showSearch: false } }}
      />
    </I18nextProvider>,
  );
  await userEvent.click(page.getByLabelText("Regions", { exact: true }));
  expect(document.querySelector('input[id$="-search"]')).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Asia", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "China", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Guangzhou", exact: true }));
  expect(model()).toContain('"guangzhou"');
  await userEvent.keyboard("{Escape}");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => document.querySelector("[data-demo-payload]")?.textContent)
    .toContain('"guangzhou"');
  await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
  expect(model()).not.toContain('"guangzhou"');
  expect(document.querySelector('[id$="-selection"]')).toBeNull();
});
it("loads each example's values, repairs and submits the retained ones, and resets every example", async () => {
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <CascaderDemo
        config={{ variant: "filled", size: "large", cascader: { showSearch: false } }}
      />
    </I18nextProvider>,
  );
  await userEvent.click(page.getByRole("combobox", { name: "Example", exact: true }));
  await userEvent.click(
    page.getByRole("option", { name: "Retained values & limits", exact: true }),
  );
  expect(model()).toContain('"legacy-region"');
  await screen.rerender(
    <I18nextProvider i18n={i18n}>
      <CascaderDemo
        config={{ variant: "filled", size: "large", cascader: { showSearch: false } }}
      />
    </I18nextProvider>,
  );
  expect(model()).toContain('"legacy-region"');
  await userEvent.click(
    page.getByRole("button", { name: "Submit through native API", exact: true }),
  );
  await expect
    .poll(() => document.body.textContent)
    .toContain(i18n.t("form.cascader.maximum", { count: 3 }));
  await userEvent.click(page.getByRole("button", { name: "Repair retained values", exact: true }));
  await userEvent.click(
    page.getByRole("button", { name: "Submit through native API", exact: true }),
  );
  await expect
    .poll(() => document.querySelector("[data-demo-payload]")?.textContent)
    .toContain('"shenzhen"');
  await userEvent.click(page.getByRole("combobox", { name: "Example", exact: true }));
  await userEvent.click(
    page.getByRole("option", { name: "Narrow · deep & long labels", exact: true }),
  );
  await screen.rerender(
    <I18nextProvider i18n={i18n}>
      <CascaderDemo
        config={{ variant: "filled", size: "large", cascader: { showSearch: false } }}
      />
    </I18nextProvider>,
  );
  expect(model()).toContain("southern-operations-desk");
  await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
  expect(model()).toContain("shenzhen");
  expect(model()).not.toContain("southern-operations-desk");
  for (const name of [
    "Single · full path",
    "Local path search",
    "Folded selections",
    "Read-only",
    "Narrow · deep & long labels",
    "Empty & disabled",
    "Multiple · browse",
  ]) {
    await userEvent.click(page.getByRole("combobox", { name: "Example", exact: true }));
    await userEvent.click(page.getByRole("option", { name: name, exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
    expect(document.querySelector("[data-demo-payload]")?.textContent).toBe("—Empty");
  }
});
