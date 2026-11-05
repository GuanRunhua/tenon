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

// Runs a user action and lets React commit what it caused.
async function run(action: () => void) {
  await act(async () => action());
}
// Lets native async validation and Query observer notifications run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
// The open list's option with this text, once the list has rendered it.
async function option(text: string) {
  let item: HTMLElement | undefined;
  await settle(() => {
    item = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (element) => element.textContent === text,
    );
    expect(item).toBeDefined();
  });
  if (!item) {
    throw new Error(`Option missing: ${text}`);
  }
  return item;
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
  await run(() => button(text).click());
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
async function chooseField(label: string, choice: string) {
  const control = combobox(label);
  await run(() => {
    control.focus();
    control.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  const item = await option(choice);
  await run(() => item.click());
}
async function chooseTool(label: string, choice: string) {
  const fieldLabel = [...document.querySelectorAll("label")].find(
    (item) => item.textContent === label,
  );
  const control = document.getElementById(fieldLabel?.htmlFor ?? "");
  if (!(control instanceof HTMLButtonElement)) {
    throw new Error(`Tool missing: ${label}`);
  }
  await run(() => control.click());
  const item = await option(choice);
  await run(() => item.click());
}
async function typeText(name: string, value: string) {
  const control = input(name);
  await run(() => {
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
  await settle(() => expect(combobox("City").value).toBe("Sydney"));
  expect(model()).toStrictEqual({ address: { country: "AU", city: "SYD" } });
  await click("Reset");
  await settle(() => expect(model()).toStrictEqual({ address: { country: null, city: null } }));
  expect(combobox("City").disabled).toBe(true);
});

it("uses a synchronous native listener for clearing while static option changes keep caller ownership", async () => {
  await mount();
  await chooseTool("Option source", "Static options");
  await click("Fill Australia / Sydney");
  await chooseField("Country", "Singapore");
  await settle(() => expect(model()).toStrictEqual({ address: { country: "SG", city: null } }));
  await chooseField("City", "Singapore");
  await click("Submit example");
  await settle(() => expect(payload()).toStrictEqual({ address: { country: "SG", city: "SIN" } }));
});

it("revalidates a lower bound without clamping 350 and focuses the invalid NumberInput on submission", async () => {
  await mount();
  await click("Conditions and validation");
  await typeText("taxId", "TAX-001");
  await click("Lower maximum without touching fields");
  await settle(() => expect(model()).toMatchObject({ plan: "basic", amount: 350 }));
  expect(input("amount").getAttribute("aria-invalid")).not.toBe("true");
  await click("Submit example");
  await settle(() => expect(document.activeElement).toBe(input("amount")));
  expect(payload()).toBeNull();
  expect(input("amount").getAttribute("aria-invalid")).toBe("true");
  expect(document.body.textContent).toContain("Current value 350 is preserved.");
});

it("explains a hidden-only validation failure, focuses its control after recovery, and submits once the field unmounts", async () => {
  await mount();
  await click("Conditions and validation");
  await typeText("amount", "50");
  const toggle = document.querySelector('[role="switch"]');
  if (!(toggle instanceof HTMLElement)) {
    throw new Error("Invoice switch missing");
  }
  await run(() => toggle.click());
  await settle(() => expect(document.querySelector('input[name="taxId"]')).toBeNull());
  expect(document.querySelector('[role="alert"]')).toBeNull();
  await click("Submit example");
  await settle(() =>
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "Tax identifier is required. Show the invoice field to enter it.",
    ),
  );
  expect(payload()).toBeNull();
  await click("Show invoice field");
  await settle(() => expect(document.activeElement).toBe(input("taxId")));
  expect(input("taxId").value).toBe("");
  expect(model()).toMatchObject({ invoiceEnabled: true, taxId: "", amount: 50 });
  // Unmounted instead of hidden, the field stops validating and its value is still submitted.
  await chooseTool("When invoice is off", "Return null: unmount the field");
  await run(() => toggle.click());
  await click("Submit example");
  await settle(() =>
    expect(payload()).toMatchObject({ invoiceEnabled: false, taxId: "", amount: 50 }),
  );
});

it("totals through the chosen Update mode and loads the chosen Data fixture", async () => {
  await mount();
  await click("Array amounts and timing");
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  await chooseTool("Update mode", "Debounce");
  // The total waits for the demo's interval of quiet after the last edit.
  const interval = Number(
    document.querySelector<HTMLInputElement>('input[aria-describedby="dependency-interval-hint"]')
      ?.value,
  );
  expect(interval).toBeGreaterThan(0);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await typeText("items[0].amount", "100");
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  await act(async () => vi.advanceTimersByTimeAsync(interval));
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("300");
  vi.useRealTimers();
  await chooseTool("Data fixture", "Exact path with a null ancestor");
  await settle(() =>
    expect(document.querySelector("[data-demo-raw-projection]")?.textContent).toContain(
      '"address.country": null',
    ),
  );
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("300");
});

it("moves and removes rows through the demo's row buttons, keeping the total", async () => {
  await mount();
  await click("Array amounts and timing");
  const move = document.querySelector('button[aria-label="Move row 2 up"]');
  if (!(move instanceof HTMLButtonElement)) {
    throw new Error("Move row missing");
  }
  await run(() => move.click());
  await settle(() =>
    expect(model()).toMatchObject({
      items: [
        { id: "line-2", amount: 200 },
        { id: "line-1", amount: 150 },
      ],
    }),
  );
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  const remove = document.querySelector('button[aria-label="Remove row 1"]');
  if (!(remove instanceof HTMLButtonElement)) {
    throw new Error("Remove row missing");
  }
  await run(() => remove.click());
  await settle(() => expect(model()).toMatchObject({ items: [{ id: "line-1", amount: 150 }] }));
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("150");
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
    await run(() => remove.click());
    await settle(() =>
      expect(document.querySelector('[role="status"]')?.textContent).toBe(
        `Row removed. Rows remaining: ${count}.`,
      ),
    );
  }
  expect(model()).toMatchObject({ items: [] });
});
