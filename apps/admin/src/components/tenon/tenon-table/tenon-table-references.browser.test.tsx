import { QueryClientProvider, queryOptions } from "@tanstack/react-query";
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
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { defineTableConfig } from "./factories/table-config.factory.ts";
import type { TableSearchController } from "./hooks/use-table-search.ts";
import { useTableSearch } from "./hooks/use-table-search.ts";
import { createReferenceSource, TenonTable } from "./tenon-table.tsx";
import type {
  ReferenceOption,
  ReferenceSource,
  ReferenceSources,
  TENON_TABLE_FEATURES,
} from "./tenon-table.tsx";

const ADA = "019a17e4-3c4b-7000-8000-00000000a0a1";
const GRACE = "019a17e4-3c4b-7000-8000-00000000b0b2";
const UNKNOWN = "019a17e4-3c4b-7000-8000-0000deadbeef";
const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    actorId: z.uuid(),
    actorName: z.string(),
    reviewerId: z.uuid().nullable(),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    actorId: { valueType: VALUE_TYPES.REFERENCE, search: true },
    reviewerId: { valueType: VALUE_TYPES.REFERENCE, search: true },
  },
  defaultSort: "title",
});
type Page = z.output<typeof DEFINITION.offsetOutput>;
const PAGE: Page = {
  items: [{ id: "one", title: "First", actorId: ADA, actorName: "Ada", reviewerId: null }],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("title", { header: "Title" }),
  HELPER.accessor("actorId", { header: "Actor", cell: ({ row }) => row.original.actorName }),
  HELPER.accessor("reviewerId", { header: "Reviewer" }),
]);
const PEOPLE: readonly ReferenceOption[] = [
  { id: ADA, label: "Ada Lovelace", description: "ada@example.test" },
  { id: GRACE, label: "Grace Hopper", description: "grace@example.test", deleted: true },
];
// Answers only explicit searches; the real Query definition is shared by every editor.
function createActorReferenceSource(metadata: { knownOptions?: readonly ReferenceOption[] } = {}) {
  return createReferenceSource({
    ...metadata,
    getQueryOptions: ({ search }) =>
      queryOptions({
        queryKey: ["table-reference-actors", search],
        queryFn: async () =>
          search
            ? PEOPLE.filter((person) => person.label.toLowerCase().includes(search.toLowerCase()))
            : [],
        staleTime: Infinity,
      }),
    transform: (options) => ({ options }),
  });
}
// Every request reads the same page; reference filters, not the transport, are under test.
const BINDING = defineTableConfig(DEFINITION, {
  queryOptions: (input) => ({ queryKey: ["reference-rows", input], queryFn: async () => PAGE }),
});
let cache: ReturnType<typeof createQueryClient> | undefined;
beforeEach(async () => {
  // The old matchMedia stub matched every query, the desktop breakpoint among them.
  await page.viewport(1280, 800);
});
afterEach(() => {
  cache?.clear();
  cache = undefined;
});

// A form member's name ends with the label tail's word joiner; its colon is hidden.
const ACTOR_NAME = /^Actor⁠?$/;
const filterPanel = page.getByRole("region", { name: "Filters", exact: true });
const addRule = page.getByRole("button", { name: "Add rule", exact: true });
const actorHeader = page.getByRole("button", { name: /^Filter Actor/ });

// The real route, controller and card; the page decides which reference sources exist.
async function renderTable({
  search = {},
  memory = false,
  referenceSources,
}: {
  search?: Record<string, unknown>;
  memory?: boolean;
  referenceSources?: ReferenceSources<typeof DEFINITION>;
} = {}) {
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
        label="Records"
        referenceSources={referenceSources}
      />
    );
  }
  const base = createRootRoute();
  const route = createRoute({
    getParentRoute: () => base,
    path: "records",
    validateSearch: BINDING.searchSchema,
    component: PageView,
  });
  const history = createMemoryHistory({
    initialEntries: [`/records${defaultStringifySearch(search)}`],
  });
  const router = createRouter({
    routeTree: base.addChildren([route]),
    history,
  });
  await router.load();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.element(page.getByText("First", { exact: true })).toBeVisible();
  await expect.poll(() => controller).toBeDefined();
  function table() {
    if (!controller) {
      throw new Error("Expected the mounted controller");
    }
    return controller;
  }
  return { screen, router, history, table };
}

