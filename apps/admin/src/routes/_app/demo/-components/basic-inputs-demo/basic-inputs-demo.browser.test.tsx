import { domMax, LazyMotion } from "motion/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { BasicInputsDemo } from "./basic-inputs-demo.tsx";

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

afterEach(() => {
  vi.restoreAllMocks();
});

it("validates the whole model before recording a payload and never shows the password", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <BasicInputsDemo config={{}} />
      </LazyMotion>
    </I18nextProvider>,
  );
  const model = readPanel("[data-demo-model]");
  expect(model).toMatchObject({ nickname: null, password: "••••••••", isAccepted: false });
  expect(model).not.toHaveProperty("bio");
  expect(model).not.toHaveProperty("isSubscribed");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  // The Terms rule names what to do rather than a generic invalid message.
  await expect
    .poll(() => document.querySelector('[data-slot="field-error"]')?.textContent)
    .toBe(i18n.t("demo:formDemo.basicInputs.acceptedRequired"));
  expect(readPanel("[data-demo-payload]")).toBeNull();
  await userEvent.click(page.getByRole("checkbox").first());
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => readPanel("[data-demo-payload]"))
    .toMatchObject({
      isAccepted: true,
      password: "••••••••",
      nickname: null,
    });
  const payload = readPanel("[data-demo-payload]");
  expect(payload).not.toHaveProperty("bio");
  expect((page.getByRole("status").elements()[0] ?? null)?.textContent).toBe(
    i18n.t("demo:formDemo.submitted"),
  );
  // A later failed submit takes the success text away; the inspector keeps the last payload.
  await userEvent.click(page.getByRole("checkbox").first());
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => document.querySelector('[data-slot="field-error"]')?.textContent)
    .toBe(i18n.t("demo:formDemo.basicInputs.acceptedRequired"));
  expect(page.getByRole("status").elements()[0] ?? null).toBeNull();
  expect(readPanel("[data-demo-payload]")).toStrictEqual(payload);
});

it("fills the methods from the demo's external button and restores them through Reset", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <BasicInputsDemo config={{}} />
      </LazyMotion>
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", {
      name: i18n.t("demo:formDemo.basicInputs.groupExternal"),
      exact: true,
    }),
  );
  await expect
    .poll(() => readPanel("[data-demo-model]"))
    .toMatchObject({ methods: ["email", "sms", "legacy"] });
  await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
  await expect.poll(() => readPanel("[data-demo-model]")).toMatchObject({ methods: ["email"] });
});
