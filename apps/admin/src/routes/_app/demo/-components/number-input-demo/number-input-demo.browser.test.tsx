import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

// Parse a state panel's JSON; a dash means nothing has been submitted yet.
function readPanel(selector: string): unknown {
  const text =
    page
      .getByRole("group", {
        name: selector === "[data-demo-model]" ? "Current model" : "Last submitted payload",
        exact: true,
      })
      .elements()[0]?.textContent ?? "";
  return text === "" ? null : JSON.parse(text);
}
function input(name: "amount" | "quantity" | "percentage" | "exchangeRate") {
  const element = page
    .getByRole("textbox", { name: i18n.t(`demo:formDemo.numberFields.${name}`), exact: true })
    .element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
// Use the native setter, a caret at the end and a real input event, so react-number-format runs.
function fieldError(name: "amount" | "quantity" | "percentage" | "exchangeRate") {
  return input(name).closest("[data-form-field]")?.querySelector('[data-slot="field-error"]')
    ?.textContent;
}
function statusText() {
  return (
    page
      .getByRole("status")
      .elements()
      .find((element) => element.textContent === i18n.t("demo:formDemo.submitted")) ?? null
  )?.textContent;
}
// Press submit with focus on it, as a pointer or keyboard user does.

afterEach(() => {
  vi.restoreAllMocks();
});

it("keeps precision, absence and a typed out-of-range value, and focuses that field on submit", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <NumberInputDemo config={{}} />
    </I18nextProvider>,
  );
  // The optional adjustment stays absent until typed.
  expect(readPanel("[data-demo-model]")).toStrictEqual(DEFAULT_MODEL);
  expect(input("amount").value).toBe("$1,250.50");
  expect(input("percentage").value).toBe("12.5%");
  expect(input("exchangeRate").value).toBe("1.24");
  // An out-of-range number stays as typed, fails on submit, and focus moves to it.
  await userEvent.click(input("percentage"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "120");
  expect(readPanel("[data-demo-model]")).toMatchObject({ percentage: 120 });
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => document.activeElement).toBe(input("percentage"));
  expect(readPanel("[data-demo-payload]")).toBeNull();
  expect(input("percentage").getAttribute("aria-invalid")).toBe("true");
  expect(input("percentage").value).toBe("120%");
  await userEvent.click(input("percentage"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "12.5");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => readPanel("[data-demo-payload]")).toStrictEqual(DEFAULT_MODEL);
});

it("names a typed fraction in the quantity with the demo's whole-number rule", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <NumberInputDemo config={{}} />
    </I18nextProvider>,
  );
  await userEvent.click(input("quantity"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "1.5");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => fieldError("quantity"))
    .toBe(i18n.t("demo:formDemo.numberFields.wholeNumber"));
  expect(readPanel("[data-demo-payload]")).toBeNull();
});

it("clears the success text when a later submit fails or stops at an unfinished number", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <NumberInputDemo config={{}} />
    </I18nextProvider>,
  );
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => statusText()).toBe(i18n.t("demo:formDemo.submitted"));
  // An unfinished number stops the submit before validation runs.
  await userEvent.click(input("amount"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "-");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => statusText()).toBeUndefined();
  await userEvent.click(input("amount"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "5");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => statusText()).toBe(i18n.t("demo:formDemo.submitted"));
  // So does a submit that validation rejects; the inspector keeps the last payload.
  await userEvent.click(input("amount"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}{Backspace}");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => fieldError("amount")).toBe(i18n.t("validation.required"));
  expect(statusText()).toBeUndefined();
  expect(readPanel("[data-demo-payload]")).toMatchObject({ amount: 5 });
});

it("focuses the first of two invalid fields from the details panel's scene", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <NumberInputDemo config={{}} />
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByText(i18n.t("demo:formDemo.numberFields.focusScenario"), { exact: true }),
  );
  await userEvent.click(
    page.getByRole("button", {
      name: i18n.t("demo:formDemo.numberFields.focusInvalid"),
      exact: true,
    }),
  );
  expect(readPanel("[data-demo-model]")).toMatchObject({ amount: null, quantity: null });
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => document.activeElement).toBe(input("amount"));
  expect(readPanel("[data-demo-payload]")).toBeNull();
  expect(input("amount").getAttribute("aria-invalid")).toBe("true");
  expect(input("quantity").getAttribute("aria-invalid")).toBe("true");
});
