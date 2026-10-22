// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { UploadDemo } from "./upload-demo.tsx";

let root: ReturnType<typeof createRoot> | undefined;
const i18n = createI18n();
// The real catalogs, native member and inspector distinguish a simulation from a storage service.
async function mount(readOnly = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  await i18n.loadNamespaces("demo");
  const element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <UploadDemo config={{ readOnly }} />
      </I18nextProvider>,
    ),
  );
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("labels the simulation and submits only successful attachment metadata", async () => {
  await mount();
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.uploadFields.simulation"));
  const model: unknown = JSON.parse(
    document.querySelector('[data-demo-model] [role="group"]')?.textContent ?? "null",
  );
  expect(model).not.toHaveProperty("optional");
  expect(model).toMatchObject({
    files: [
      { source: "simulation", originalName: "supplier-agreement-final-signed.pdf" },
      { source: "simulation", originalName: "Colour bars sample.png" },
    ],
  });
  const submit = document.querySelector('button[type="submit"]');
  if (!(submit instanceof HTMLButtonElement)) {
    throw new Error("Missing submit");
  }
  await act(async () => {
    submit.click();
  });
  await vi.waitFor(() =>
    expect(document.querySelector("[data-demo-payload]")?.textContent).toContain('"simulation"'),
  );
  expect(
    JSON.parse(document.querySelector('[data-demo-payload] [role="group"]')?.textContent ?? "null"),
  ).toStrictEqual(model);
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.uploadFields.saved"));
});

it("keeps readonly attachment viewing and hides all file editing actions", async () => {
  await mount(true);
  expect(document.querySelectorAll('input[type="file"]')).toHaveLength(0);
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(0);
  expect(document.querySelectorAll('a[target="_blank"][rel="noopener noreferrer"]')).toHaveLength(
    5,
  );
  expect(document.querySelectorAll('button[aria-label^="Remove "]')).toHaveLength(0);
});
