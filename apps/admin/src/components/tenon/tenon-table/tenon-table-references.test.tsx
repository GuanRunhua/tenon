// @vitest-environment jsdom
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
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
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
// Select triggers are comboboxes too; only the picker's search lives in a dialog popup.
const PICKER = 'button[role="combobox"][aria-haspopup="dialog"]';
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
let root: Root | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
beforeAll(async () => {
  await import("./components/advanced-filter/components/condition-builder/condition-builder.tsx");
});
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  cache?.clear();
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The real route, controller and card; the page decides which reference sources exist.
async function mountTable({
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
  const committed = Promise.withResolvers<void>();
  function PageView() {
    const table = useTableSearch(BINDING, { syncToUrl: !memory });
    useEffect(() => {
      controller = table;
      committed.resolve();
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    ),
  );
  await committed.promise;
  await settle(() => expect(container.querySelector("tbody")?.textContent).toContain("First"));
  function table() {
    if (!controller) {
      throw new Error("Expected the mounted controller");
    }
    return controller;
  }
  return { container, router, history, table };
}

// Observe committed Router and Query state without changing their scheduling.
async function settle(assertion: () => void) {
  await vi.waitFor(() => {
    act(() => {});
    assertion();
  });
}

function findButton(scope: ParentNode, text: string) {
  const button = [...scope.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.textContent === text,
  );
  if (!button) {
    throw new Error(`Expected button: ${text}`);
  }
  return button;
}

async function openFilters(container: HTMLElement) {
  const toggle = container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]');
  if (!toggle) {
    throw new Error("Expected the filter toggle");
  }
  await act(async () => toggle.click());
}

async function openBuilder(container: HTMLElement) {
  const tab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (item) => item.textContent === "Condition builder",
  );
  await act(async () => tab?.click());
  await settle(() => findButton(container, "Add rule"));
}

// Choose a value in a portalled Base UI select, such as the rule field or comparison.
async function selectOption(label: string, valueLabel: string) {
  const trigger = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  await act(async () => trigger?.click());
  const popup = document.getElementById(trigger?.getAttribute("aria-controls") ?? "");
  const option = [...(popup?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])].find(
    (item) => item.textContent === valueLabel,
  );
  if (!option) {
    throw new Error(`Expected option: ${valueLabel}`);
  }
  await act(async () => option.click());
}

// List a select's offered choices without choosing one.
async function readOptionLabels(label: string) {
  const trigger = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  await act(async () => trigger?.click());
  // A previous select may still be closing; read only the popup this trigger controls.
  const popup = document.getElementById(trigger?.getAttribute("aria-controls") ?? "");
  if (!popup) {
    throw new Error(`Expected the ${label} popup`);
  }
  const labels = [...popup.querySelectorAll('[role="option"]')].map((item) => item.textContent);
  await act(async () =>
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  return labels;
}

// Search through the real picker input and pick one match, leaving the popup closed.
async function pick(scope: ParentNode, keyword: string, optionText: string) {
  const direct = scope.querySelector<HTMLButtonElement>(`${PICKER}[aria-label="Actor"]`);
  const trigger =
    direct ??
    [...scope.querySelectorAll<HTMLInputElement>('input[role="combobox"]')].find(
      (input) => readAccessibleName(input)?.replaceAll("\u2060", "").replace(/:$/, "") === "Actor",
    );
  if (!trigger) {
    throw new Error("Expected actual Actor member or direct picker");
  }
  if (trigger.getAttribute("aria-expanded") !== "true") {
    await act(async () => {
      if (direct) {
        direct.click();
      } else {
        trigger.focus();
        trigger.dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
        );
      }
    });
  }
  const input = direct
    ? document.querySelector<HTMLInputElement>('input[aria-label="Search Actor"]')
    : trigger;
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected actual picker search input");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, keyword);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  let option: HTMLElement | undefined;
  await settle(() => {
    option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) =>
      item.textContent?.startsWith(optionText),
    );
    expect(option).toBeDefined();
  });
  await act(async () => option?.click());
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  return trigger;
}

function normalPicker(scope: ParentNode) {
  return [...scope.querySelectorAll<HTMLInputElement>('input[role="combobox"]')].find(
    (input) => readAccessibleName(input)?.replaceAll("\u2060", "").replace(/:$/, "") === "Actor",
  );
}
function selectionText(picker: Element | null | undefined) {
  if (picker instanceof HTMLInputElement) {
    return [
      ...(picker.closest(".tenon-form-select")?.querySelectorAll('[data-slot="combobox-chip"]') ??
        []),
    ]
      .map((chip) => chip.textContent)
      .join(", ");
  }
  return picker?.textContent;
}

