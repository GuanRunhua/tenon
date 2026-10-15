// @vitest-environment jsdom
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
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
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
  const text = document.querySelector(selector)?.textContent ?? "";
  return text === "—" ? null : JSON.parse(text);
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
  ]);
});