async function toggleFilters() {
  await userEvent.click(page.getByRole("button", { name: /^Filters/ }));
}

async function openBuilder() {
  await userEvent.click(page.getByRole("tab", { name: "Condition builder", exact: true }));
  await expect.element(addRule).toBeVisible();
}

// Choose a value in a portalled Base UI select, such as the rule field or comparison.
async function selectOption(label: string, valueLabel: string) {
  await userEvent.click(page.getByRole("combobox", { name: label, exact: true }));
  await userEvent.click(page.getByRole("option", { name: valueLabel, exact: true }));
  await expect.poll(() => page.getByRole("listbox").elements()).toHaveLength(0);
}

// List a select's offered choices without choosing one.
async function readOptionLabels(label: string) {
  await userEvent.click(page.getByRole("combobox", { name: label, exact: true }));
  const options = page.getByRole("listbox").getByRole("option");
  await expect.element(options.first()).toBeVisible();
  const labels = options.elements().map((item) => item.textContent);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => page.getByRole("listbox").elements()).toHaveLength(0);
  return labels;
}

// The Actor picker in a scope: a rule's direct picker button or a form member's input.
function actorPicker(scope: Locator) {
  return scope.getByRole("combobox", { name: ACTOR_NAME });
}

// Search through the real picker input and pick one match, leaving the popup closed.
async function pick(scope: Locator, keyword: string, optionText: string) {
  const trigger = actorPicker(scope);
  const element = trigger.element();
  if (element.getAttribute("aria-expanded") !== "true") {
    await userEvent.click(trigger);
  }
  // The direct picker searches in its popup, through an input named by its own search label.
  const input =
    element instanceof HTMLButtonElement
      ? page.getByRole("combobox", { name: "Search Actor", exact: true })
      : trigger;
  await userEvent.fill(input, keyword);
  await userEvent.click(page.getByRole("option", { name: new RegExp(`^${optionText}`) }));
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => element.getAttribute("aria-expanded")).toBe("false");
  return trigger;
}

// A member's picked labels are its chips, which have no role; a direct picker shows them as text.
function selectionText(picker: Locator) {
  const element = picker.element();
  if (element instanceof HTMLInputElement) {
    return [
      ...(element.closest(".tenon-form-select")?.querySelectorAll('[data-slot="combobox-chip"]') ??
        []),
    ]
      .map((chip) => chip.textContent)
      .join(", ");
  }
  return element.textContent;
}

