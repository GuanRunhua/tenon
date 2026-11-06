import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { FormConfigPanel } from "./form-config-panel.tsx";

const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

function controlLabels() {
  return [...document.querySelectorAll('[role="group"] label')].map((label) => label.textContent);
}

afterEach(() => {
  vi.restoreAllMocks();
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
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <FormConfigPanel config={CONFIG} onChange={() => undefined} hasSelectSettings={false} />
    </I18nextProvider>,
  );
  expect(controlLabels()).toContain(i18n.t("demo:formDemo.description"));
  expect(offered()).toStrictEqual([]);
  for (const stage of STAGE_SETTINGS) {
    await screen.rerender(
      <I18nextProvider i18n={i18n}>
        <FormConfigPanel
          config={CONFIG}
          onChange={() => undefined}
          hasSelectSettings={false}
          {...stage.flags}
        />
      </I18nextProvider>,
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
