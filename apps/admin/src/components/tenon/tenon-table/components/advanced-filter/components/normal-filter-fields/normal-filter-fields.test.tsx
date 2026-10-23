// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, queryOptions } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import {
  ReferenceFieldsContext,
  useReferenceFields,
} from "../../../../hooks/use-reference-fields.ts";
import { createReferenceSource } from "../../../../tenon-table.tsx";
import type { ReferenceSource } from "../../../../tenon-table.tsx";
import type { OrdinaryFilterValues } from "../../../../types/list-search.types.ts";
import { useNormalFilterForm } from "../../hooks/use-normal-filter-form.ts";
import { projectNormalFilters } from "../../utils/normal-filter-model.util.ts";
import { NormalFilterFields } from "./normal-filter-fields.tsx";

const CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    "customer.name": z.string(),
    "count[0]": z.number(),
    flag: z.boolean(),
    state: z.enum(["ready"]),
  }),
  fields: {
    "customer.name": { valueType: VALUE_TYPES.TEXT, search: true, sort: true },
    "count[0]": { valueType: VALUE_TYPES.NUMBER, search: true },
    flag: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    state: { valueType: VALUE_TYPES.ENUM, search: true },
  },
  defaultSort: "customer.name",
});
const INITIAL = { "count[0]": 0, flag: false, state: ["ready"] } satisfies OrdinaryFilterValues<
  typeof CONFIG
