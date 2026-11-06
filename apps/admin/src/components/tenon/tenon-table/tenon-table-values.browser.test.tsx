import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { defineTableConfig } from "./factories/table-config.factory.ts";
import type { TableSearchController } from "./hooks/use-table-search.ts";
import { useTableSearch } from "./hooks/use-table-search.ts";
import { TenonTable } from "./tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "./tenon-table.tsx";

const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    day: z.string(),
    createdAt: z.string(),
    amount: z.string(),
    currency: z.string(),
    quantity: z.number(),
    status: z.enum(["queued", "ready"]),
    phase: z.enum(["queued", "ready"]),
    presentation: z.string(),
    "contact.email": z.string(),
    verified: z.boolean(),
    confirmed: z.boolean(),
    lastSeenAt: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    phase: { valueType: VALUE_TYPES.ENUM, search: true },
    "contact.email": { valueType: VALUE_TYPES.TEXT, keyword: true, search: true },
    quantity: { valueType: VALUE_TYPES.NUMBER, sort: true },
    verified: { valueType: VALUE_TYPES.BOOLEAN, search: true },
  },
  defaultSort: "name",
});
type Page = z.output<typeof DEFINITION.offsetOutput>;
const PAGE: Page = {
  items: [
    {
      id: "one",
      name: "Sam",
      email: "sam@example.test",
      day: "2026-10-02",
      createdAt: "2026-10-02T13:40:54.766Z",
      amount: "12345678901234567890",
      currency: "AUD",
      quantity: 3,
      status: "ready",
      phase: "queued",
      presentation: "raw",
      "contact.email": "sam@example.nested",
      verified: true,
      confirmed: false,
      lastSeenAt: "2026-10-02T13:40:54.766Z",
    },
  ],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};
const ENUM_OPTIONS = {
  queued: { label: "common:lists.loading" },
  ready: { label: "common:actions.done", tone: "positive" },
} satisfies EnumOptions<"queued" | "ready">;
const BOOLEAN_OPTIONS = {
  true: { label: "common:actions.done", tone: "positive" },
  false: { label: "common:actions.cancel", tone: "warning" },
} satisfies EnumOptions<"true" | "false">;
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name" }),
  HELPER.accessor("email", { header: "Email" }),
  HELPER.accessor("day", { header: "Day", meta: { valueType: "date" } }),
  HELPER.accessor("createdAt", {
    header: "Created",
    meta: { valueType: { type: "dateTime", timeZone: "UTC" } },
  }),
  HELPER.accessor("amount", {
    header: "Amount",
    meta: { valueType: { type: "money", currency: (row) => row.currency, unit: "minor" } },
  }),
  HELPER.accessor("quantity", {
    header: "Quantity",
    meta: { valueType: "number" },
    cell: () => <strong>Module value</strong>,
  }),
  HELPER.accessor("status", {
    header: "Status",
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  }),
  HELPER.accessor("presentation", {
    header: "Presentation only",
    meta: { valueType: "text", align: "end" },
  }),
  HELPER.accessor("phase", {
    header: "Phase",
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  }),
  HELPER.accessor((row) => row["contact.email"], { id: "contact_email", header: "Path email" }),
  HELPER.accessor("verified", {
    header: "Verified",
    meta: { valueType: { type: "boolean", options: BOOLEAN_OPTIONS } },
  }),
  HELPER.accessor("confirmed", { header: "Confirmed", meta: { valueType: "boolean" } }),
  HELPER.accessor("lastSeenAt", {
    header: "Last seen",
    meta: { valueType: { type: "dateTime", timeZone: "UTC", relative: true } },
  }),
  HELPER.accessor("id", { header: "Reference", meta: { mono: true, copyable: true } }),
]);
// Every request reads the same page; the table, not the transport, is under test.
const BINDING = defineTableConfig(DEFINITION, {
  queryOptions: (input) => ({ queryKey: ["value-rows", input], queryFn: async () => PAGE }),
});
let cache: ReturnType<typeof createQueryClient> | undefined;
beforeEach(async () => {
  // The old matchMedia stub matched every query, the desktop breakpoint among them.
  await page.viewport(1280, 800);
});
afterEach(() => {
  cache?.clear();
  cache = undefined;
  vi.useRealTimers();
});

const moduleValue = page.getByText("Module value", { exact: true });
// Body cells without the trailing filler cell, which carries `data-spacer` and no role of its own.
function bodyCells() {
  return [...document.querySelectorAll<HTMLTableCellElement>("tbody td:not([data-spacer])")];
}
// The options of the one open listbox, in order.
function openOptions() {
  return page
    .getByRole("listbox")
    .getByRole("option")
    .elements()
    .map((node) => node.textContent);
}

