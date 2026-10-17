// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { CascaderDemo } from "./cascader-demo.tsx";
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  await i18n.loadNamespaces("demo");
  if (!root) {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  }
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <CascaderDemo
          config={{ variant: "filled", size: "large", cascader: { showSearch: false } }}
        />
      </I18nextProvider>,
    ),
  );
}
function button(text: string) {
  const node = [...document.querySelectorAll("button")].find(
    (node) => node.textContent === text || node.getAttribute("aria-label") === text,
  );
  if (!node) {
    throw Error("Missing " + text);
  }
  return node;
}
async function click(node: HTMLElement) {
  await act(async () => node.click());
}
async function example(text: string) {
  const trigger = document.querySelector('[data-slot="select-trigger"]');
  if (!(trigger instanceof HTMLElement)) {
    throw Error("Missing examples");
  }
  await click(trigger);
  const option = [...document.querySelectorAll('[role="option"]')].find(
    (node) => node.textContent === text,
  );
  if (!(option instanceof HTMLElement)) {
    throw Error("Missing example " + text);
  }
  await act(async () => {
    option.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    option.click();
  });
}
function model() {
  return document.querySelector("[data-demo-model]")?.textContent;
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("shows current complete native values, atomic selection, submit and semantic reset", async () => {
  await mount();
  const main = document.querySelector("[data-form-composite]");
  if (!(main instanceof HTMLElement)) {
    throw Error("Missing selector");
  }
  await click(main);
  expect(document.querySelector('input[id$="-search"]')).toBeNull();
  await click(button("Asia"));
  await click(button("China"));
  await click(button("Guangzhou"));
  expect(model()).toContain('"guangzhou"');
  await click(button("Submit example"));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.querySelector("[data-demo-payload]")?.textContent).toContain('"guangzhou"');
  });
  await click(button("Reset"));
  expect(model()).not.toContain('"guangzhou"');
  expect(document.querySelector('[id$="-selection"]')).toBeNull();
});
it("preserves current presentation through all eight examples and reset, and exposes retained native failures", async () => {
  await mount();
  await example("Retained values & limits");
  expect(model()).toContain('"legacy-region"');
  await mount();
  expect(model()).toContain('"legacy-region"');
  await click(button("Submit through native API"));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.body.textContent).toContain(i18n.t("form.cascader.maximum", { count: 3 }));
  });
  expect(document.querySelector("[data-demo-payload]")?.textContent).not.toContain(
    '"legacy-region"',
  );
  await click(button("Repair retained values"));
  await click(button("Submit through native API"));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.querySelector("[data-demo-payload]")?.textContent).toContain('"shenzhen"');
  });
  await example("Narrow · deep & long labels");
  await mount();
  expect(model()).toContain("southern-operations-desk");
  await click(button("Reset"));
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
    await example(name);
    await click(button("Reset"));
    expect(document.querySelector("form")?.getAttribute("data-form-variant")).toBe("filled");
    expect(document.querySelector("form")?.getAttribute("data-form-size")).toBe("large");
  }
});

it("keeps empty and all-disabled tree explanations separate in the actual demo", async () => {
  await mount();
  await example("Empty & disabled");
  const controls = [...document.querySelectorAll<HTMLElement>("[data-form-composite]")];
  if (!controls[0] || !controls[1]) {
    throw Error("Missing empty fixtures");
  }
  await click(controls[0]);
  expect(document.body.textContent).toContain(i18n.t("form.cascader.noOptions"));
  await click(controls[1]);
  expect(document.body.textContent).toContain(i18n.t("form.cascader.allDisabled"));
  expect(
    [...document.querySelectorAll<HTMLButtonElement>("[data-node]")].every((node) => node.disabled),
  ).toBe(true);
  expect(model()).toContain('"regions": []');
});
