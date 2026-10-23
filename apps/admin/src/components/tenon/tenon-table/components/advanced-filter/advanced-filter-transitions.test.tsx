// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree } from "@tenon/contracts";

import type { OrdinaryFilterValues } from "../../types/list-search.types.ts";
import { createQueryBuilderFields } from "../../utils/query-builder-fields.util.ts";
import { AdvancedFilter } from "./advanced-filter.tsx";
import type { FilterMode } from "./advanced-filter.tsx";

const CONFIG = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, search: true, sort: true } },
  defaultSort: "name",
});
let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("opens an applied expression in the builder and allows an empty Normal Search without a pre-clear confirmation", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const onApply = vi.fn<(filter: FilterTree<typeof CONFIG.filters>) => void>();
  const onApplyOrdinary = vi.fn<(values: OrdinaryFilterValues<typeof CONFIG>) => void>();
  const onClear = vi.fn<(mode: FilterMode) => void>();
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <AdvancedFilter
          id="filters"
          config={CONFIG}
          filter={{
            combinator: "and",
            rules: [{ field: "name", operator: "contains", value: "Applied" }],
          }}
          values={{}}
          definition={CONFIG.filters}
          fields={createQueryBuilderFields(
            CONFIG.filters,
            { name: { label: "Name" } },
            (value) => value,
          )}
          labelField={(name) => (name === "name" ? "Name" : name)}
          labelValue={(_name, value) => String(value)}
          onApply={onApply}
          onApplyOrdinary={onApplyOrdinary}
          onClear={onClear}
          onDirtyChange={() => {}}
        />
      </I18nextProvider>,
    ),
  );
  const normal = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (button) => button.textContent === "Normal filters",
  );
  expect(normal?.getAttribute("aria-selected")).toBe("false");
  await act(async () => normal?.click());
  expect(onApply).not.toHaveBeenCalled();
  expect(onApplyOrdinary).not.toHaveBeenCalled();
  expect(onClear).not.toHaveBeenCalled();
  const submit = [...container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')].find(
    (button) => button.textContent === "Search",
  );
  expect(submit?.disabled).toBe(false);
  await act(async () => submit?.click());
  expect(onApplyOrdinary).toHaveBeenCalledWith({});
  expect(onApply).not.toHaveBeenCalled();
});

it("keeps retained hidden enum conditions readable without offering them to new rules", async () => {
  const config = createSearchConfig({
    item: z.object({ id: z.string(), name: z.string(), status: z.enum(["active", "disabled"]) }),
    fields: {
      name: { valueType: VALUE_TYPES.TEXT, search: true, sort: true },
      status: { valueType: VALUE_TYPES.ENUM, search: true },
    },
    defaultSort: "name",
  });
  const visible = { name: config.filters.name };
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const onApply = vi.fn<(filter: FilterTree<typeof config.filters>) => void>();
  const filter = {
    combinator: "and",
    rules: [{ field: "status", operator: "in", value: ["active"] }],
  } satisfies FilterTree<typeof config.filters>;
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <AdvancedFilter
          id="retained-filters"
          config={config}
          filter={filter}
          values={{}}
          definition={visible}
          fields={createQueryBuilderFields(
            config.filters,
            {
              name: { label: "Name" },
              status: { label: "Status", values: { active: "Active", disabled: "Disabled" } },
            },
            (value) => value,
          )}
          labelField={(name) => (name === "status" ? "Status" : "Name")}
          labelValue={(_name, value) => (value === "active" ? "Active" : String(value))}
          onApply={onApply}
          onApplyOrdinary={() => {}}
          onClear={() => {}}
          onDirtyChange={() => {}}
        />
      </I18nextProvider>,
    ),
  );
  await act(async () => {
    await import("./components/condition-builder/condition-builder.tsx");
  });
  expect.soft(container.querySelector('[data-testid="fields"]')?.textContent).toContain("Status");
  expect.soft(container.textContent).toContain("Active");
  const apply = container.querySelector<HTMLButtonElement>('button[type="submit"]');
  await act(async () => apply?.click());
  expect(onApply).toHaveBeenCalledWith(filter);
  const addRule = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Add rule",
  );
  if (!addRule) {
    throw new Error("Expected the builder add-condition control");
  }
  await act(async () => addRule.click());
  const selectors = [...container.querySelectorAll<HTMLButtonElement>('[data-testid="fields"]')];
  expect(selectors).toHaveLength(2);
  expect(selectors[1]?.textContent).toContain("Name");
  await act(async () => selectors[1]?.click());
  expect(
    [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
  ).not.toContain("Status");
});
