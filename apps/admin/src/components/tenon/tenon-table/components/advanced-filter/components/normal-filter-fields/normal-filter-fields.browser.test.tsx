import { QueryClient, QueryClientProvider, queryOptions } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import {
  ReferenceFieldsContext,
  useReferenceFields,
} from "../../../../hooks/use-reference-fields.ts";
import { createReferenceSource } from "../../../../tenon-table.tsx";
import type { ReferenceSource } from "../../../../tenon-table.tsx";
import type { NormalFilterValues } from "../../../../types/list-search.types.ts";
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
const INITIAL = { "count[0]": 0, flag: false, state: ["ready"] } satisfies NormalFilterValues<
  typeof CONFIG
>;
// The state label is wider than the label cap at both root sizes; the others are narrower.
const LABELS = new Map([
  ["count[0]", "Small"],
  ["customer.name", "Customer name"],
  ["flag", "Flag"],
  ["state", "Extremely long state name for filtering"],
]);
// Custom boolean labels, as Users' 2FA column supplies through filterLabels.
const VALUE_LABELS = new Map<string | boolean, string>([
  [true, "Enabled"],
  [false, "Off"],
]);
const submit = vi.fn<(value: ReturnType<typeof projectNormalFilters>) => void>();
const i18n = createI18n();

// AdvancedFilter's panel is the named container whose width sets the column count.
function Frame({
  width = 600,
  rootFontSizePx = null,
  children,
}: {
  width?: number;
  rootFontSizePx?: number | null;
  children: ReactNode;
}) {
  const config = useMemo(() => ({ tokens: { typography: { rootFontSizePx } } }), [rootFontSizePx]);
  return (
    <I18nextProvider i18n={i18n}>
      <TenonConfigProvider config={config}>
        <div className="@container/normal-filter" style={{ width }}>
          {children}
        </div>
      </TenonConfigProvider>
    </I18nextProvider>
  );
}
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
        labelValue={(_name, value) => VALUE_LABELS.get(value) ?? String(value)}
      />
      <button type="submit">Search</button>
    </TenonForm>
  );
}
beforeEach(async () => {
  submit.mockClear();
  await page.viewport(1400, 900);
});
afterEach(() => {
  document.documentElement.style.removeProperty("font-size");
});

const text = page.getByRole("textbox", { name: "Customer name" });
const search = page.getByRole("button", { name: "Search" });
// Each row publishes its shared label column width for the stylesheet.
function widths() {
  return [...document.querySelectorAll<HTMLElement>("[data-form-field]")].map((row) =>
    Number.parseFloat(row.style.getPropertyValue("--form-label-width")),
  );
}
// The left edge of each row's control track (the row's second child, after the label track),
// which a shared label width aligns within one column.
function controlLefts() {
  return [...document.querySelectorAll<HTMLElement>("[data-form-field]")].map((row) => {
    const control = row.children[1];
    if (!control) {
      throw new Error("Expected a control track beside the label");
    }
    return control.getBoundingClientRect().left;
  });
}

it("uses the actual rendered column count and root-scaled cap without remounting or losing focus", async () => {
  const screen = await render(
    <Frame width={600}>
      <Harness />
    </Frame>,
  );
  await userEvent.fill(text, "Draft");
  const original = text.element();
  // One column: every row shares the capped width of the widest label.
  await expect.poll(widths).toStrictEqual([160, 160, 160, 160]);
  // Two columns: Small and Flag share the first, the two long labels the capped second. The
  // container is wide enough for both columns to keep their labels beside the controls.
  await screen.rerender(
    <Frame width={1000}>
      <Harness />
    </Frame>,
  );
  await expect.poll(() => widths()[0]).toBeLessThan(160);
  const [first, second, third, fourth] = widths();
  expect(second).toBe(160);
  expect(first).toBeLessThan(160);
  expect(third).toBe(first);
  expect(fourth).toBe(second);
  const twoColumns = controlLefts();
  expect(twoColumns).toHaveLength(4);
  expect(twoColumns[1]).toBeGreaterThan(twoColumns[0] ?? Number.POSITIVE_INFINITY);
  expect(twoColumns[2]).toBe(twoColumns[0]);
  expect(twoColumns[3]).toBe(twoColumns[1]);
  // Three columns at a 20px root: the cap grows to 200px; Small shares the long label's column.
  await screen.rerender(
    <Frame width={1300} rootFontSizePx={20}>
      <Harness />
    </Frame>,
  );
  // Small moves from the narrow first column into the long label's; Flag gets its own.
  await expect
    .poll(() => {
      const [small, customer = 0, flag = 0, state] = widths();
      return small === 200 && state === 200 && flag < customer && customer < 200;
    })
    .toBe(true);
  const [small, customer, flag, state] = widths();
  expect(state).toBe(200);
  expect(customer).toBeLessThan(200);
  expect(flag).toBeLessThan(customer ?? 0);
  expect(text.element()).toBe(original);
  await expect.element(text).toHaveFocus();
  await expect.element(text).toHaveValue("Draft");
  expect(small).toBe(200);
});

it("retains all configured values through hide, reorder and show while raw keys never become native paths", async () => {
  const screen = await render(
    <Frame>
      <Harness />
    </Frame>,
  );
  await userEvent.fill(text, "Draft");
  const original = text.element();
  expect(original.getAttribute("name")).not.toContain("customer.name");
  await screen.rerender(
    <Frame>
      <Harness hidden />
    </Frame>,
  );
  await expect.element(page.getByRole("textbox", { name: "Small" })).not.toBeInTheDocument();
  expect(text.element()).toBe(original);
  await expect.element(text).toHaveFocus();
  await expect.element(text).toHaveValue("Draft");
  await userEvent.click(search);
  await expect
    .poll(() => submit.mock.lastCall)
    .toStrictEqual([{ ...INITIAL, "customer.name": "Draft" }]);
  await screen.rerender(
    <Frame>
      <Harness reverse />
    </Frame>,
  );
  await expect.element(page.getByRole("textbox", { name: "Small" })).toHaveValue("0");
  expect(text.element()).toBe(original);
  await expect.element(text).toHaveValue("Draft");
  await expect.element(page.getByText("ready", { exact: true })).toBeVisible();
});

it("labels boolean options with the column's value labels", async () => {
  await render(
    <Frame>
      <Harness />
    </Frame>,
  );
  await userEvent.click(page.getByRole("combobox", { name: "Flag", exact: true }));
  await expect.element(page.getByRole("option", { name: "Enabled", exact: true })).toBeVisible();
  await expect.element(page.getByRole("option", { name: "Off", exact: true })).toBeVisible();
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
  const view = (source: ReferenceSource) => (
    <Frame>
      <QueryClientProvider client={cache}>
        <ReferenceHarness source={source} />
      </QueryClientProvider>
    </Frame>
  );
  const screen = await render(view(privileged));
  const field = page.getByRole("textbox", { name: "text" });
  await userEvent.fill(field, "Draft");
  const original = field.element();
  await screen.rerender(view(anonymous));
  expect(field.element()).toBe(original);
  await expect.element(field).toHaveFocus();
  await expect.element(field).toHaveValue("Draft");
  await expect.element(page.getByRole("textbox", { name: "count" })).toHaveValue("0");
  await userEvent.click(search);
  await expect.poll(() => submit).toHaveBeenCalledWith({ text: "Draft", count: 0, flag: false });
  expect(read).not.toHaveBeenCalled();
  cache.clear();
});
