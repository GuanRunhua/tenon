// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { DatePickerDemo } from "./date-picker-demo.tsx";

const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
// Real Demo values/types are observed before JSON conversion; no inspector fixture substitutes them.
async function mount(isRange = false, showTime = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <DatePickerDemo config={{}} isRange={isRange} showTime={showTime} />
      </I18nextProvider>,
    ),
  );
}
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
async function submit() {
  await act(async () => {
    input(
      document.querySelector('input[name="date"]') ? "date" : "period.from",
    ).form?.requestSubmit();
  });
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("malformed scenes touch only fields rendered by the current stage", async () => {
  await mount();
  const button = [...document.querySelectorAll("button")].find(
    (element) => element.textContent === i18n.t("demo:formDemo.dateFields.malformed"),
  );
  if (!button) {
    throw new Error("Malformed scene missing");
  }
  await act(async () => button.click());
  expect(input("date").value).toBe("Invalid Date");
  expect(input("day").value).toBe("malformed");
  expect(document.querySelector("[data-demo-selection]")?.textContent).toContain(
    '"period": {"from": "Date"',
  );
  await submit();
  expect(document.querySelector("[data-demo-payload]")?.textContent).toBe("—Empty");
});

it.each([
  { isRange: false, showTime: false },
  { isRange: true, showTime: false },
  { isRange: false, showTime: true },
  { isRange: true, showTime: true },
])(
  "submits the stage's own defaults and clears its status through Reset: $isRange, $showTime",
  async ({ isRange, showTime }) => {
    await mount(isRange, showTime);
    await submit();
    const status = () => document.querySelector('[role="status"]')?.textContent;
    expect(status()).toBe(i18n.t("demo:formDemo.submitted"));
    expect(document.querySelector("[data-demo-payload]")?.textContent).not.toBe("—Empty");
    const reset = [...document.querySelectorAll("button")].find(
      (element) => element.textContent === i18n.t("demo:formDemo.reset"),
    );
    await act(async () => reset?.click());
    expect(status()).toBe("");
  },
);
