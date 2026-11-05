// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { SliderDemo } from "./slider-demo.tsx";

const DEFAULTS = {
  capacity: 40,
  budget: [40, 70],
  ratio: 0.3,
  archived: 120,
  reserved: 25,
  internal: 60,
};
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
async function mount(config: TenonFormConfig = {}) {
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <SliderDemo config={config} />
      </I18nextProvider>,
    ),
  );
}
function readPanel(selector: string): unknown {
  const content = document.querySelector(`${selector} [role="group"]`)?.textContent ?? "";
  return content === "" ? null : JSON.parse(content);
}
function fieldInput(label: string, index = 0) {
  const element = [...document.querySelectorAll("label")].find(
    (candidate) => candidate.textContent === label,
  );
  const input = element?.closest("[data-form-field]")?.querySelectorAll('input[type="range"]')[
    index
  ];
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`Missing ${label} thumb${index}`);
  }
  return input;
}
async function key(input: HTMLInputElement, name: string) {
  await act(async () => {
    input.focus();
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    );
  });
}
async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === text,
  );
  if (!button) {
    throw new Error(`Missing ${text}`);
  }
  await act(async () => button.click());
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("preserves an explained anomaly, focuses its native thumb and restores valid data through Reset", async () => {
  await mount();
  await click(i18n.t("demo:formDemo.submit"));
  await vi.waitFor(() => expect(readPanel("[data-demo-payload]")).toStrictEqual(DEFAULTS));
  await click(i18n.t("demo:formDemo.sliderFields.loadInvalid"));
  expect(readPanel("[data-demo-model]")).toMatchObject({ capacity: 120 });
  await click(i18n.t("demo:formDemo.submit"));
  await vi.waitFor(() => expect(fieldInput("Capacity").getAttribute("aria-invalid")).toBe("true"));
  await vi.waitFor(() => expect(document.activeElement).toBe(fieldInput("Capacity")));
  expect(fieldInput("Capacity").closest(".tenon-slider")?.textContent).toContain("120%");
  expect(document.querySelector('[role="status"].text-success')).toBeNull();
  expect(readPanel("[data-demo-payload]")).toStrictEqual(DEFAULTS);
  await click(i18n.t("demo:formDemo.reset"));
  expect(readPanel("[data-demo-model]")).toStrictEqual(DEFAULTS);
  await key(fieldInput("Capacity"), "End");
  await click(i18n.t("demo:formDemo.submit"));
  await vi.waitFor(() =>
    expect(fieldInput("Capacity").closest("[data-form-field]")?.textContent).toContain(
      i18n.t("demo:formDemo.sliderFields.capacityLimit"),
    ),
  );
  expect(readPanel("[data-demo-payload]")).toBeNull();
});

it("sets coincident endpoints from the demo's Equal endpoints button", async () => {
  await mount();
  await click(i18n.t("demo:formDemo.sliderFields.equalEndpoints"));
  expect(readPanel("[data-demo-model]")).toMatchObject({ budget: [50, 50] });
});