it("names the picker once, by its field label in the panel and its own label in a rule", async () => {
  await renderTable({
    memory: true,
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await toggleFilters();
  const panelPicker = actorPicker(filterPanel);
  await expect.element(panelPicker).toBeVisible();
  expect(panelPicker.element()).toBeInstanceOf(HTMLInputElement);
  expect(filterPanel.getByRole("combobox").elements()).toHaveLength(1);
  expect(panelPicker.element().getAttribute("aria-labelledby")?.split(" ")).toHaveLength(1);
  await openBuilder();
  await userEvent.click(addRule);
  await selectOption("Field", "Actor");
  const rulePicker = page.getByRole("combobox", { name: "Actor", exact: true });
  await expect.element(rulePicker).toBeVisible();
  expect(rulePicker.elements()).toHaveLength(1);
  expect(rulePicker.element()).toBeInstanceOf(HTMLButtonElement);
  expect(rulePicker.element().getAttribute("aria-haspopup")).toBe("dialog");
  expect(rulePicker.element().hasAttribute("aria-labelledby")).toBe(false);
});

it("types page sources by the definition's reference fields", () => {
  const source = createActorReferenceSource();
  const supported: ReferenceSources<typeof DEFINITION> = { actorId: source };
  expect(supported.actorId).toBe(source);
  const unsupported: ReferenceSources<typeof DEFINITION> = {
    // @ts-expect-error a text field cannot acquire a reference source
    title: source,
  };
  expect(unsupported).toHaveProperty("title");
  expectTypeOf<ReferenceSource>().not.toHaveProperty("useOptions");
  expectTypeOf<ReferenceSources<typeof DEFINITION>>().toEqualTypeOf<{
    actorId?: ReferenceSource;
    reviewerId?: ReferenceSource;
  }>();
});

it("offers a reference field nowhere without its page source", async () => {
  const fixture = await renderTable({
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await expect.element(actorHeader).toBeVisible();
  expect(page.getByRole("button", { name: /^Filter Reviewer/ }).elements()).toHaveLength(0);
  await toggleFilters();
  await expect.element(actorPicker(filterPanel)).toBeVisible();
  expect(filterPanel.element().textContent).not.toMatch(/Reviewer/);
  await openBuilder();
  await userEvent.click(addRule);
  expect(await readOptionLabels("Field")).toStrictEqual(["Title", "Actor"]);
  await fixture.screen.unmount();
  await renderTable();
  expect(page.getByRole("button", { name: /^Filter Actor/ }).elements()).toHaveLength(0);
  await toggleFilters();
  await expect.element(filterPanel).toBeVisible();
  expect(page.getByRole("combobox", { name: ACTOR_NAME }).elements()).toHaveLength(0);
  expect(filterPanel.element().textContent).not.toMatch(/Actor/);
  await openBuilder();
  await userEvent.click(addRule);
  expect(await readOptionLabels("Field")).toStrictEqual(["Title"]);
});

it("submits ordinary membership as repeated URL values and keeps picked labels after reopening", async () => {
  const fixture = await renderTable({
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await toggleFilters();
  await pick(filterPanel, "ada", "Ada Lovelace");
  const trigger = await pick(filterPanel, "grace", "Grace Hopper");
  expect(selectionText(trigger)).toBe("Ada Lovelace, Grace Hopper");
  await userEvent.click(filterPanel.getByRole("button", { name: "Search", exact: true }));
  await expect.poll(() => fixture.router.state.location.search).toEqual({ actorId: [ADA, GRACE] });
  expect(fixture.table().input.filter).toStrictEqual({
    combinator: "and",
    rules: [{ field: "actorId", operator: "in", value: [ADA, GRACE] }],
  });
  await expect
    .element(actorHeader)
    .toHaveAccessibleName("Filter Actor: Ada Lovelace, Grace Hopper");
  await toggleFilters();
  await toggleFilters();
  await expect
    .poll(() => selectionText(actorPicker(filterPanel)))
    .toBe("Ada Lovelace, Grace Hopper");
});

it("restores repeated and scalar URL values with page-known labels and short-ID fallbacks", async () => {
  const fixture = await renderTable({
    search: { actorId: [ADA, UNKNOWN] },
    referenceSources: {
      actorId: createActorReferenceSource({
        knownOptions: [{ id: ADA, label: "Ada from rows" }],
      }),
    },
  });
  expect(fixture.table().filterValues).toStrictEqual({ actorId: [ADA, UNKNOWN] });
  expect(fixture.table().input.filter).toStrictEqual({
    combinator: "and",
    rules: [{ field: "actorId", operator: "in", value: [ADA, UNKNOWN] }],
  });
  await toggleFilters();
  await expect.element(actorPicker(filterPanel)).toBeVisible();
  expect(selectionText(actorPicker(filterPanel))).toBe("Ada from rows, …deadbeef");
  fixture.history.push(`/records${defaultStringifySearch({ actorId: GRACE })}`);
  await expect.poll(() => fixture.table().filterValues).toStrictEqual({ actorId: [GRACE] });
  expect(fixture.table().input.filter).toStrictEqual({
    combinator: "and",
    rules: [{ field: "actorId", operator: "in", value: [GRACE] }],
  });
});

it("edits none-of rules with the picker in the condition builder", async () => {
  const fixture = await renderTable({
    memory: true,
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await toggleFilters();
  await openBuilder();
  await userEvent.click(addRule);
  await selectOption("Field", "Actor");
  expect(await readOptionLabels("Comparison")).toStrictEqual(["One of", "None of"]);
  await selectOption("Comparison", "None of");
  const apply = page.getByRole("button", { name: "Apply", exact: true });
  await expect.element(apply).toBeDisabled();
  await expect.element(page.getByText("Complete this rule.", { exact: true })).toBeVisible();
  const valueGroup = page.getByRole("group", { name: "Value", exact: true });
  const picker = valueGroup.getByRole("combobox", { name: "Actor", exact: true });
  await expect.element(picker).toHaveAttribute("aria-invalid", "true");
  await expect.element(valueGroup).toHaveAccessibleDescription("Complete this rule.");
  await expect.element(picker).toHaveAccessibleDescription("Complete this rule.");
  expect(picker.element().getAttribute("aria-describedby")).toBe(
    valueGroup.element().getAttribute("aria-describedby"),
  );
  await pick(valueGroup, "grace", "Grace Hopper");
  await expect.element(apply).toBeEnabled();
  await expect.element(picker).toHaveAttribute("aria-invalid", "false");
  await userEvent.click(apply);
  await expect
    .poll(() => fixture.table().search.filter)
    .toStrictEqual({
      combinator: "and",
      rules: [{ field: "actorId", operator: "notIn", value: [GRACE] }],
    });
  expect(fixture.table().input.filter).toStrictEqual(fixture.table().search.filter);
  await toggleFilters();
  await toggleFilters();
  await expect
    .element(page.getByRole("combobox", { name: "Actor", exact: true }))
    .toHaveTextContent("Grace Hopper");
});

it("keeps a retained rule for a field without a source readable but not editable", async () => {
  await renderTable({
    search: {
      filter: {
        combinator: "and",
        rules: [{ field: "reviewerId", operator: "in", value: [UNKNOWN] }],
      },
    },
  });
  await toggleFilters();
  // No role locator filters by `readonly`, so the read-only value is found by its attribute.
  await expect
    .poll(() => document.querySelector<HTMLInputElement>("input[readonly]")?.value)
    .toBe("…deadbeef");
  // No reference picker, whose combobox opens a dialog, is offered for the retained rule.
  expect(
    page
      .getByRole("combobox")
      .elements()
      .filter((element) => element.getAttribute("aria-haspopup") === "dialog"),
  ).toHaveLength(0);
});

it("names the quick filter's picker by its field label and its search by its own label", async () => {
  await renderTable({
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await userEvent.click(actorHeader);
  const popover = page.getByRole("dialog");
  const trigger = popover.getByRole("combobox", { name: "Actor", exact: true });
  await expect.element(trigger).toBeVisible();
  expect(trigger.element()).toBeInstanceOf(HTMLButtonElement);
  await userEvent.click(trigger);
  const search = page.getByRole("combobox", { name: "Search Actor", exact: true });
  await expect.element(search).toBeVisible();
  expect(search.element()).toBeInstanceOf(HTMLInputElement);
});

it("confirms a quick reference filter from its column header", async () => {
  const fixture = await renderTable({
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await userEvent.click(actorHeader);
  const popover = page.getByRole("dialog");
  await expect.element(popover).toBeVisible();
  await pick(popover, "ada", "Ada Lovelace");
  expect(fixture.table().search.actorId).toBeUndefined();
  await userEvent.click(popover.getByRole("button", { name: "Apply", exact: true }));
  await expect.poll(() => fixture.table().search.actorId).toBe(ADA);
  await expect.element(actorHeader).toHaveAccessibleName("Filter Actor: Ada Lovelace");
});
