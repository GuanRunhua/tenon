// @vitest-environment jsdom
import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { CellContext } from "@tanstack/react-table";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { act, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import type { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";
import { defineTableConfig } from "../../factories/table-config.factory.ts";
import { useTableSearch } from "../../hooks/use-table-search.ts";
import type { TableSearchController } from "../../hooks/use-table-search.ts";
import type { TableConfig } from "../../types/table-config.types.ts";
import type { TenonTableSettings } from "../../types/tenon-table.types.ts";
import { TableView } from "./table-view.tsx";

const CONFIG = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string(), budget: z.number().nullable() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true } },
  defaultSort: "name",
});
type Row = z.output<typeof CONFIG.item>;
type Page = z.output<typeof CONFIG.offsetOutput>;
type Input = z.output<typeof CONFIG.offsetInput>;
type Controller = TableSearchController<TableConfig<typeof CONFIG, "offset">>;
type NativeTable = CellContext<typeof TENON_TABLE_FEATURES, Row>["table"];
const ENTRY: Row = { id: "a", name: "Entry", budget: 7 };
const OTHER: Row = { id: "b", name: "Other", budget: 9 };
const FORM_DEFAULTS: { name: string; budget: number | null } = { name: "Entry", budget: 7 };
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Row>();
const BASELINE: TenonTableSettings = { hidden: ["budget", "permission-excluded"] };
const STORAGE_KEY = "tenon.table:composition-account:composition";
const REVEALED_IDS = ["budget", "permission-excluded"];
const MODES = ["controlled", "stored"] as const;
let root: ReturnType<typeof createRoot> | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
let nativeTable: NativeTable | undefined;

// Capture the native engine through its existing cell context rather than a test-only prop.
function CaptureTable({ table }: { table: NativeTable }) {
  useEffect(() => {
    nativeTable = table;
  }, [table]);
  return null;
}

// Query responses own their counts even when the presentation retains an absent editor.
function page(items: Row[]): Page {
  return {
    items,
    pagination: {
      page: 1,
      pageSize: 20,
      total: items.length,
      pageCount: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  localStorage.clear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  cache = undefined;
  nativeTable = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// One real controller, settings owner and native Form exercise the actual private composition.
async function mount(mode: "controlled" | "stored" = "controlled") {
  if (mode === "stored" && !localStorage.getItem(STORAGE_KEY)) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...BASELINE, version: 1, savedAt: Date.now() }),
    );
  }
  const request = vi.fn<(input: Input) => Promise<Page>>().mockResolvedValue(page([ENTRY, OTHER]));
  const writes = vi.fn<(value: { name: string }) => void>();
  const changed = vi.fn<(value: TenonTableSettings | null) => void>();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const binding = defineTableConfig(CONFIG, {
    queryOptions: (input) => {
      const normalized = CONFIG.offsetInput.parse(input);
      return {
        queryKey: ["composition", normalized],
        queryFn: () => request(normalized),
        placeholderData: keepPreviousData,
        staleTime: Infinity,
      };
    },
  });
  let current:
    | {
        table: Controller;
        setEditing: (value: boolean) => void;
        form: ReturnType<typeof useRowForm>;
      }
    | undefined;
  // The complete native model remains separate from caller-selected write fields.
  function useRowForm() {
    return useTenonForm({
      defaultValues: FORM_DEFAULTS,
      onSubmit: ({ value }) => writes({ name: value.name }),
    });
  }
  function View() {
    const table = useTableSearch(binding, { syncToUrl: false });
    const [editing, setEditing] = useState(true);
    const [saved, setSaved] = useState<TenonTableSettings | null>(BASELINE);
    const form = useRowForm();
    const { TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
    const columns = useMemo(
      () =>
        HELPER.columns([
          HELPER.accessor("name", {
            header: "Name",
            cell: ({ row, table }) => (
              <>
                <CaptureTable table={table} />
                {editing && row.id === ENTRY.id ? (
                  <TenonFormInput name="name" label="Row name" />
                ) : (
                  row.original.name
                )}
              </>
            ),
          }),
          HELPER.accessor("budget", {
            header: "Budget",
            meta: { defaultHidden: true },
            cell: ({ row }) =>
              editing && row.id === ENTRY.id ? (
                <TenonFormNumberInput name="budget" label="Row budget" />
              ) : (
                row.original.budget
              ),
          }),
        ]),
      [editing, TenonFormInput, TenonFormNumberInput],
    );
    const items = table.query.data?.items ?? [];
    const renderedItems =
      editing && !items.some((row) => row.id === ENTRY.id) ? [ENTRY, ...items] : items;
    useEffect(() => {
      current = { table, setEditing, form };
    }, [table, form]);
    return (
      <TableView
        table={table}
        columns={columns}
        label="Composition"
        height="auto"
        settings={
          mode === "controlled"
            ? {
                value: saved,
                onChange: (next) => {
                  changed(next);
                  setSaved(next);
                },
              }
            : { persistenceKey: "composition", onChange: changed }
        }
        renderedItems={renderedItems}
        temporarilyVisibleColumnIds={editing ? REVEALED_IDS : undefined}
        columnPreferenceChangesDisabled={editing}
        renderDataRegion={(region) => (
          <TenonForm key="session" form={form} layout="vertical">
            {region}
            <button type="submit">Save row</button>
          </TenonForm>
        )}
      />
    );
  }
  const router = createRouter({
    routeTree: createRootRoute({
      beforeLoad: () => ({ me: { id: "composition-account" } }),
      component: View,
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <QueryClientProvider client={queryClient}>
          <LazyMotion features={domMax} strict>
            <MotionConfig reducedMotion="always">
              <RouterProvider router={router} />
            </MotionConfig>
          </LazyMotion>
        </QueryClientProvider>
      </I18nextProvider>,
    ),
  );
  // The assertions use the committed controller rather than a copied query result.
  function result() {
    if (!current || !nativeTable) {
      throw new Error("Expected mounted composition");
    }
    return { ...current, native: nativeTable };
  }
  await waitFor(() => expect(result().table.query.isSuccess).toBe(true));
  return { result, request, writes, changed, queryClient };
}

// Require each named action so a missing control cannot silently skip its regression.
function button(name: string) {
  const value = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.getAttribute("aria-label") === name || element.textContent === name,
  );
  if (!value) {
    throw new Error(`Expected ${name}`);
  }
  return value;
}
function input(name: string) {
  const value = document.querySelector(`input[name="${name}"]`);
  if (!(value instanceof HTMLInputElement)) {
    throw new Error(`Expected ${name} input`);
  }
  return value;
}
async function type(control: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function waitFor(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    assertion();
  });
}

