import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TagInputDemo } from "./tag-input-demo.tsx";

// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});
// Exercise the actual Demo and inspector through its public controls and native model.
function model() {
  return document.querySelector("[data-demo-model]")?.textContent;
}
afterEach(() => {
  vi.restoreAllMocks();
});
it("exposes real committed values, native submit and reset without promoting pending text", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <TagInputDemo config={{ readOnly: false }} />
    </I18nextProvider>,
  );
  await userEvent.fill(
    page.getByRole("textbox", { name: i18n.t("demo:formDemo.tagFields.skills"), exact: true }),
    "Vue",
  );
  expect(model()).not.toContain("Vue");
  await userEvent.keyboard("{Enter}");
  expect(model()).toContain("Vue");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  // Submission runs through the member's asynchronous guard, so wait for the payload.
  await expect
    .poll(() => document.querySelector("[data-demo-payload]")?.textContent)
    .toContain("Vue");
  await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
  expect(model()).not.toContain("Vue");
});
it("loads the anomaly fixture, applies the strict and hidden toggles and submits after Repair", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <TagInputDemo config={{ readOnly: false }} />
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByText(i18n.t("demo:formDemo.tagFields.external"), { exact: true }),
  );
  await userEvent.click(
    page.getByRole("button", { name: "Load duplicates and blanks", exact: true }),
  );
  expect(document.querySelectorAll('[data-slot="tag-chip"]')).toHaveLength(5);
  await userEvent.click(
    page.getByRole("checkbox", { name: "Allow existing duplicate tags on submit", exact: true }),
  );
  await userEvent.click(
    page.getByRole("checkbox", { name: "Allow existing empty tags on submit", exact: true }),
  );
  await userEvent.click(
    page.getByRole("checkbox", { name: "Hide the field, keeping it registered", exact: true }),
  );
  await userEvent.click(
    page.getByRole("button", { name: "Submit through native API", exact: true }),
  );
  // Wait for validation to settle before asserting the hidden invalid values did not submit.
  await expect
    .poll(() => document.querySelector('[data-slot="form-summary"]')?.textContent)
    .toContain(i18n.t("form.tags.blocked_duplicate"));
  expect(document.body.textContent).not.toContain("Example submitted");
  await userEvent.click(page.getByRole("button", { name: "Repair values", exact: true }));
  await userEvent.click(
    page.getByRole("button", { name: "Submit through native API", exact: true }),
  );
  await expect.poll(() => document.body.textContent).toContain("Example submitted");
});
it("shows the long-tag fixture read-only and writes null from Set null", async () => {
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <TagInputDemo config={{ readOnly: false }} />
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByText(i18n.t("demo:formDemo.tagFields.external"), { exact: true }),
  );
  await userEvent.click(page.getByRole("button", { name: "Load many and long tags", exact: true }));
  await screen.rerender(
    <I18nextProvider i18n={i18n}>
      <TagInputDemo config={{ readOnly: true }} />
    </I18nextProvider>,
  );
  expect(document.querySelectorAll(".tenon-form-read-only li")).toHaveLength(10);
  await userEvent.click(page.getByRole("button", { name: "Set null", exact: true }));
  expect(model()).toContain('"tags": null');
});
