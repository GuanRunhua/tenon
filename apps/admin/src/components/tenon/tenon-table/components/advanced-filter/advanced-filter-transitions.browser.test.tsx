import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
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

beforeEach(async () => {
  // The panel sits on a desktop list page.
  await page.viewport(1280, 800);
});

it("opens an applied expression in the builder and allows an empty Normal Search without a pre-clear confirmation", async () => {
  const onApply = vi.fn<(filter: FilterTree<typeof CONFIG.filters>) => void>();
  const onApplyOrdinary = vi.fn<(values: OrdinaryFilterValues<typeof CONFIG>) => void>();
  const onClear = vi.fn<(mode: FilterMode) => void>();
  await render(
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
  );
  const normal = page.getByRole("tab", { name: "Normal filters", exact: true });
  await expect
    .element(page.getByRole("tab", { name: "Condition builder", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await expect.element(normal).toHaveAttribute("aria-selected", "false");
  await userEvent.click(normal);
  await expect.element(normal).toHaveAttribute("aria-selected", "true");
  expect(onApply).not.toHaveBeenCalled();
  expect(onApplyOrdinary).not.toHaveBeenCalled();
  expect(onClear).not.toHaveBeenCalled();
  // No confirmation stands between the empty Normal draft and Search.
  expect(page.getByRole("alertdialog").elements()).toHaveLength(0);
  const submit = page.getByRole("button", { name: "Search", exact: true });
  await expect.element(submit).toBeEnabled();
  await userEvent.click(submit);
  await expect.poll(() => onApplyOrdinary.mock.calls).toStrictEqual([[{}]]);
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
  const onApply = vi.fn<(filter: FilterTree<typeof config.filters>) => void>();
  const filter = {
    combinator: "and",
    rules: [{ field: "status", operator: "in", value: ["active"] }],
  } satisfies FilterTree<typeof config.filters>;
  const screen = await render(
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
  );
  // The lazy builder renders the retained rule's field and value.
  const fieldSelectors = screen.getByTestId("fields");
  await expect.element(fieldSelectors.first()).toMatchTextContent("Status");
  await expect
    .element(screen.getByRole("combobox", { name: "Value", exact: true }))
    .toMatchTextContent("Active");
  await userEvent.click(screen.getByRole("button", { name: "Apply", exact: true }));
  await expect.poll(() => onApply.mock.calls).toStrictEqual([[filter]]);
  await userEvent.click(screen.getByRole("button", { name: "Add rule", exact: true }));
  await expect.poll(() => fieldSelectors.elements()).toHaveLength(2);
  await expect.element(fieldSelectors.nth(1)).toMatchTextContent("Name");
  await userEvent.click(fieldSelectors.nth(1));
  const options = page.getByRole("option");
  await expect.element(options.first()).toBeVisible();
  expect(options.elements().map((option) => option.textContent)).toStrictEqual(["Name"]);
});
