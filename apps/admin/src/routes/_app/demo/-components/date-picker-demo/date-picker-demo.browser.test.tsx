import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { DatePickerDemo } from "./date-picker-demo.tsx";

// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});
// Real Demo values/types are observed before JSON conversion; no inspector fixture substitutes them.
function input(name: "date" | "day") {
  const element = page
    .getByRole("textbox", {
      name: i18n.t(
        name === "date"
          ? "demo:formDemo.dateFields.nativeDate"
          : "demo:formDemo.dateFields.stringDate",
      ),
      exact: true,
    })
    .element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
afterEach(() => {
  vi.restoreAllMocks();
});
it("malformed scenes touch only fields rendered by the current stage", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <DatePickerDemo config={{}} />
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByText(i18n.t("demo:formDemo.dateFields.recovery"), { exact: true }),
  );
  await userEvent.click(
    page.getByRole("button", { name: i18n.t("demo:formDemo.dateFields.malformed"), exact: true }),
  );
  expect(input("date").value).toBe("Invalid Date");
  expect(input("day").value).toBe("malformed");
  expect(document.querySelector("[data-demo-selection]")?.textContent).toContain(
    '"period": {"from": "Date"',
  );
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => document.querySelector('[data-slot="field-error"]')?.textContent)
    .toBeTruthy();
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
    await render(
      <I18nextProvider i18n={i18n}>
        <DatePickerDemo config={{}} isRange={isRange} showTime={showTime} />
      </I18nextProvider>,
    );
    await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
    const status = () => (page.getByRole("status").elements()[0] ?? null)?.textContent;
    await expect.poll(status).toBe(i18n.t("demo:formDemo.submitted"));
    expect(document.querySelector("[data-demo-payload]")?.textContent).not.toBe("—Empty");
    await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
    await expect.poll(status).toBe("");
  },
);
