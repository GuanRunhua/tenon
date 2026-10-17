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

it("offers the Select virtual list setting only on a stage with Select fields", async () => {
  await mount(<FormConfigPanel config={{}} onChange={() => undefined} hasSelectSettings={false} />);
  const selectVirtual = i18n.t("demo:formDemo.selectVirtual");
  expect(controlLabels()).toContain(i18n.t("demo:formDemo.description"));
  expect(controlLabels()).not.toContain(selectVirtual);
  await act(async () => root?.unmount());
  await mount(<FormConfigPanel config={{}} onChange={() => undefined} hasSelectSettings />);
  expect(controlLabels()).toContain(selectVirtual);
});

it("shows the Radio style setting only for Basic inputs and translates its current value", async () => {
  await mount(<FormConfigPanel config={{}} onChange={() => undefined} hasSelectSettings={false} />);
  expect(controlLabels()).not.toContain(i18n.t("demo:formDemo.radioGroupStyle"));
  await act(async () => root?.unmount());
  await mount(
    <FormConfigPanel
      config={{ radioGroup: { optionStyle: "segment" } }}
      onChange={() => undefined}
      hasSelectSettings={false}
      hasRadioSettings
    />,
  );
  expect(controlLabels()).toContain(i18n.t("demo:formDemo.radioGroupStyle"));
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.segmentStyle"));
});

it("shows Checkbox orientation only for Basic inputs and preserves its independent leaf", async () => {
  await mount(<FormConfigPanel config={{}} onChange={() => undefined} hasSelectSettings={false} />);
  expect(controlLabels()).not.toContain(i18n.t("demo:formDemo.checkboxGroupOrientation"));
  await act(async () => root?.unmount());
  await mount(
    <FormConfigPanel
      config={{
        checkboxGroup: { orientation: "horizontal" },
        radioGroup: { optionStyle: "segment" },
      }}
      onChange={() => undefined}
      hasSelectSettings={false}
      hasCheckboxGroupSettings
    />,
  );
  expect(controlLabels()).toContain(i18n.t("demo:formDemo.checkboxGroupOrientation"));
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.horizontalChoices"));
  expect(controlLabels()).not.toContain(i18n.t("demo:formDemo.radioGroupStyle"));
});

it("shows Upload admission defaults only on the Upload stage", async () => {
  await mount(<FormConfigPanel config={{}} onChange={() => undefined} hasSelectSettings={false} />);
  expect(controlLabels()).not.toContain(i18n.t("demo:formDemo.uploadAccept"));
  await act(async () => root?.unmount());
  await mount(
    <FormConfigPanel
      config={{ upload: { accept: "", maxFileSize: null, maxFileCount: 0, concurrency: 1 } }}
      onChange={() => undefined}
      hasSelectSettings={false}
      hasUploadSettings
    />,
  );
  for (const label of ["uploadAccept", "uploadCount", "uploadSize", "uploadConcurrency"] as const) {
    expect(controlLabels()).toContain(i18n.t(`demo:formDemo.${label}`));
  }
  expect(document.body.textContent).toContain(i18n.t("demo:formDemo.uploadUnlimited"));
});

it("offers only Cascader search on its stage and retains an explicit false", async () => {
  await mount(
    <FormConfigPanel
      config={{ cascader: { showSearch: false } }}
      hasSelectSettings={false}
      hasCascaderSettings
      onChange={() => undefined}
    />,
  );
  expect(controlLabels()).toContain(i18n.t("demo:formDemo.cascaderSearch"));
  expect(controlLabels()).not.toContain(i18n.t("demo:formDemo.selectVirtual"));
  const label = [...document.querySelectorAll("label")].find(
    (label) => label.textContent === i18n.t("demo:formDemo.cascaderSearch"),
  );
  expect(document.getElementById(label?.htmlFor ?? "")?.textContent).toBe(
    i18n.t("common:settings.off"),
  );
});
