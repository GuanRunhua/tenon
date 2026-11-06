import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});
function readPanel(selector: string): unknown {
  const content =
    page
      .getByRole("group", {
        name: selector === "[data-demo-model]" ? "Current model" : "Last submitted payload",
        exact: true,
      })
      .elements()[0]?.textContent ?? "";
  return content === "" ? null : JSON.parse(content);
}
function fieldInput(label: string, index = 0) {
  const element = page.getByRole("slider", { name: label, exact: true }).nth(index).element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Missing slider " + label);
  }
  return element;
}
afterEach(() => {
  vi.restoreAllMocks();
});

it("preserves an explained anomaly, focuses its native thumb and restores valid data through Reset", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <SliderDemo config={{}} />
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: i18n.t("demo:formDemo.submit"), exact: true }),
  );
  await expect.poll(() => readPanel("[data-demo-payload]")).toStrictEqual(DEFAULTS);
  await userEvent.click(
    page.getByText(i18n.t("demo:formDemo.sliderFields.scenarios"), { exact: true }),
  );
  await userEvent.click(
    page.getByRole("button", {
      name: i18n.t("demo:formDemo.sliderFields.loadInvalid"),
      exact: true,
    }),
  );
  expect(readPanel("[data-demo-model]")).toMatchObject({ capacity: 120 });
  await userEvent.click(
    page.getByRole("button", { name: i18n.t("demo:formDemo.submit"), exact: true }),
  );
  await expect.poll(() => fieldInput("Capacity").getAttribute("aria-invalid")).toBe("true");
  await expect.poll(() => document.activeElement).toBe(fieldInput("Capacity"));
  expect(fieldInput("Capacity").closest(".tenon-slider")?.textContent).toContain("120%");
  expect(
    page
      .getByRole("status")
      .elements()
      .find((element) => element.textContent === i18n.t("demo:formDemo.submitted")) ?? null,
  ).toBeNull();
  expect(readPanel("[data-demo-payload]")).toStrictEqual(DEFAULTS);
  await userEvent.click(
    page.getByRole("button", { name: i18n.t("demo:formDemo.reset"), exact: true }),
  );
  expect(readPanel("[data-demo-model]")).toStrictEqual(DEFAULTS);
  fieldInput("Capacity").focus();
  await userEvent.keyboard("{End}");
  await userEvent.click(
    page.getByRole("button", { name: i18n.t("demo:formDemo.submit"), exact: true }),
  );
  await expect
    .poll(() => fieldInput("Capacity").closest("[data-form-field]")?.textContent)
    .toContain(i18n.t("demo:formDemo.sliderFields.capacityLimit"));
  expect(readPanel("[data-demo-payload]")).toBeNull();
});

it("sets coincident endpoints from the demo's Equal endpoints button", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <SliderDemo config={{}} />
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByText(i18n.t("demo:formDemo.sliderFields.scenarios"), { exact: true }),
  );
  await userEvent.click(
    page.getByRole("button", {
      name: i18n.t("demo:formDemo.sliderFields.equalEndpoints"),
      exact: true,
    }),
  );
  expect(readPanel("[data-demo-model]")).toMatchObject({ budget: [50, 50] });
});
