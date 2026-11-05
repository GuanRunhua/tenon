// @vitest-environment jsdom
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { FormConfigPanel } from "./form-config-panel.tsx";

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
function controlLabels() {
  return [...document.querySelectorAll('[role="group"] label')].map((label) => label.textContent);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// Each stage's own setting and the flag that offers it; the Cascader stage comes last.
const STAGE_SETTINGS = [
  { label: "selectVirtual", flags: { hasSelectSettings: true } },
  { label: "radioGroupStyle", flags: { hasRadioSettings: true } },
  { label: "checkboxGroupOrientation", flags: { hasCheckboxGroupSettings: true } },
  { label: "uploadAccept", flags: { hasUploadSettings: true } },
  { label: "cascaderSearch", flags: { hasCascaderSettings: true } },
] as const;
const CONFIG = {
  radioGroup: { optionStyle: "segment" },
  checkboxGroup: { orientation: "horizontal" },
  upload: { accept: "", maxFileSize: null, maxFileCount: 0, concurrency: 1 },
  cascader: { showSearch: false },
} as const;

it("offers each stage only its own settings beside the shared ones, showing an explicit false as Off", async () => {
  expect(STAGE_SETTINGS).toHaveLength(5);
  const offered = () =>
    STAGE_SETTINGS.filter(({ label }) =>
      controlLabels().includes(i18n.t(`demo:formDemo.${label}`)),
    ).map(({ label }) => label);
  await mount(
    <FormConfigPanel config={CONFIG} onChange={() => undefined} hasSelectSettings={false} />,
  );
  expect(controlLabels()).toContain(i18n.t("demo:formDemo.description"));
  expect(offered()).toStrictEqual([]);
  for (const stage of STAGE_SETTINGS) {
    await act(async () => root?.unmount());
    await mount(
      <FormConfigPanel
        config={CONFIG}
        onChange={() => undefined}
        hasSelectSettings={false}
        {...stage.flags}
      />,
    );
    expect(offered()).toStrictEqual([stage.label]);
  }
  const label = [...document.querySelectorAll("label")].find(
    (element) => element.textContent === i18n.t("demo:formDemo.cascaderSearch"),
  );
  expect(document.getElementById(label?.htmlFor ?? "")?.textContent).toBe(
    i18n.t("common:settings.off"),
  );
});
