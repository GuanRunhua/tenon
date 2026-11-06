import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { FieldDependenciesDemo } from "./field-dependencies-demo.tsx";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
// Inspect the real JSON viewer so absent fields and native values stay observable.
const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

// Real native forms and an isolated Query cache exercise the production Demo entry.

// The open list's option with this text, once the list has rendered it.
function model(): unknown {
  return JSON.parse(
    page.getByRole("group", { name: "Current model", exact: true }).elements()[0]?.textContent ??
      "null",
  );
}
function payload(): unknown {
  const value = page
    .getByRole("group", { name: "Last submitted payload", exact: true })
    .elements()[0]?.textContent;
  return value === undefined ? null : JSON.parse(value);
}
function input(name: "amount" | "taxId" | "items[0].amount") {
  const label =
    name === "items[0].amount"
      ? i18n.t("demo:formDemo.dependencyFields.rowAmount", { index: 1 })
      : i18n.t(`demo:formDemo.dependencyFields.${name}`);
  const element = page.getByRole("textbox", { name: label, exact: true }).element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input missing: ${name}`);
  }
  return element;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  queryClient.clear();
});

it("cancels pending scenario writes before removing their rows", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: "Array amounts and timing", exact: true }),
  );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(page.getByRole("button", { name: "Update three times", exact: true }));
  for (let remaining = 2; remaining > 0; remaining -= 1) {
    const remove = page.getByRole("button", { name: "Remove row 1", exact: true }).element();
    if (!(remove instanceof HTMLButtonElement)) {
      throw new Error("Remove row missing");
    }
    await userEvent.click(remove);
  }
  expect(model()).toMatchObject({ items: [] });
  await vi.advanceTimersByTimeAsync(200);
  vi.useRealTimers();
  expect(model()).toMatchObject({ items: [] });
});

it("keeps the prerequisite disabled and preserves complete hydrate/reset pairs", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("combobox", { name: "City", exact: true })).toBeDisabled();
  expect(document.body.textContent).toContain("Choose a country first.");
  await userEvent.click(page.getByRole("button", { name: "Fill Australia / Sydney", exact: true }));
  await expect
    .element(page.getByRole("combobox", { name: "City", exact: true }))
    .toHaveValue("Sydney");
  expect(model()).toStrictEqual({ address: { country: "AU", city: "SYD" } });
  await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
  await expect.poll(() => model()).toStrictEqual({ address: { country: null, city: null } });
  await expect.element(page.getByRole("combobox", { name: "City", exact: true })).toBeDisabled();
});

it("uses a synchronous native listener for clearing while static option changes keep caller ownership", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(page.getByLabelText("Option source", { exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Static options", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Fill Australia / Sydney", exact: true }));
  await userEvent.click(page.getByRole("combobox", { name: "Country", exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Singapore", exact: true }));
  await expect.poll(() => model()).toStrictEqual({ address: { country: "SG", city: null } });
  await userEvent.click(page.getByRole("combobox", { name: "City", exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Singapore", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => payload()).toStrictEqual({ address: { country: "SG", city: "SIN" } });
});

it("revalidates a lower bound without clamping 350 and focuses the invalid NumberInput on submission", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: "Conditions and validation", exact: true }),
  );
  await userEvent.click(input("taxId"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "TAX-001");
  await userEvent.click(
    page.getByRole("button", { name: "Lower maximum without touching fields", exact: true }),
  );
  await expect.poll(() => model()).toMatchObject({ plan: "basic", amount: 350 });
  expect(input("amount").getAttribute("aria-invalid")).not.toBe("true");
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect.poll(() => document.activeElement).toBe(input("amount"));
  expect(payload()).toBeNull();
  expect(input("amount").getAttribute("aria-invalid")).toBe("true");
  expect(document.body.textContent).toContain("Current value 350 is preserved.");
});

it("explains a hidden-only validation failure, focuses its control after recovery, and submits once the field unmounts", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: "Conditions and validation", exact: true }),
  );
  await userEvent.click(input("amount"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}" + "50");
  const toggle = page.getByRole("switch").elements()[0] ?? null;
  if (!(toggle instanceof HTMLElement)) {
    throw new Error("Invoice switch missing");
  }
  await userEvent.click(toggle);
  await expect
    .poll(
      () =>
        page
          .getByRole("textbox", {
            name: i18n.t("demo:formDemo.dependencyFields.taxId"),
            exact: true,
          })
          .elements()[0] ?? null,
    )
    .toBeNull();
  expect(page.getByRole("alert").elements()[0] ?? null).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => (page.getByRole("alert").elements()[0] ?? null)?.textContent)
    .toContain("Tax identifier is required. Show the invoice field to enter it.");
  expect(payload()).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Show invoice field", exact: true }));
  await expect.poll(() => document.activeElement).toBe(input("taxId"));
  expect(input("taxId").value).toBe("");
  expect(model()).toMatchObject({ invoiceEnabled: true, taxId: "", amount: 50 });
  // Unmounted instead of hidden, the field stops validating and its value is still submitted.
  await userEvent.click(page.getByLabelText("When invoice is off", { exact: true }));
  await userEvent.click(
    page.getByRole("option", { name: "Return null: unmount the field", exact: true }),
  );
  await userEvent.click(toggle);
  await userEvent.click(page.getByRole("button", { name: "Submit example", exact: true }));
  await expect
    .poll(() => payload())
    .toMatchObject({ invoiceEnabled: false, taxId: "", amount: 50 });
});

it("totals through the chosen Update mode and loads the chosen Data fixture", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: "Array amounts and timing", exact: true }),
  );
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  await userEvent.click(page.getByLabelText("Update mode", { exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Debounce", exact: true }));
  // The total waits for the demo's interval of quiet after the last edit.
  const interval = Number(
    page
      .getByRole("spinbutton", { name: "Interval ms", exact: true })
      .element()
      .getAttribute("value"),
  );
  expect(interval).toBeGreaterThan(0);
  let editedAt = Number.POSITIVE_INFINITY;
  let publishedAt = 0;
  input("items[0].amount").addEventListener("input", () => {
    editedAt = performance.now();
  });
  // The inspector changes when the actual debounced projection publishes.
  const total = document.querySelector("[data-demo-total]");
  if (!total) {
    throw new Error("Missing total");
  }
  const observer = new MutationObserver(() => {
    if (total.textContent === "300") {
      publishedAt = performance.now();
    }
  });
  observer.observe(total, { childList: true, subtree: true, characterData: true });
  await userEvent.click(input("items[0].amount"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}100");
  await expect.poll(() => total.textContent).toBe("300");
  observer.disconnect();
  expect(publishedAt - editedAt).toBeGreaterThanOrEqual(interval);
  // Raw projection tools live in their own disclosure.
  await userEvent.click(
    page.getByText(i18n.t("demo:formDemo.dependencyFields.rawTitle"), { exact: true }),
  );
  await userEvent.click(page.getByLabelText("Data fixture", { exact: true }));
  await userEvent.click(
    page.getByRole("option", { name: "Exact path with a null ancestor", exact: true }),
  );
  await expect
    .poll(() => document.querySelector("[data-demo-raw-projection]")?.textContent)
    .toContain('"address.country": null');
  await expect.poll(() => document.querySelector("[data-demo-total]")?.textContent).toBe("300");
});

it("moves and removes rows through the demo's row buttons, keeping the total", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: "Array amounts and timing", exact: true }),
  );
  const move = page.getByRole("button", { name: "Move row 2 up", exact: true }).element();
  if (!(move instanceof HTMLButtonElement)) {
    throw new Error("Move row missing");
  }
  await userEvent.click(move);
  await expect
    .poll(() => model())
    .toMatchObject({
      items: [
        { id: "line-2", amount: 200 },
        { id: "line-1", amount: 150 },
      ],
    });
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("350");
  const remove = page.getByRole("button", { name: "Remove row 1", exact: true }).element();
  if (!(remove instanceof HTMLButtonElement)) {
    throw new Error("Remove row missing");
  }
  await userEvent.click(remove);
  await expect.poll(() => model()).toMatchObject({ items: [{ id: "line-1", amount: 150 }] });
  expect(document.querySelector("[data-demo-total]")?.textContent).toBe("150");
});

it("announces the native remaining row count after each removal", async () => {
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <FieldDependenciesDemo config={{}} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: "Array amounts and timing", exact: true }),
  );
  const remainingCounts = [1, 0];
  expect(remainingCounts).toHaveLength(2);
  for (const count of remainingCounts) {
    const remove = page.getByRole("button", { name: "Remove row 1", exact: true }).element();
    if (!(remove instanceof HTMLButtonElement)) {
      throw new Error("Remove row missing");
    }
    await userEvent.click(remove);
    await expect
      .poll(() => (page.getByRole("status").elements()[0] ?? null)?.textContent)
      .toBe(`Row removed. Rows remaining: ${count}.`);
  }
  expect(model()).toMatchObject({ items: [] });
});