// Observe the real route/controller/query boundary; fixture state never enters production interfaces.
async function renderValues(memory = false) {
  const i18n = createI18n();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  let controller: TableSearchController<typeof BINDING> | undefined;
  function PageView() {
    const table = useTableSearch(BINDING, { syncToUrl: !memory });
    useEffect(() => {
      controller = table;
    }, [table]);
    return (
      <TenonTable
        table={table}
        columns={COLUMNS}
        label="Value rows"
        filterLabels={{
          "contact.email": "Declared path email",
          status: { options: [{ value: "ready", label: "Wrong fallback" }] },
          phase: {
            label: "Wrong phase fallback",
            options: [{ value: "ready", label: "Wrong phase choice" }],
          },
        }}
      />
    );
  }
  const base = createRootRoute();
  const route = createRoute({
    getParentRoute: () => base,
    path: "values",
    validateSearch: BINDING.searchSchema,
    component: PageView,
  });
  const router = createRouter({
    routeTree: base.addChildren([route]),
    history: createMemoryHistory({
      initialEntries: [`/values${defaultStringifySearch({ q: "sAm" })}`],
    }),
  });
  await router.load();
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.element(moduleValue).toBeVisible();
  await expect.poll(() => controller).toBeDefined();
  if (memory) {
    // Memory mode ignores the URL, so the keyword reaches it through the controller.
    await controller?.setSearch({ q: "sAm" });
  }
  await expect.poll(() => controller?.search.q).toBe("sAm");
  await expect.element(moduleValue).toBeVisible();
}

it.each([false, true])(
  "uses default value cells while custom cells retain presentation and search mode memory=%s",
  async (memory) => {
    vi.setSystemTime(new Date("2026-10-02T16:10:00Z"));
    await renderValues(memory);
    // The keyword highlight marks both keyword columns once the search has applied.
    await expect.poll(() => bodyCells()[9]?.querySelector("mark")?.textContent).toBe("sam");
    const cells = bodyCells();
    expect(cells).toHaveLength(14);
    // `<time>` has no role, so no locator reaches it.
    expect(cells[2]?.querySelector("time")?.getAttribute("datetime")).toBe("2026-10-02");
    expect(cells[3]?.textContent).toBe("Oct 2, 2026, 01:40 PM");
    expect(cells[4]?.textContent).toBe("A$123,456,789,012,345,678.90");
    expect(cells[5]?.textContent).toBe("Module value");
    expect(cells[6]?.querySelector('[data-slot="badge"]')?.textContent).toBe("Done");
    expect(cells[0]?.querySelector("mark")?.textContent).toBe("Sam");
    expect(cells[1]?.querySelector("mark")).toBeNull();
    expect(cells[9]?.querySelector("mark")?.textContent).toBe("sam");
    // The custom cell keeps its column's declared width.
    const quantity = cells[5];
    if (!quantity) {
      throw new Error("Expected the custom Quantity cell");
    }
    const declared = Number.parseFloat(getComputedStyle(quantity).getPropertyValue("--col-5-size"));
    expect(declared).toBeGreaterThan(0);
    expect(quantity.getBoundingClientRect().width).toBeCloseTo(declared, 0);
    expect(cells[10]?.querySelector('[data-slot="badge"]')?.textContent).toBe("Done");
    expect(cells[11]?.textContent).toBe("No");
    expect(cells[11]?.querySelector('[data-slot="badge"]')).toBeNull();
    const lastSeen = cells[12]?.querySelector("time");
    expect(lastSeen?.textContent).toBe("2 hours ago");
    expect(lastSeen?.getAttribute("datetime")).toBe("2026-10-02T13:40:54.766Z");
    expect(lastSeen?.getAttribute("title")).toBe("Oct 2, 2026, 01:40:54 PM");
    // A mono column sets its value in the monospace stack.
    const reference = page.getByText("one", { exact: true });
    expect(cells[13]?.contains(reference.element())).toBe(true);
    expect(getComputedStyle(reference.element()).fontFamily).toMatch(/monospace/);
    const copy = page.getByRole("button", { name: "Copy Reference", exact: true });
    expect(cells[13]?.contains(copy.element())).toBe(true);
  },
);

it("keeps enum cells and declared quick/advanced choices on the same map without adding fields", async () => {
  await renderValues();
  await userEvent.click(page.getByRole("button", { name: "Filter Status", exact: true }));
  const quick = page.getByRole("menuitemcheckbox");
  await expect.element(quick.first()).toBeVisible();
  const quickLabels = quick.elements().map((node) => node.textContent);
  expect(quickLabels).toContain("Done");
  expect(quickLabels).not.toContain("Wrong fallback");
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => page.getByRole("menuitemcheckbox").elements()).toHaveLength(0);
  await userEvent.click(page.getByRole("button", { name: "Filters", exact: true }));
  await userEvent.click(page.getByRole("tab", { name: "Condition builder", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Add rule", exact: true }));
  await userEvent.click(page.getByRole("combobox", { name: "Field", exact: true }));
  await expect
    .poll(openOptions)
    .toStrictEqual(["Name", "Status", "Phase", "Declared path email", "Verified"]);
  await userEvent.click(page.getByRole("option", { name: "Phase", exact: true }));
  await userEvent.click(page.getByRole("combobox", { name: "Value", exact: true }));
  await expect.poll(openOptions).toStrictEqual(["Loading…", "Done"]);
});

it("labels boolean filter choices with the column's true/false options", async () => {
  await renderValues();
  await userEvent.click(page.getByRole("button", { name: "Filter Verified", exact: true }));
  await userEvent.click(page.getByRole("combobox", { name: "Verified", exact: true }));
  await expect.poll(openOptions).toStrictEqual(["Verified: All", "Done", "Cancel"]);
});
