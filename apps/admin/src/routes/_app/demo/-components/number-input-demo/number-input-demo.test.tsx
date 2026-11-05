// @vitest-environment jsdom
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { NumberInputDemo } from "./number-input-demo.tsx";

const DEFAULT_MODEL = {
  amount: 1250.5,
  quantity: 3,
  percentage: 12.5,
  exchangeRate: 1.239,
  total: 3751.5,
  refunded: 0,
  fee: null,
};
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

// Mount with the real translation owner and the route's namespace instead of mocking strings.
async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// Lets native validation and the submit run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
// Parse a state panel's JSON; a dash means nothing has been submitted yet.
function readPanel(selector: string): unknown {
  const text = document.querySelector(`${selector} [role="group"]`)?.textContent ?? "";
  return text === "" ? null : JSON.parse(text);
}
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
// Use the native setter, a caret at the end and a real input event, so react-number-format runs.
async function typeText(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    element.focus();
    descriptor?.set?.call(element, value);
    element.setSelectionRange(value.length, value.length);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function fieldError(name: string) {
  return input(name).closest("[data-form-field]")?.querySelector('[data-slot="field-error"]')
    ?.textContent;
}
function statusText() {
  return document.querySelector('[role="status"].text-success')?.textContent;
}
function submitButton() {
  const button = document.querySelector('button[type="submit"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("Submit missing");
  }
  return button;
}
// Press submit with focus on it, as a pointer or keyboard user does.
async function pressSubmit() {
  await act(async () => {
    submitButton().focus();
    submitButton().click();
  });
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("keeps precision, absence and a typed out-of-range value, and focuses that field on submit", async () => {
  await mount(<NumberInputDemo config={{}} />);
  // The optional adjustment stays absent until typed.
  expect(readPanel("[data-demo-model]")).toStrictEqual(DEFAULT_MODEL);
  expect(input("amount").value).toBe("$1,250.50");
  expect(input("percentage").value).toBe("12.5%");
  expect(input("exchangeRate").value).toBe("1.24");
  // An out-of-range number stays as typed, fails on submit, and focus moves to it.
  await typeText(input("percentage"), "120");
  expect(readPanel("[data-demo-model]")).toMatchObject({ percentage: 120 });
  await pressSubmit();
  await settle(() => expect(document.activeElement).toBe(input("percentage")));
  expect(readPanel("[data-demo-payload]")).toBeNull();
  expect(input("percentage").getAttribute("aria-invalid")).toBe("true");
  expect(input("percentage").value).toBe("120%");
  await typeText(input("percentage"), "12.5");
  await pressSubmit();
  await settle(() => expect(readPanel("[data-demo-payload]")).toStrictEqual(DEFAULT_MODEL));
});

it("names a typed fraction in the quantity with the demo's whole-number rule", async () => {
  await mount(<NumberInputDemo config={{}} />);
  await typeText(input("quantity"), "1.5");
  await pressSubmit();
  await settle(() =>
    expect(fieldError("quantity")).toBe(i18n.t("demo:formDemo.numberFields.wholeNumber")),
  );
  expect(readPanel("[data-demo-payload]")).toBeNull();
});

it("clears the success text when a later submit fails or stops at an unfinished number", async () => {
  await mount(<NumberInputDemo config={{}} />);
  await pressSubmit();
  await settle(() => expect(statusText()).toBe(i18n.t("demo:formDemo.submitted")));
  // An unfinished number stops the submit before validation runs.
  await typeText(input("amount"), "-");
  await act(async () => input("amount").form?.requestSubmit());
  await settle(() => expect(statusText()).toBeUndefined());
  await typeText(input("amount"), "5");
  await pressSubmit();
  await settle(() => expect(statusText()).toBe(i18n.t("demo:formDemo.submitted")));
  // So does a submit that validation rejects; the inspector keeps the last payload.
  await typeText(input("amount"), "");
  await pressSubmit();
  await settle(() => expect(fieldError("amount")).toBe(i18n.t("validation.required")));
  expect(statusText()).toBeUndefined();
  expect(readPanel("[data-demo-payload]")).toMatchObject({ amount: 5 });
});

it("focuses the first of two invalid fields from the details panel's scene", async () => {
  await mount(<NumberInputDemo config={{}} />);
  const scene = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === i18n.t("demo:formDemo.numberFields.focusInvalid"),
  );
  if (!scene) {
    throw new Error("Focus scene button missing");
  }
  await act(async () => scene.click());
  expect(readPanel("[data-demo-model]")).toMatchObject({ amount: null, quantity: null });
  await pressSubmit();
  await settle(() => expect(document.activeElement).toBe(input("amount")));
  expect(readPanel("[data-demo-payload]")).toBeNull();
  expect(input("amount").getAttribute("aria-invalid")).toBe("true");
  expect(input("quantity").getAttribute("aria-invalid")).toBe("true");
});