it("composes only the real data region inside the row Form, keeping keyword/filter/pagination siblings", async () => {
  const fixture = await mount();
  await act(async () => button("Show search").click());
  const keyword = document.querySelector('input[type="search"]');
  expect(keyword).toBeInstanceOf(HTMLInputElement);
  expect(keyword instanceof HTMLInputElement && keyword.form).toBeNull();
  await act(async () => button("Filters").click());
  await waitFor(() => expect(document.querySelector('form[id$="-form"]')).not.toBeNull());
  expect(document.querySelectorAll("form")).toHaveLength(2);
  expect(document.querySelector("form form")).toBeNull();
  const rowForm = input("name").form;
  expect(rowForm?.contains(document.querySelector("table"))).toBe(true);
  const filter = document.querySelector('form[id$="-form"]');
  if (!(filter instanceof HTMLFormElement)) {
    throw new Error("Expected actual filter Form");
  }
  expect(rowForm?.contains(filter)).toBe(false);
  const before = fixture.request.mock.calls.length;
  await act(async () => {
    filter.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
  expect(fixture.result().form.store.get().submissionAttempts).toBe(0);
  expect(fixture.writes).not.toHaveBeenCalled();
  expect(fixture.request.mock.calls.length).toBe(before);
});

it("retains native field nodes, metadata and local drafts through reads, absence, pending/error/empty and reappearance without false counts", async () => {
  const fixture = await mount();
  const name = input("name");
  const budget = input("budget");
  const native = fixture.result().form.store;
  const fieldStore = fixture.result().form.fieldInfo.name?.instance?.store;
  await type(name, "Retained name");
  await type(budget, "-");
  await act(async () =>
    fixture.result().form.setFieldMeta("name", (meta) => ({
      ...meta,
      isTouched: true,
      errorMap: { ...meta.errorMap, onBlur: "Retained metadata" },
    })),
  );
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  await act(async () => fixture.result().table.setSearch({ q: "pending" }));
  await waitFor(() => expect(fixture.result().table.query.isFetching).toBe(true));
  expect(input("budget")).toBe(budget);
  expect(document.querySelector('[data-slot="table-progress"]')).not.toBeNull();
  expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(
    document
      .querySelector<HTMLElement>('[data-slot="table-progress"] .animate-loading-reveal')
      ?.style.getPropertyValue("--loading-delay"),
  ).toBe("300ms");
  await act(async () => pending.reject(new Error("New address failed")));
  await waitFor(() => expect(fixture.result().table.query.isError).toBe(true));
  expect(document.querySelector('[data-slot="table-progress"]')).toBeNull();
  expect(fixture.result().table.query.data).toBeUndefined();
  expect(input("budget")).toBe(budget);
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(fixture.result().native.options.rowCount).toBeUndefined();
  fixture.request.mockResolvedValueOnce(page([]));
  await act(async () => fixture.result().table.setSearch({ q: "empty" }));
  await waitFor(() => expect(fixture.result().table.query.data?.items).toHaveLength(0));
  expect(fixture.result().native.getRowCount()).toBe(0);
  expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(input("budget")).toBe(budget);
  expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  fixture.request.mockResolvedValueOnce(page([OTHER]));
  await act(async () => fixture.result().table.setSearch({ q: "absent" }));
  await waitFor(() => expect(fixture.result().table.query.data?.items).toStrictEqual([OTHER]));
  expect(fixture.result().native.getRowCount()).toBe(1);
  expect(document.querySelectorAll("tbody tr")).toHaveLength(2);
  fixture.request.mockResolvedValueOnce(
    page([OTHER, { ...ENTRY, name: "Server replacement", budget: 100 }]),
  );
  await act(async () => fixture.result().table.setSearch({ q: "returned" }));
  await waitFor(() =>
    expect(fixture.result().table.query.data?.items[1]?.name).toBe("Server replacement"),
  );
  expect(document.querySelectorAll('input[name="name"]')).toHaveLength(1);
  expect(input("name")).toBe(name);
  expect(input("budget")).toBe(budget);
  expect(name.value).toBe("Retained name");
  expect(budget.value).toBe("-");
  expect(fixture.result().form.store).toBe(native);
  expect(fixture.result().form.fieldInfo.name?.instance?.store).toBe(fieldStore);
  expect(fixture.result().form.getFieldMeta("name")?.errorMap.onBlur).toBe("Retained metadata");
  expect(fixture.result().form.store.get().values).toStrictEqual({
    name: "Retained name",
    budget: 7,
  });
  await type(name, "Entry");
  await type(budget, "7");
  expect(fixture.result().form.store.get().isDefaultValue).toBe(true);
  expect(fixture.writes).not.toHaveBeenCalled();
  expect(
    fixture.queryClient.getQueryData(["composition", CONFIG.offsetInput.parse({ q: "empty" })]),
  ).toStrictEqual(page([]));
});

it("keeps actual quick-filter portal Enter and Apply out of native row submission", async () => {
  const fixture = await mount();
  const trigger = document.querySelector<HTMLButtonElement>(
    'thead button[aria-label^="Filter Name"]',
  );
  if (!trigger) {
    throw new Error("Expected actual header quick-filter trigger");
  }
  expect(trigger.type).toBe("button");
  await act(async () => trigger.click());
  await waitFor(() =>
    expect(document.querySelector('[data-slot="popover-content"] input')).not.toBeNull(),
  );
  const popup = document.querySelector('[data-slot="popover-content"]');
  const control = popup?.querySelector("input");
  if (!(control instanceof HTMLInputElement)) {
    throw new Error("Expected actual quick-filter input");
  }
  expect(control.form).toBeNull();
  expect(control.closest("form")).toBeNull();
  await type(control, "header query");
  await act(async () =>
    control.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(fixture.result().form.store.get().submissionAttempts).toBe(0);
  const apply = popup?.querySelector("button[data-form-action]");
  if (!(apply instanceof HTMLButtonElement)) {
    throw new Error("Expected actual quick-filter Apply");
  }
  expect(apply.type).toBe("button");
  await act(async () => apply.click());
  await waitFor(() => expect(fixture.result().table.filterValues.name).toBe("header query"));
  expect(fixture.result().form.store.get().submissionAttempts).toBe(0);
  expect(fixture.writes).not.toHaveBeenCalled();
});

it.each(MODES)(
  "shares the original settings owner while temporarily revealing only configured columns (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mount(mode);
    const before = localStorage.getItem(STORAGE_KEY);
    const write = vi.spyOn(Storage.prototype, "setItem");
    expect(document.querySelector("thead")?.textContent).toContain("Budget");
    expect(document.querySelector("thead")?.textContent).not.toContain("permission-excluded");
    expect(button("Settings").disabled).toBe(true);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    await act(async () => fixture.result().setEditing(false));
    expect(document.querySelector("thead")?.textContent).not.toContain("Budget");
    expect(button("Settings").disabled).toBe(false);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  },
);