// Name precedence for these triggers: referenced label text without hidden parts, else aria-label.
function readAccessibleName(element: Element) {
  const ids = element.getAttribute("aria-labelledby")?.split(" ").filter(Boolean) ?? [];
  if (!ids.length) {
    return element.getAttribute("aria-label");
  }
  return ids
    .map((id) => {
      const label = document.getElementById(id)?.cloneNode(true);
      if (!(label instanceof Element)) {
        throw new Error(`Expected label ${id}`);
      }
      for (const hidden of label.querySelectorAll('[aria-hidden="true"]')) {
        hidden.remove();
      }
      return label.textContent;
    })
    .join(" ");
}

it("names the picker once, by its field label in the panel and its own label in a rule", async () => {
  const fixture = await mountTable({
    memory: true,
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await openFilters(fixture.container);
  const panelPickers = fixture.container.querySelectorAll(
    'section[aria-label="Filters"] input[role="combobox"]',
  );
  expect(panelPickers).toHaveLength(1);
  const [panelPicker] = panelPickers;
  expect(panelPicker?.getAttribute("aria-labelledby")?.split(" ")).toHaveLength(1);
  expect(panelPicker && readAccessibleName(panelPicker)?.replaceAll("\u2060", "")).toBe("Actor");
  await openBuilder(fixture.container);
  await act(async () => findButton(fixture.container, "Add rule").click());
  await selectOption("Field", "Actor");
  const rulePickers = fixture.container.querySelectorAll(PICKER);
  expect(rulePickers).toHaveLength(1);
  const [rulePicker] = rulePickers;
  expect(rulePicker?.hasAttribute("aria-labelledby")).toBe(false);
  expect(rulePicker && readAccessibleName(rulePicker)).toBe("Actor");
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
  const fixture = await mountTable({
    referenceSources: { actorId: createActorReferenceSource() },
  });
  expect(fixture.container.querySelector('th button[aria-label^="Filter Actor"]')).not.toBeNull();
  expect(fixture.container.querySelector('th button[aria-label^="Filter Reviewer"]')).toBeNull();
  await openFilters(fixture.container);
  const panel = fixture.container.querySelector('section[aria-label="Filters"]');
  if (!panel) {
    throw new Error("Expected the filter panel");
  }
  expect(normalPicker(panel)).toBeDefined();
  expect(panel.textContent).not.toContain("Reviewer");
  await openBuilder(fixture.container);
  await act(async () => findButton(fixture.container, "Add rule").click());
  expect(await readOptionLabels("Field")).toStrictEqual(["Title", "Actor"]);
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  const hidden = await mountTable();
  expect(hidden.container.querySelector('th button[aria-label^="Filter Actor"]')).toBeNull();
  await openFilters(hidden.container);
  expect(hidden.container.querySelector(PICKER)).toBeNull();
  expect(
    hidden.container.querySelector('section[aria-label="Filters"]')?.textContent,
  ).not.toContain("Actor");
  await openBuilder(hidden.container);
  await act(async () => findButton(hidden.container, "Add rule").click());
  expect(await readOptionLabels("Field")).toStrictEqual(["Title"]);
});

it("submits ordinary membership as repeated URL values and keeps picked labels after reopening", async () => {
  const fixture = await mountTable({
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await openFilters(fixture.container);
  const panel = fixture.container.querySelector<HTMLElement>('section[aria-label="Filters"]');
  if (!panel) {
    throw new Error("Expected the filter panel");
  }
  await pick(panel, "ada", "Ada Lovelace");
  const trigger = await pick(panel, "grace", "Grace Hopper");
  expect(selectionText(trigger)).toBe("Ada Lovelace, Grace Hopper");
  await act(async () => findButton(panel, "Search").click());
  await settle(() =>
    expect(fixture.router.state.location.search).toEqual({ actorId: [ADA, GRACE] }),
  );
  expect(fixture.table().input.filter).toStrictEqual({
    combinator: "and",
    rules: [{ field: "actorId", operator: "in", value: [ADA, GRACE] }],
  });
  expect(
    fixture.container
      .querySelector('th button[aria-label^="Filter Actor"]')
      ?.getAttribute("aria-label"),
  ).toBe("Filter Actor: Ada Lovelace, Grace Hopper");
  await openFilters(fixture.container);
  await openFilters(fixture.container);
  await settle(() =>
    expect(selectionText(normalPicker(fixture.container))).toBe("Ada Lovelace, Grace Hopper"),
  );
});

it("restores repeated and scalar URL values with page-known labels and short-ID fallbacks", async () => {
  const fixture = await mountTable({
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
  await openFilters(fixture.container);
  expect(selectionText(normalPicker(fixture.container))).toBe("Ada from rows, …deadbeef");
  await act(async () =>
    fixture.history.push(`/records${defaultStringifySearch({ actorId: GRACE })}`),
  );
  await settle(() => expect(fixture.table().filterValues).toStrictEqual({ actorId: [GRACE] }));
  expect(fixture.table().input.filter).toStrictEqual({
    combinator: "and",
    rules: [{ field: "actorId", operator: "in", value: [GRACE] }],
  });
});

it("edits none-of rules with the picker in the condition builder", async () => {
  const fixture = await mountTable({
    memory: true,
    referenceSources: { actorId: createActorReferenceSource() },
  });
  await openFilters(fixture.container);
  await openBuilder(fixture.container);
  await act(async () => findButton(fixture.container, "Add rule").click());
  await selectOption("Field", "Actor");
  expect(await readOptionLabels("Comparison")).toStrictEqual(["One of", "None of"]);
  await selectOption("Comparison", "None of");
  const apply = findButton(fixture.container, "Apply");
  expect(apply.disabled).toBe(true);
  expect(fixture.container.textContent).toContain("Complete this rule.");
  const valueGroup = fixture.container.querySelector('[role="group"][aria-label="Value"]');
  const picker = valueGroup?.querySelector(PICKER);
  expect(picker?.getAttribute("aria-invalid")).toBe("true");
  expect(
    valueGroup
      ?.getAttribute("aria-describedby")
      ?.split(" ")
      .map((id) => document.getElementById(id)?.textContent),
  ).toContain("Complete this rule.");
  expect(valueGroup?.querySelector(PICKER)?.getAttribute("aria-label")).toBe("Actor");
  expect(picker?.getAttribute("aria-describedby")).toBe(
    valueGroup?.getAttribute("aria-describedby"),
  );
  await pick(fixture.container, "grace", "Grace Hopper");
  await settle(() => expect(apply.disabled).toBe(false));
  expect(picker?.getAttribute("aria-invalid")).toBe("false");
  await act(async () => apply.click());
  await settle(() =>
    expect(fixture.table().search.filter).toStrictEqual({
      combinator: "and",
      rules: [{ field: "actorId", operator: "notIn", value: [GRACE] }],
    }),
  );
  expect(fixture.table().input.filter).toStrictEqual(fixture.table().search.filter);
  await openFilters(fixture.container);
  await openFilters(fixture.container);
  await settle(() =>
    expect(fixture.container.querySelector(`${PICKER}[aria-label="Actor"]`)?.textContent).toBe(
      "Grace Hopper",
    ),
  );
});

it("keeps a retained rule for a field without a source readable but not editable", async () => {
  const fixture = await mountTable({
    search: {
      filter: {
        combinator: "and",
        rules: [{ field: "reviewerId", operator: "in", value: [UNKNOWN] }],
      },
    },
  });
  await openFilters(fixture.container);
  await settle(() =>
    expect(fixture.container.querySelector<HTMLInputElement>("input[readonly]")?.value).toBe(
      "…deadbeef",
    ),
  );
  expect(fixture.container.querySelector(PICKER)).toBeNull();
});

it("confirms a quick reference filter from its column header", async () => {
  const fixture = await mountTable({
    referenceSources: { actorId: createActorReferenceSource() },
  });
  const header = fixture.container.querySelector<HTMLButtonElement>(
    'th button[aria-label^="Filter Actor"]',
  );
  await act(async () => header?.click());
  const popover = document.querySelector<HTMLElement>('[data-slot="popover-content"]');
  if (!popover) {
    throw new Error("Expected the quick-filter popover");
  }
  await pick(popover, "ada", "Ada Lovelace");
  expect(fixture.table().search.actorId).toBeUndefined();
  await act(async () => findButton(popover, "Apply").click());
  await settle(() => expect(fixture.table().search.actorId).toBe(ADA));
  expect(header?.getAttribute("aria-label")).toBe("Filter Actor: Ada Lovelace");
});
