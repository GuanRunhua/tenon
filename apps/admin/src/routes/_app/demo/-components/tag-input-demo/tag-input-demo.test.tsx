// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TagInputDemo } from "./tag-input-demo.tsx";

const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
// Exercise the actual Demo and inspector through its public controls and native model.
async function mount(readOnly = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.loadNamespaces("demo");
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <TagInputDemo config={{ readOnly }} />
      </I18nextProvider>,
    ),
  );
}
function input() {
  const node = document.querySelector('input[name="tags"]');
  if (!(node instanceof HTMLInputElement)) {
    throw new Error("Tags missing");
  }
  return node;
}
async function type(text: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    input().focus();
    descriptor?.set?.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(text: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) => node.textContent === text,
  );
  if (!button) {
    throw new Error(`Missing action ${text}`);
  }
  await act(async () => button.click());
}
async function toggle(text: string) {
  const label = [...document.querySelectorAll("label")].find((node) => node.textContent === text);
  const checkbox = label?.querySelector('[role="checkbox"]');
  if (!(checkbox instanceof HTMLElement)) {
    throw new Error(`Missing checkbox ${text}`);
  }
  await act(async () => checkbox.click());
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
it("exposes real committed values, native submit and reset without promoting pending text", async () => {
  await mount();
  await type("Vue");
  expect(model()).not.toContain("Vue");
  await act(async () =>
    input().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(model()).toContain("Vue");
  await click("Submit example");
  // Submission runs through the member's asynchronous guard, so wait for the payload.
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.querySelector("[data-demo-payload]")?.textContent).toContain("Vue");
  });
  await click("Reset");
  expect(model()).not.toContain("Vue");
});
it("demonstrates preserved anomalies, strict hidden failure and recovery", async () => {
  await mount();
  await click("Load duplicates and blanks");
  expect(document.querySelectorAll('[data-slot="tag-chip"]')).toHaveLength(5);
  await toggle("Allow existing duplicate tags on submit");
  await toggle("Allow existing empty tags on submit");
  await toggle("Hide the field, keeping it registered");
  await click("Submit through native API");
  expect(document.querySelector('[data-slot="form-summary"]')?.textContent).toContain("Skills");
  await click("Repair values");
  await click("Submit through native API");
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.body.textContent).toContain("Example submitted");
  });
});
it("retains complete read-only content and null absence in the live inspector", async () => {
  await mount();
  await click("Load many and long tags");
  await mount(true);
  expect(document.querySelectorAll(".tenon-form-read-only li")).toHaveLength(10);
  expect(document.querySelector("[data-tag-remove]")).toBeNull();
  await click("Set null");
  expect(model()).toContain('"tags": null');
});
