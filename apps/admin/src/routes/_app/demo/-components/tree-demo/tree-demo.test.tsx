// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TreeDemo } from "./tree-demo.tsx";
import type { TreeDemoStage } from "./types/tree-demo.types.ts";

const OPTIONS = { showLine: false, showIcons: true, failFirstLoad: true };
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(stage: TreeDemoStage) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TreeDemo stage={stage} options={OPTIONS} />
      </I18nextProvider>,
    ),
  );
  return container;
}
function tree(example: string) {
  const element = document.querySelector(
    `[role="tree"][aria-label="Organization units · ${example}"]`,
  );
  if (!element) {
    throw new Error(`Expected the ${example} tree`);
  }
  return element;
}
function row(treeElement: Element, name: string) {
  const element = treeElement.querySelector<HTMLElement>(`[role="treeitem"][aria-label="${name}"]`);
  if (!element) {
    throw new Error(`Expected row ${name}`);
  }
  return element;
}
// The readouts of the block that holds an element: each value as the JSON viewer shows it, inline
// or fully expanded, then its comment line.
function readouts(element: Element) {
  return [...(element.closest("section")?.querySelectorAll("h3 + div") ?? [])].map((readout) => {
    const value = readout.querySelector('code, [role="group"]')?.textContent;
    const note = readout.querySelector(":scope > div:last-child:not(:first-child)")?.textContent;
    return note === undefined ? value : `${value}\n${note}`;
  });
}
async function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Clickable element missing");
  }
  await act(async () => element.click());
}

it("shows the Tree stage's selection, cascade, lazy failure and retry, and buildTree output", async () => {
  vi.useFakeTimers();
  const container = await mount("tree");
  expect(container.querySelectorAll('[role="tree"]')).toHaveLength(4);
  const single = tree("Single select");
  expect(row(single, "Suzhou store").getAttribute("aria-selected")).toBe("true");
  expect(readouts(single)).toStrictEqual(['"suzhou"\n// Head office / East China / Suzhou store']);
  // The disabled store stays focusable but is not chosen.
  await click(row(single, "Hangzhou store"));
  expect(readouts(single)[0]).toContain('"suzhou"');

  const checkboxes = tree("Checkboxes");
  await click(row(checkboxes, "East China").querySelector('[role="checkbox"]'));
  expect(readouts(checkboxes)[0]).toBe(
    '["east","shanghai","pudong","jingan","suzhou"]\n// East China, Shanghai store, Pudong branch, Jing\'an branch, Suzhou store',
  );

  const lazy = tree("Lazy loading");
  const status = () =>
    [...(lazy.closest("section")?.querySelectorAll("p") ?? [])].at(-1)?.textContent;
  expect(status()).toBe("South China: not loaded");
  await click(row(lazy, "South China").querySelector("[data-tree-toggle]"));
  expect(status()).toBe("South China: loading");
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(row(lazy, "South China").textContent).toContain("Couldn't load");
  const retry = [...row(lazy, "South China").querySelectorAll("button")].find(
    (button) => button.textContent === "Retry",
  );
  await click(retry);
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(status()).toBe("South China: loaded");
  expect(row(lazy, "Guangzhou store").getAttribute("aria-level")).toBe("3");

  expect(container.textContent).toContain('"name": "Shenzhen store"');
  await act(async () => i18n.changeLanguage("zh-CN"));
  expect(container.textContent).toContain("杭州店");
});

it("disables checkedStrategy while checkStrictly is on", async () => {
  await mount("tree");
  const block = tree("Checkboxes").closest("section");
  const strategy = block?.querySelector('[data-slot="select-trigger"]');
  const strict = [...(block?.querySelectorAll("label") ?? [])]
    .find((label) => label.textContent === "checkStrictly")
    ?.querySelector('[role="checkbox"]');
  expect(strategy?.hasAttribute("data-disabled")).toBe(false);
  await click(strict);
  expect(strategy?.hasAttribute("data-disabled")).toBe(true);
  await click(strict);
  expect(strategy?.hasAttribute("data-disabled")).toBe(false);
});

it("shows the TreeSelect stage's path, tags with +n, required form field and filter", async () => {
  const container = await mount("tree-select");
  const fields = [...container.querySelectorAll<HTMLButtonElement>(".tenon-tree-select > button")];
  expect(fields).toHaveLength(4);
  // The single field shows the whole path, the root included.
  expect(fields[0]?.parentElement?.textContent).toBe(
    "Head office / East China / Shanghai store\u00a0/\u00a0Pudong branchClear",
  );
  const tags = [...container.querySelectorAll('[data-slot="tree-select-tag"]')].map(
    (tag) => tag.textContent,
  );
  expect(tags).toStrictEqual(["East China", "Shanghai store", "Pudong branch"]);
  expect(container.querySelector("[data-select-overflow]")?.textContent).toBe("+2");

  // The edited record's unit has not loaded, so its valueLabels path stands in; clearing it
  // fails the required check.
  const unitField = fields[2]?.parentElement;
  expect(unitField?.textContent).toBe("Head office / South China / Guangzhou storeClear");
  await click(unitField?.querySelector("[data-tree-select-clear]"));
  await act(async () => {
    container.querySelector("form")?.requestSubmit();
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
  expect(container.textContent).toContain("Select a unit.");
  expect(container.textContent).toContain("8 of 8 people");
});
