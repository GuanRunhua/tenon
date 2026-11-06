import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { UploadDemo } from "./upload-demo.tsx";

// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});
// The real catalogs, native member and inspector distinguish a simulation from a storage service.
afterEach(() => {
  vi.restoreAllMocks();
});

it("labels the simulation and submits only successful attachment metadata", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <UploadDemo config={{ readOnly: false }} />
    </I18nextProvider>,
  );
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.uploadFields.simulation"));
  const model: unknown = JSON.parse(
    page.getByRole("group", { name: "Current model", exact: true }).elements()[0]?.textContent ??
      "null",
  );
  expect(model).not.toHaveProperty("optional");
  expect(model).toMatchObject({
    files: [
      { source: "simulation", originalName: "supplier-agreement-final-signed.pdf" },
      { source: "simulation", originalName: "Colour bars sample.png" },
    ],
  });
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => document.querySelector("[data-demo-payload]")?.textContent)
    .toContain('"simulation"');
  expect(
    JSON.parse(
      page.getByRole("group", { name: "Last submitted payload", exact: true }).elements()[0]
        ?.textContent ?? "null",
    ),
  ).toStrictEqual(model);
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.uploadFields.saved"));
});
