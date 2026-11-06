import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TreeDemo } from "./tree-demo.tsx";

const OPTIONS = { showLine: false, showIcons: true, failFirstLoad: true };
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// The readouts of the block that holds an element: each value as the JSON viewer shows it, inline
// or fully expanded, then its comment line.
function readouts(element: Element) {
  return [...(element.closest("section")?.querySelectorAll("h3 + div") ?? [])].map((readout) => {
    const value = readout.querySelector('code, [role="group"]')?.textContent;
    const note = readout.querySelector(":scope > div:last-child:not(:first-child)")?.textContent;
    return note === undefined ? value : `${value}\n${note}`;
  });
}

it("reads out the Tree stage's selections, fails its first lazy load once and builds its tree", async () => {
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <TreeDemo stage="tree" options={OPTIONS} />
    </I18nextProvider>,
  );
  const single = page
    .getByRole("tree", { name: "Organization units · Single select", exact: true })
    .element();
  expect(readouts(single)).toStrictEqual(['"suzhou"\n// Head office / East China / Suzhou store']);

  const checkboxes = page
    .getByRole("tree", { name: "Organization units · Checkboxes", exact: true })
    .element();
  await userEvent.click(
    page.elementLocator(checkboxes).getByRole("checkbox", { name: "East China", exact: true }),
  );
  expect(readouts(checkboxes)[0]).toBe(
    '["east","shanghai","pudong","jingan","suzhou"]\n// East China, Shanghai store, Pudong branch, Jing\'an branch, Suzhou store',
  );

  const lazy = page
    .getByRole("tree", { name: "Organization units · Lazy loading", exact: true })
    .element();
  const status = () =>
    [...(lazy.closest("section")?.querySelectorAll("p") ?? [])].at(-1)?.textContent;
  expect(status()).toBe("South China: not loaded");
  await userEvent.click(
    // The disclosure glyph is aria-hidden; clicking the row body selects rather than expands.
    page
      .elementLocator(lazy)
      .getByRole("treeitem", { name: "South China", exact: true })
      .element()
      .querySelector<HTMLElement>("[data-tree-toggle]") ?? lazy,
  );
  await expect.poll(status).toBe("South China: loading");
  await expect
    .element(page.elementLocator(lazy).getByRole("treeitem", { name: "South China", exact: true }))
    .toMatchTextContent("Couldn't load");
  await userEvent.click(
    page.elementLocator(lazy).getByRole("button", { name: "Retry", exact: true }),
  );
  await expect.poll(status).toBe("South China: loaded");
  await expect
    .element(
      page.elementLocator(lazy).getByRole("treeitem", { name: "Guangzhou store", exact: true }),
    )
    .toBeVisible();

  expect(screen.container.textContent).toContain('"name": "Shenzhen store"');
});

it("disables checkedStrategy while checkStrictly is on", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <TreeDemo stage="tree" options={OPTIONS} />
    </I18nextProvider>,
  );
  const block = page
    .getByRole("tree", { name: "Organization units · Checkboxes", exact: true })
    .element()
    .closest("section");
  const strategy = block?.querySelector('[data-slot="select-trigger"]');
  const strict = [...(block?.querySelectorAll("label") ?? [])]
    .find((label) => label.textContent === "checkStrictly")
    ?.querySelector('[role="checkbox"]');
  expect(strategy?.hasAttribute("data-disabled")).toBe(false);
  if (!(strict instanceof HTMLElement)) {
    throw new Error("Missing checkStrictly");
  }
  await userEvent.click(strict);
  expect(strategy?.hasAttribute("data-disabled")).toBe(true);
  await userEvent.click(strict);
  expect(strategy?.hasAttribute("data-disabled")).toBe(false);
});

it("shows the TreeSelect stage's record path and requires its unit", async () => {
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <TreeDemo stage="tree-select" options={OPTIONS} />
    </I18nextProvider>,
  );
  const fields = [
    ...screen.container.querySelectorAll<HTMLButtonElement>(".tenon-tree-select > button"),
  ];

  // The edited record's unit has not loaded, so its valueLabels path stands in; clearing it
  // fails the required check.
  const unitField = fields[2]?.parentElement;
  expect(unitField?.textContent).toBe("Head office / South China / Guangzhou storeClear");
  if (!unitField) {
    throw new Error("Missing record unit");
  }
  await userEvent.click(page.elementLocator(unitField).getByRole("button", { name: /^Clear / }));
  await userEvent.click(page.getByRole("button", { name: "Submit", exact: true }));
  await expect.poll(() => screen.container.textContent).toContain("Select a unit.");
  expect(screen.container.textContent).toContain("8 of 8 people");
});
