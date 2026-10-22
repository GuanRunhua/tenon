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
async function type(name: string, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    input(name).focus();
    descriptor?.set?.call(input(name), value);
    input(name).dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit() {
  await act(async () => {
    input(
      document.querySelector('input[name="date"]') ? "date" : "period.from",
    ).form?.requestSubmit();
  });
}
function modelText() {
  return document.querySelector("[data-demo-model]")?.textContent;
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("exposes real Date/string types, inherited zone and immutable initial time", async () => {
  await mount();
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.dateFields.nativeDescription"));
  expect(document.body.textContent).not.toContain(
    i18n.t("demo:formDemo.dateTimeFields.nativeDescription"),
  );
  expect(input("date").value).toBe("02/02/2026");
  expect(input("day").value).toBe("2026-02-01");
  expect(modelText()).toContain("2026-02-01T13:45:12.345Z");
  expect(document.querySelector("[data-demo-selection]")?.textContent).toContain('"Date"');
  expect(document.querySelector("[data-demo-selection]")?.textContent).toContain('"string"');
  await submit();
  expect(document.querySelector("[data-demo-payload]")?.textContent).toContain(
    "2026-02-01T13:45:12.345Z",
  );
});
it("retains raw reversed range order and blocks stale payloads", async () => {
  await mount(true);
  await type("days.from", "2026-02-25");
  await type("days.to", "2026-02-02");
  await submit();
  expect(document.querySelector("[data-demo-payload]")?.textContent).toBe("—Empty");
  expect(modelText()).toContain("2026-02-25");
  expect(input("days.to").value).toBe("2026-02-02");
});
it("reset retires an invalid draft while preserving initial Date precision", async () => {
  await mount();
  await type("date", "unfinished");
  await submit();
  const button = [...document.querySelectorAll("button")].find(
    (element) => element.textContent === i18n.t("demo:formDemo.reset"),
  );
  if (!button) {
    throw new Error("Reset button missing");
  }
  await act(async () => button.click());
  expect(input("date").value).toBe("02/02/2026");
  expect(modelText()).toContain("2026-02-01T13:45:12.345Z");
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

it("exposes integrated date-time models and submits the untouched native timestamp", async () => {
  await mount(false, true);
  expect(document.body.textContent).toContain(
    i18n.t("demo:formDemo.dateTimeFields.nativeDescription"),
  );
  expect(document.body.textContent).toContain(
    i18n.t("demo:formDemo.dateTimeFields.stringDescription"),
  );
  expect(document.body.textContent).not.toContain(
    i18n.t("demo:formDemo.dateFields.nativeDescription"),
  );
  expect(input("date").value).toBe("02/02/2026 00:45");
  expect(input("day").value).toBe("2026-02-01 10:00");
  await submit();
  expect(document.querySelector("[data-demo-payload]")?.textContent).toContain(
    "2026-02-01T13:45:12.345Z",
  );
  expect(document.querySelector("[data-demo-payload]")?.textContent).toContain("2026-02-01T10:00");
});

it("keeps date-time range positions and rejects a reversed same-day clock pair", async () => {
  await mount(true, true);
  expect(document.body.textContent).toContain(
    i18n.t("demo:formDemo.dateTimeFields.rangeDescription"),
  );
  expect(document.body.textContent).not.toContain(
    i18n.t("demo:formDemo.dateFields.rangeDescription"),
  );
  await type("days.from", "2026-02-20 12:00");
  await type("days.to", "2026-02-20 11:00");
  expect(modelText()).not.toContain("2026-02-20T12:00");
  const confirm = [...document.querySelectorAll("button")].find(
    (element) => element.textContent === i18n.t("common:form.dateTime.confirm"),
  );
  if (!confirm) {
    throw new Error("Confirm button missing");
  }
  await act(async () => confirm.click());
  expect(modelText()).toContain("2026-02-20T12:00");
  expect(input("days.to").value).toBe("2026-02-20 11:00");
  await submit();
  expect(document.querySelector("[data-demo-payload]")?.textContent).toBe("—Empty");
});
