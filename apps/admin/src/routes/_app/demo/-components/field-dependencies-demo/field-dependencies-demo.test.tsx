// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { FieldDependenciesDemo } from "./field-dependencies-demo.tsx";

const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

// Real native forms and an isolated Query cache exercise the production Demo entry.
async function mount(config: TenonFormConfig = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <FieldDependenciesDemo config={config} />
        </QueryClientProvider>
      </I18nextProvider>,
    ),
  );
}

// Await native async validation and Query observer notifications after user actions.
async function settle(action: () => void) {
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
function button(text: string) {
  const element = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === text,
  );
  if (!element) {
    throw new Error(`Button missing: ${text}`);
  }
  return element;
}
async function click(text: string) {
  await settle(() => button(text).click());
}
function model(): unknown {
  return JSON.parse(
    document.querySelector('[data-demo-model] [role="group"]')?.textContent ?? "null",
  );
}
function payload(): unknown {
  const value = document.querySelector('[data-demo-payload] [role="group"]')?.textContent;
  return value === undefined ? null : JSON.parse(value);
}
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input missing: ${name}`);
  }
  return element;
}
function combobox(label: string) {
  const element = [...document.querySelectorAll<HTMLInputElement>('input[role="combobox"]')].find(
    (item) =>
      document.getElementById(item.getAttribute("aria-labelledby") ?? "")?.textContent === label,
  );
  if (!element) {
    throw new Error(`Combobox missing: ${label}`);
  }
  return element;
}
async function chooseField(label: string, option: string) {
  const control = combobox(label);
  await settle(() => {
    control.focus();
    control.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  const item = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent === option,
  );
  if (!item) {
    throw new Error(`Option missing: ${option}`);
  }
  await settle(() => item.click());
}
async function chooseTool(label: string, option: string) {
  const fieldLabel = [...document.querySelectorAll("label")].find(
    (item) => item.textContent === label,
  );
  const control = document.getElementById(fieldLabel?.htmlFor ?? "");
  if (!(control instanceof HTMLButtonElement)) {
    throw new Error(`Tool missing: ${label}`);
  }
  await settle(() => control.click());
  const item = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent === option,
  );
  if (!item) {
    throw new Error(`Tool option missing: ${option}`);
  }
  await settle(() => item.click());
}
async function typeText(name: string, value: string) {
  const control = input(name);
  await settle(() => {
    control.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(control, value);
    control.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  vi.useRealTimers();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("cancels pending scenario writes before removing their rows", async () => {
  await mount();
  await click("Array amounts and timing");
  vi.useFakeTimers();
  await act(async () => button("Update three times").click());
  for (let remaining = 2; remaining > 0; remaining -= 1) {
    const remove = document.querySelector('button[aria-label="Remove row 1"]');
    if (!(remove instanceof HTMLButtonElement)) {
      throw new Error("Remove row missing");
    }
    await act(async () => remove.click());
  }
  expect(model()).toMatchObject({ items: [] });
  await act(async () => vi.advanceTimersByTime(200));
  expect(model()).toMatchObject({ items: [] });
});

it("keeps the prerequisite disabled and preserves complete hydrate/reset pairs", async () => {
  await mount();
  expect(combobox("City").disabled).toBe(true);
  expect(document.body.textContent).toContain("Choose a country first.");
  await click("Fill Australia / Sydney");
  expect(model()).toStrictEqual({ address: { country: "AU", city: "SYD" } });
  expect(combobox("City").value).toBe("Sydney");
  await click("Reset");
  expect(model()).toStrictEqual({ address: { country: null, city: null } });
  expect(combobox("City").disabled).toBe(true);
});

it("uses a synchronous native listener for clearing while static option changes keep caller ownership", async () => {
  await mount();
  await chooseTool("Option source", "Static options");
  await click("Fill Australia / Sydney");
  await chooseField("Country", "Singapore");
  expect(model()).toStrictEqual({ address: { country: "SG", city: null } });
  await chooseField("City", "Singapore");
  await click("Submit example");
  expect(payload()).toStrictEqual({ address: { country: "SG", city: "SIN" } });
});

it("keeps hidden validation and its recovery entry, while native unmount stops field validation", async () => {
  await mount();
  await click("Conditions and validation");
  const toggle = document.querySelector('[role="switch"]');
  if (!(toggle instanceof HTMLElement)) {
    throw new Error("Invoice switch missing");
  }
  await settle(() => toggle.click());
  expect(document.querySelector('input[name="taxId"]')).toBeNull();
  await click("Submit example");
  expect(payload()).toBeNull();
  expect(document.querySelector('[data-slot="form-summary"]')?.textContent).toContain(
    "Tax identifier",
  );
  await click("Show invoice field");
  await settle(() => toggle.click());
  await chooseTool("When invoice is off", "Return null: unmount the field");
  await click("Submit example");
  expect(payload()).toMatchObject({ invoiceEnabled: false, taxId: "", amount: 350 });
  await settle(() => toggle.click());
  await typeText("taxId", "TAX-001");
  await settle(() => toggle.click());
  await click("Submit example");
  expect(payload()).toMatchObject({ invoiceEnabled: false, taxId: "TAX-001", amount: 350 });
});

it("revalidates a lower bound without clamping 350 and focuses the invalid NumberInput on submission", async () => {
  await mount();
  await click("Conditions and validation");
  await typeText("taxId", "TAX-001");
  await click("Lower maximum without touching fields");
  expect(model()).toMatchObject({ plan: "basic", amount: 350 });
  expect(input("amount").getAttribute("aria-invalid")).not.toBe("true");
  await click("Submit example");
  expect(payload()).toBeNull();
  expect(input("amount").getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(input("amount"));
  expect(document.body.textContent).toContain("Current value 350 is preserved.");
});

it("explains a hidden-only validation failure and focuses its control after recovery", async () => {
  await mount();
  await click("Conditions and validation");
  await typeText("amount", "50");
  const toggle = document.querySelector('[role="switch"]');
  if (!(toggle instanceof HTMLElement)) {
    throw new Error("Invoice switch missing");
  }
  await settle(() => toggle.click());
  expect(document.querySelector('input[name="taxId"]')).toBeNull();
  expect(document.querySelector('[role="alert"]')).toBeNull();
  await click("Submit example");
  expect(payload()).toBeNull();
  expect(document.querySelector('[role="alert"]')?.textContent).toContain(
    "Tax identifier is required. Show the invoice field to enter it.",
  );
  await click("Show invoice field");
  expect(document.activeElement).toBe(input("taxId"));
  expect(input("taxId").value).toBe("");
  expect(model()).toMatchObject({ invoiceEnabled: true, taxId: "", amount: 50 });
});

it("publishes selected amounts after quiet while raw model changes immediately and raw null fixtures stay separate", async () => {
  await mount();
  await click("Array amounts and timing");
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  await chooseTool("Update mode", "Debounce");
  await typeText("items[0].amount", "100");
  expect(model()).toMatchObject({ items: [{ amount: 100 }, { amount: 200 }] });
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  await act(async () => new Promise((resolve) => setTimeout(resolve, 650)));
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("300");
  expect(document.querySelector("[data-demo-raw-projection]")?.textContent).toContain(
    "[10, undefined, null, undefined, null]",
  );
  await chooseTool("Data fixture", "Exact path with a null ancestor");
  expect(document.querySelector("[data-demo-raw-projection]")?.textContent).toContain(
    '"address.country": null',
  );
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("300");
});

it("keeps every raw row value through native reorder/remove and inherits read-only NumberInput presentation", async () => {
  await mount();
  await click("Array amounts and timing");
  const move = document.querySelector('button[aria-label="Move row 2 up"]');
  if (!(move instanceof HTMLButtonElement)) {
    throw new Error("Move row missing");
  }
  await settle(() => move.click());
  expect(model()).toMatchObject({
    items: [
      { id: "line-2", amount: 200 },
      { id: "line-1", amount: 150 },
    ],
  });
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  const remove = document.querySelector('button[aria-label="Remove row 1"]');
  if (!(remove instanceof HTMLButtonElement)) {
    throw new Error("Remove row missing");
  }
  await settle(() => remove.click());
  expect(model()).toMatchObject({ items: [{ id: "line-1", amount: 150 }] });
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("150");
  await act(async () => root?.unmount());
  await mount({ readOnly: true });
  await click("Array amounts and timing");
  expect(document.querySelector('input[name="items[0].amount"]')).toBeNull();
  expect(model()).toMatchObject({ items: [{ amount: 150 }, { amount: 200 }] });
});

it("announces the native remaining row count after each removal", async () => {
  await mount();
  await click("Array amounts and timing");
  const remainingCounts = [1, 0];
  expect(remainingCounts).toHaveLength(2);
  for (const count of remainingCounts) {
    const remove = document.querySelector('button[aria-label="Remove row 1"]');
    if (!(remove instanceof HTMLButtonElement)) {
      throw new Error("Remove row missing");
    }
    await settle(() => remove.click());
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      `Row removed. Rows remaining: ${count}.`,
    );
  }
  expect(model()).toMatchObject({ items: [] });
});
