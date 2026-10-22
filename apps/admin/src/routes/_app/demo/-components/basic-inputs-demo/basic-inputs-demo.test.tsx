// @vitest-environment jsdom
import { domMax, LazyMotion } from "motion/react";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { BasicInputsDemo } from "./basic-inputs-demo.tsx";

const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

// Mount with the real translation owner and the route's namespace instead of mocking strings.
async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <LazyMotion features={domMax} strict>
          {element}
        </LazyMotion>
      </I18nextProvider>,
    ),
  );
}
// Await native async submission and validation after an actual click.
async function click(element: Element | null) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Clickable element missing");
  }
  await act(async () => {
    element.click();
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}
// Parse a state panel's JSON; a dash means nothing has been submitted yet.
function readPanel(selector: string): unknown {
  const text = document.querySelector(`${selector} [role="group"]`)?.textContent ?? "";
  return text === "" ? null : JSON.parse(text);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("validates the whole model before recording a payload and never shows the password", async () => {
  await mount(<BasicInputsDemo config={{}} />);
  const model = readPanel("[data-demo-model]");
  expect(model).toMatchObject({ nickname: null, password: "••••••••", isAccepted: false });
  expect(model).not.toHaveProperty("bio");
  expect(model).not.toHaveProperty("isSubscribed");
  await click(document.querySelector('button[type="submit"]'));
  expect(readPanel("[data-demo-payload]")).toBeNull();
  // The Terms rule names what to do rather than a generic invalid message.
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe(
    i18n.t("demo:formDemo.basicInputs.acceptedRequired"),
  );
  await click(document.querySelector('[role="checkbox"]'));
  await click(document.querySelector('button[type="submit"]'));
  const payload = readPanel("[data-demo-payload]");
  expect(payload).toMatchObject({ isAccepted: true, password: "••••••••", nickname: null });
  expect(payload).not.toHaveProperty("bio");
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    i18n.t("demo:formDemo.submitted"),
  );
  // A later failed submit takes the success text away; the inspector keeps the last payload.
  await click(document.querySelector('[role="checkbox"]'));
  await click(document.querySelector('button[type="submit"]'));
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe(
    i18n.t("demo:formDemo.basicInputs.acceptedRequired"),
  );
  expect(document.querySelector('[role="status"]')).toBeNull();
  expect(readPanel("[data-demo-payload]")).toStrictEqual(payload);
});

it("shows every member's default read-only display when the form is read-only", async () => {
  await mount(<BasicInputsDemo config={{ readOnly: true }} />);
  const regions = [...document.querySelectorAll(".tenon-form-read-only")].map(
    (region) => region.textContent,
  );
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(regions).toStrictEqual([
    "Sam",
    "sam@example.test",
    empty,
    `••••••••${i18n.t("form.passwordSet")}`,
    "First line\nSecond line",
    empty,
    "No",
    empty,
    "On",
    "Yes",
    "Off",
    empty,
    i18n.t("demo:formDemo.basicInputs.monthly"),
    "0",
    empty,
    i18n.t("form.unmatchedSelection", { value: "legacy" }),
    i18n.t("demo:formDemo.basicInputs.channelSms"),
    i18n.t("demo:formDemo.basicInputs.channelEmail"),
    i18n.t("demo:formDemo.basicInputs.channelEmail"),
    empty,
    empty,
    i18n.t("form.unmatchedSelection", { value: "legacy" }) +
      i18n.t("demo:formDemo.basicInputs.channelEmail") +
      i18n.t("demo:formDemo.basicInputs.groupLocked") +
      i18n.t("form.checkboxGroup.duplicates"),
    i18n.t("form.unmatchedSelection", { value: "false" }) +
      i18n.t("form.unmatchedSelection", { value: '""' }) +
      i18n.t("demo:formDemo.basicInputs.channelEmail") +
      i18n.t("form.unmatchedSelection", { value: "legacy" }) +
      i18n.t("form.checkboxGroup.duplicates"),
    i18n.t("form.unmatchedSelection", { value: "retired" }),
    i18n.t("demo:formDemo.basicInputs.groupLocked"),
    empty,
  ]);
});

it("shows both radio styles and retains primitive, absent and unmatched values on submit/reset", async () => {
  await mount(<BasicInputsDemo config={{}} />);
  expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(6);
  expect(document.querySelectorAll(".tenon-form-radio-segment")).toHaveLength(1);
  expect(readPanel("[data-demo-model]")).toMatchObject({
    channel: null,
    primitive: 0,
    legacyChannel: "legacy",
    cadence: "monthly",
  });
  expect(readPanel("[data-demo-model]")).not.toHaveProperty("optionalChannel");
  await click(document.querySelector('[role="checkbox"]'));
  await click(document.querySelector('button[type="submit"]'));
  expect(readPanel("[data-demo-payload]")).toMatchObject({
    channel: null,
    primitive: 0,
    legacyChannel: "legacy",
  });
  await click(document.querySelector('button[type="reset"]'));
  expect(readPanel("[data-demo-model]")).not.toHaveProperty("optionalChannel");
});

it("shows typed group examples, native count recovery and reset through the shared inspector", async () => {
  await mount(<BasicInputsDemo config={{ checkboxGroup: { orientation: "horizontal" } }} />);
  expect(document.querySelectorAll("[data-form-composite]")).toHaveLength(7);
  expect(readPanel("[data-demo-model]")).toMatchObject({
    methods: ["email"],
    primitiveMethods: [],
    retainedMethods: ["legacy", "email", "email", "locked"],
  });
  expect(readPanel("[data-demo-model]")).not.toHaveProperty("optionalMethods");
  const external = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === i18n.t("demo:formDemo.basicInputs.groupExternal"),
  );
  await click(external ?? null);
  expect(readPanel("[data-demo-model]")).toMatchObject({ methods: ["email", "sms", "legacy"] });
  expect(document.body.textContent).toContain(i18n.t("form.checkboxGroup.maximum", { count: 2 }));
  const methods = document.querySelector('[data-form-name="methods"]');
  const clear = methods?.querySelector('button[type="button"]');
  await click(clear ?? null);
  expect(readPanel("[data-demo-model]")).toMatchObject({ methods: [] });
  expect(document.body.textContent).toContain(i18n.t("form.checkboxGroup.minimum", { count: 1 }));
  await click(document.querySelector('button[type="reset"]'));
  expect(readPanel("[data-demo-model]")).toMatchObject({
    methods: ["email"],
    primitiveMethods: [],
  });
  expect(readPanel("[data-demo-model]")).not.toHaveProperty("optionalMethods");
});