>;
const LABELS = new Map([
  ["count[0]", "Small"],
  ["customer.name", "Customer long name"],
  ["flag", "Flag"],
  ["state", "Extremely long state name"],
]);
let root: Root | undefined;
const submit = vi.fn<(value: ReturnType<typeof projectNormalFilters>) => void>();
function Harness({ hidden = false, reverse = false } = {}) {
  const form = useNormalFilterForm(CONFIG, INITIAL, (model) =>
    submit(projectNormalFilters(CONFIG.filters, model)),
  );
  const fields = Object.fromEntries(
    Object.entries(CONFIG.filters)
      .filter(([name]) => !hidden || name === "customer.name")
      .sort(([a], [b]) => (reverse ? b.localeCompare(a) : a.localeCompare(b))),
  );
  return (
    <TenonForm form={form}>
      <NormalFilterFields
        form={form}
        fields={fields}
        labelField={(name) => LABELS.get(name) ?? name}
        labelValue={(_name, value) => String(value)}
      />
      <button type="submit">Search</button>
    </TenonForm>
  );
}
beforeEach(() => {
  submit.mockClear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
    return this.closest(".tenon-form-label-text") ? (this.textContent?.length ?? 0) * 10 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, 0, this.matches(".tenon-form-label-tail") ? 0 : 900, 40);
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  document.documentElement.style.removeProperty("font-size");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function render(props = {}) {
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <Harness {...props} />
      </I18nextProvider>,
    ),
  );
}
function text() {
  const input = document.querySelector<HTMLInputElement>('input[name^="text."]');
  if (!input) {
    throw new Error("Expected actual text member");
  }
  return input;
}
function widths() {
  return [...document.querySelectorAll<HTMLElement>("[data-form-field]")].map((row) =>
    row.style.getPropertyValue("--form-label-width"),
  );
}
async function edit() {
  await act(async () => {
    text().focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      text(),
      "Draft",
    );
    text().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}
it("uses the actual rendered column count and root-scaled cap without remounting or losing focus", async () => {
  await render();
  await edit();
  const original = text();
  const grid = document.querySelector<HTMLElement>(".grid");
  if (!grid) {
    throw new Error("Expected generated grid");
  }
  expect(widths()).toStrictEqual(["160px", "160px", "160px", "160px"]);
  await act(async () => {
    grid.style.gridTemplateColumns = "300px 300px";
    window.dispatchEvent(new Event("resize"));
  });
  expect(widths()).toStrictEqual(["50px", "160px", "50px", "160px"]);
  await act(async () => {
    grid.style.gridTemplateColumns = "300px 300px 300px";
    document.documentElement.style.fontSize = "20px";
    window.dispatchEvent(new Event("resize"));
  });
  expect(widths()).toStrictEqual(["200px", "180px", "40px", "200px"]);
  expect(text()).toBe(original);
  expect(document.activeElement).toBe(original);
  expect(text().value).toBe("Draft");
});
it("retains all configured values through hide, reorder and show while raw keys never become native paths", async () => {
  await render();
  await edit();
  const original = text();
  expect(original.name).not.toContain("customer.name");
  await render({ hidden: true });
  expect(text()).toBe(original);
  expect(document.activeElement).toBe(original);
  expect(text().value).toBe("Draft");
  await act(async () =>
    document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click(),
  );
  await vi.waitFor(() =>
    expect(submit).toHaveBeenLastCalledWith({ ...INITIAL, "customer.name": "Draft" }),
  );
  await render({ reverse: true });
  expect(text()).toBe(original);
  expect(text().value).toBe("Draft");
  const number = document.querySelector<HTMLInputElement>('input[name^="number."]');
  expect(number?.value).toBe("0");
  expect(document.querySelector('[data-slot="combobox-chips"]')?.textContent).toContain("ready");
});

const REFERENCE_CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    text: z.string(),
    count: z.number(),
    flag: z.boolean(),
    actor: z.uuid().nullable(),
  }),
  fields: {
    text: { valueType: VALUE_TYPES.TEXT, search: true, sort: true },
    count: { valueType: VALUE_TYPES.NUMBER, search: true },
    flag: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    actor: { valueType: VALUE_TYPES.REFERENCE, search: true },
  },
  defaultSort: "text",
});
function ReferenceHarness({ source }: { source: ReferenceSource }) {
  const form = useNormalFilterForm(REFERENCE_CONFIG, { count: 0, flag: false }, (model) =>
    submit(projectNormalFilters(REFERENCE_CONFIG.filters, model)),
  );
  const references = useReferenceFields(REFERENCE_CONFIG.filters, { actor: source });
  return (
    <ReferenceFieldsContext value={references}>
      <TenonForm form={form}>
        <NormalFilterFields
          form={form}
          fields={REFERENCE_CONFIG.filters}
          labelField={(name) => name}
          labelValue={(_name, value) => String(value)}
        />
        <button type="submit">Search</button>
      </TenonForm>
    </ReferenceFieldsContext>
  );
}
it("switches a reference permission source without resetting sibling drafts, zero, false or focus", async () => {
  const read = vi.fn<() => Promise<{ id: string; label: string }[]>>(async () => [
    { id: "019a17e4-3c4b-7000-8000-000000000001", label: "Directory actor" },
  ]);
  const privileged = createReferenceSource({
    getQueryOptions: () => queryOptions({ queryKey: ["private-directory"], queryFn: read }),
    transform: (options) => ({ options }),
  });
  const anonymous = createReferenceSource({
    nullOption: { id: "@null", label: "Anonymous" },
    getQueryOptions: () =>
      queryOptions({
        queryKey: ["local-anonymous"],
        queryFn: async () => [],
        initialData: [],
        enabled: false,
      }),
    transform: (options) => ({ options }),
  });
  const cache = new QueryClient();
  const i18n = createI18n();
  const show = async (source: ReferenceSource) =>
    act(async () =>
      root?.render(
        <I18nextProvider i18n={i18n}>
          <QueryClientProvider client={cache}>
            <ReferenceHarness source={source} />
          </QueryClientProvider>
        </I18nextProvider>,
      ),
    );
  await show(privileged);
  await edit();
  const original = text();
  await show(anonymous);
  expect(text()).toBe(original);
  expect(document.activeElement).toBe(original);
  expect(original.value).toBe("Draft");
  expect(document.querySelector<HTMLInputElement>('input[name^="number."]')?.value).toBe("0");
  await act(async () =>
    document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click(),
  );
  await vi.waitFor(() =>
    expect(submit).toHaveBeenCalledWith({ text: "Draft", count: 0, flag: false }),
  );
  expect(read).not.toHaveBeenCalled();
  cache.clear();
});
