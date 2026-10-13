// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { OrdinaryFilterValues } from "#/routes/_app/-types/list-search.types.ts";
import { toInstantFilterTree } from "#/routes/_app/-utils/filter-tree.util.ts";
import { toOrdinaryFilterTree } from "#/routes/_app/-utils/ordinary-filter.util.ts";
import { createQueryBuilderFields } from "#/routes/_app/-utils/query-builder-fields.util.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree } from "@tenon/contracts";

import { AdvancedFilter } from "./advanced-filter.tsx";

const CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    amount: z.number(),
    enabled: z.boolean(),
    state: z.enum(["", "active"]),
    createdAt: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, search: true, sort: true },
    amount: { valueType: VALUE_TYPES.NUMBER, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    state: { valueType: VALUE_TYPES.ENUM, search: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true },
  },
  defaultSort: "name",
});
const FIELDS = CONFIG.filters;
const LABELS = {
  name: { label: "Name" },
  amount: { label: "Amount" },
  enabled: { label: "Enabled", values: { true: "Yes", false: "No" } },
  state: { label: "State", values: { "": "Empty state", active: "Active" } },
  createdAt: { label: "Created at" },
};
let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("TZ", "Australia/Sydney");
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  applyAccountAppearance(null);
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// Mount the shipped private panel with its existing declaration and commit callbacks.
async function mountFilter(
  values: OrdinaryFilterValues<typeof CONFIG> = {},
  filter?: FilterTree<typeof FIELDS>,
) {
  const i18n = createI18n();
  const onApply = vi.fn<(values: OrdinaryFilterValues<typeof CONFIG>) => void>();
  const onApplyBuilder = vi.fn<(tree: FilterTree<typeof FIELDS>) => void>();
  const onClear = vi.fn<() => void>();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  // The existing table owner retains the selected mode across rebuilt drafts.
  function FilterView() {
    return (
      <AdvancedFilter
        id="filters"
        config={CONFIG}
        values={values}
        filter={filter}
        labelField={(name) =>
          Object.entries(LABELS).find(([key]) => key === name)?.[1].label ?? name
        }
        labelValue={(name, value) => {
          if (name === "enabled") {
            return value === true ? "Yes" : "No";
          }
          if (name === "state") {
            return value === "" ? "Empty state" : "Active";
          }
          return String(value);
        }}
        onDirtyChange={() => {}}
        definition={FIELDS}
        fields={createQueryBuilderFields(FIELDS, LABELS, (operator) => operator)}
        onApply={onApplyBuilder}
        onApplyOrdinary={onApply}
        onClear={onClear}
      />
    );
  }
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <FilterView />
      </I18nextProvider>,
    ),
  );
  return { container, i18n, onApply, onApplyBuilder, onClear };
}

// Native value events exercise Base UI inputs rather than modifying React state directly.
async function fill(input: Element | null, value: string) {
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected filter input");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

// Native select actions preserve the real portal and multiselect behavior.
async function choose(label: string, value: string) {
  const trigger = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!trigger) {
    throw new Error(`Expected select: ${label}`);
  }
  if (trigger.getAttribute("aria-expanded") !== "true") {
    await act(async () => trigger.click());
  }
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (item) => item.textContent === value,
  );
  if (!option) {
    throw new Error(`Expected option: ${value}`);
  }
  await act(async () => option.click());
  await act(async () =>
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
}

// Commit actions must be present; a missing or disabled button cannot silently pass a regression.
function button(container: HTMLElement, text: string) {
  const target = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.textContent === text,
  );
  if (!target) {
    throw new Error(`Expected action: ${text}`);
  }
  return target;
}

// The normal date field opens its actual portalled editor; closed fields mount no native inputs.
async function openDateRange(container: HTMLElement) {
  const trigger = container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Created at date range"]',
  );
  if (!trigger) {
    throw new Error("Expected a single date-range trigger");
  }
  if (trigger.getAttribute("aria-expanded") !== "true") {
    await act(async () => trigger.click());
  }
  const popup = document.querySelector<HTMLElement>('[data-slot="popover-content"]');
  if (!popup) {
    throw new Error("Expected the range calendar popup");
  }
  return popup;
}

it("uses one date range control and changes only the draft when selecting the real calendar", async () => {
  const fixture = await mountFilter({ createdAt: { from: "2026-10-03" } });
  expect(
    fixture.container.querySelectorAll('button[aria-label^="Created at date range"]'),
  ).toHaveLength(1);
  expect(document.querySelector('input[type="date"]')).toBeNull();
  const popup = await openDateRange(fixture.container);
  expect(popup.getAttribute("role")).toBe("dialog");
  expect(popup.querySelector('[data-slot="calendar"]')).not.toBeNull();
  const sameDay = popup.querySelector<HTMLButtonElement>('td[data-day="2026-10-03"] button');
  if (!sameDay) {
    throw new Error("Expected October 3 in the visible calendar");
  }
  await act(async () => sameDay.click());
  expect(popup.querySelector<HTMLInputElement>('input[aria-label="Created at from"]')?.value).toBe(
    "2026-10-03",
  );
  expect(popup.querySelector<HTMLInputElement>('input[aria-label="Created at to"]')?.value).toBe(
    "2026-10-03",
  );
  expect(fixture.onApply).not.toHaveBeenCalled();
  const trigger = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Created at date range"]',
  );
  await act(async () =>
    popup.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(document.activeElement).toBe(trigger);
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply).toHaveBeenLastCalledWith({
    createdAt: { from: "2026-10-03", to: "2026-10-03" },
  });
});

it("completes an existing upper-only bound by selecting an earlier calendar day", async () => {
  const fixture = await mountFilter({ createdAt: { to: "2026-10-08" } });
  const popup = await openDateRange(fixture.container);
  expect(popup.querySelector<HTMLInputElement>('input[aria-label="Created at from"]')?.value).toBe(
    "",
  );
  const day = popup.querySelector<HTMLButtonElement>('td[data-day="2026-10-03"] button');
  if (!day) {
    throw new Error("Expected the earlier calendar day");
  }
  await act(async () => day.click());
  expect(popup.querySelector<HTMLInputElement>('input[aria-label="Created at to"]')?.value).toBe(
    "2026-10-08",
  );
  expect(fixture.onApply).not.toHaveBeenCalled();
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply).toHaveBeenLastCalledWith({
    createdAt: { from: "2026-10-03", to: "2026-10-08" },
  });
});

it("retains partial native dates across popup close/reopen and keeps the whole draft invalid", async () => {
  const fixture = await mountFilter();
  await fill(fixture.container.querySelector('input[type="text"]'), "Ada");
  const popup = await openDateRange(fixture.container);
  const date = popup.querySelector<HTMLInputElement>('input[aria-label="Created at from"]');
  if (!date) {
    throw new Error("Expected the native lower bound");
  }
  vi.spyOn(ValidityState.prototype, "badInput", "get").mockReturnValue(true);
  await act(async () =>
    date.dispatchEvent(new KeyboardEvent("keyup", { key: "2", bubbles: true })),
  );
  await act(async () =>
    popup.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(popup.getAttribute("aria-hidden")).toBe("true");
  expect(popup.hasAttribute("inert")).toBe(true);
  expect(date.isConnected).toBe(true);
  const reopened = await openDateRange(fixture.container);
  expect(reopened.querySelector('input[aria-label="Created at from"]')).toBe(date);
  expect(button(fixture.container, "Search").disabled).toBe(true);
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it("clears only the range and preserves an unfinished number without resetting the parent form", async () => {
  const fixture = await mountFilter();
  await fill(fixture.container.querySelector('input[type="text"]'), "Ada");
  const popup = await openDateRange(fixture.container);
  await fill(popup.querySelector('input[aria-label="Created at from"]'), "2026-10-03");
  const number = fixture.container.querySelector<HTMLInputElement>('input[type="number"]');
  if (!number) {
    throw new Error("Expected the numeric sibling");
  }
  vi.spyOn(ValidityState.prototype, "badInput", "get").mockReturnValue(true);
  await act(async () =>
    number.dispatchEvent(new InputEvent("input", { bubbles: true, data: "-" })),
  );
  const reset = vi.spyOn(HTMLFormElement.prototype, "reset");
  await openDateRange(fixture.container);
  await act(async () => button(popup, "Clear range").click());
  expect(reset).not.toHaveBeenCalled();
  expect(button(fixture.container, "Search").disabled).toBe(true);
  expect(fixture.onClear).not.toHaveBeenCalled();
  await act(async () => button(fixture.container, "Condition builder").click());
  expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
    "Normal filters",
  );
  expect(fixture.container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe(
    "Ada",
  );
  expect(fixture.container.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe("");
  expect(button(fixture.container, "Search").disabled).toBe(true);
});

it("translates an open calendar while retaining native editing focus and the range draft", async () => {
  const fixture = await mountFilter();
  const popup = await openDateRange(fixture.container);
  const from = popup.querySelector<HTMLInputElement>('input[aria-label="Created at from"]');
  await act(async () => from?.focus());
  await fill(from, "2026-10-03");
  expect(document.activeElement).toBe(from);
  await act(async () => fixture.i18n.changeLanguage("zh-CN"));
  expect(document.activeElement).toBe(from);
  expect(from?.getAttribute("aria-label")).toBe("Created at开始日期");
  expect(popup.querySelector('button[aria-label="前往下个月"]')).not.toBeNull();
  expect(from?.value).toBe("2026-10-03");
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it("generates labeled controls, retaining number zero, false and an actual empty enum value", async () => {
  const fixture = await mountFilter();
  expect(button(fixture.container, "Search").disabled).toBe(false);
  expect(fixture.container.textContent).not.toContain("Up to 10 rules in two levels.");
  expect(fixture.container.textContent).not.toContain("Complete each rule before applying.");
  const name = fixture.container.querySelector<HTMLInputElement>('input[type="text"]');
  expect(name?.labels?.[0]?.textContent).toBe("Name:");
  await fill(fixture.container.querySelector('input[type="number"]'), "0");
  await choose("Enabled", "No");
  await choose("State", "Empty state");
  expect(fixture.onApply).not.toHaveBeenCalled();
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply).toHaveBeenLastCalledWith({
    amount: 0,
    enabled: false,
    state: [""],
  });
  await choose("State", "Empty state");
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply.mock.calls.at(-1)?.[0]).toStrictEqual({ amount: 0, enabled: false });
});

it("applies single date bounds/ranges through the calendar protocol and rejects reversed/profile-invalid dates", async () => {
  const fixture = await mountFilter();
  const popup = await openDateRange(fixture.container);
  const from = popup.querySelector('input[aria-label="Created at from"]');
  const to = popup.querySelector('input[aria-label="Created at to"]');
  await fill(from, "2026-10-03");
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply).toHaveBeenLastCalledWith({
    createdAt: { from: "2026-10-03" },
  });
  await fill(from, "");
  await fill(to, "2026-10-04");
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply).toHaveBeenLastCalledWith({
    createdAt: { to: "2026-10-04" },
  });
  await fill(from, "2026-10-03");
  await act(async () => button(fixture.container, "Search").click());
  const tree = fixture.onApply.mock.calls.at(-1)?.[0];
  expect(tree).toStrictEqual({ createdAt: { from: "2026-10-03", to: "2026-10-04" } });
  if (!tree) {
    throw new Error("Expected committed calendar range");
  }
  const expression = toOrdinaryFilterTree(tree, CONFIG);
  if (!expression.success || !expression.data) {
    throw new Error("Expected a valid ordinary range");
  }
  expect(toInstantFilterTree(expression.data, FIELDS)).toStrictEqual({
    combinator: "and",
    rules: [
      {
        field: "createdAt",
        operator: "between",
        value: ["2026-10-02T14:00:00.000Z", "2026-10-04T13:00:00.000Z"],
      },
    ],
  });
  await fill(from, "2026-10-05");
  expect(button(fixture.container, "Search").disabled).toBe(true);
  expect(
    fixture.container
      .querySelector('button[aria-label^="Created at date range"]')
      ?.getAttribute("aria-invalid"),
  ).toBe("true");
  expect(from?.getAttribute("aria-invalid")).toBe("true");
  expect(fixture.container.textContent).toContain("Enter a valid value.");
  expect(fixture.onApply).toHaveBeenCalledTimes(3);
  await fill(to, "");
  await fill(from, "0001-01-01");
  expect(button(fixture.container, "Search").disabled).toBe(true);
  expect(fixture.onApply).toHaveBeenCalledTimes(3);
});

it("keeps normal editing focus through translation and uses keyboard tabs with the same draft", async () => {
  const fixture = await mountFilter();
  const name = fixture.container.querySelector<HTMLInputElement>('input[type="text"]');
  await fill(name, "Ada");
  await act(async () => name?.focus());
  await act(async () => fixture.i18n.changeLanguage("zh-CN"));
  expect(document.activeElement).toBe(name);
  expect(name?.value).toBe("Ada");
  const normalTab = button(fixture.container, "常规筛选");
  await act(async () => normalTab.focus());
  await act(async () =>
    normalTab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
  );
  const builderTab = button(fixture.container, "条件组合");
  expect(document.activeElement).toBe(builderTab);
  expect(builderTab.getAttribute("aria-selected")).toBe("true");
  expect(fixture.container.textContent).toContain("最多 10 条规则、两层分组。");
  await vi.waitFor(() =>
    expect(fixture.container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe(
      "Ada",
    ),
  );
  await act(async () => button(fixture.container, "清除筛选").click());
  expect(fixture.onClear).toHaveBeenCalledOnce();
  expect(button(fixture.container, "应用").disabled).toBe(true);
});

it("keeps an unfinished native number invalid instead of applying only its valid sibling", async () => {
  const fixture = await mountFilter();
  await fill(fixture.container.querySelector('input[type="text"]'), "Ada");
  const number = fixture.container.querySelector<HTMLInputElement>('input[type="number"]');
  await fill(number, "1");
  vi.spyOn(ValidityState.prototype, "badInput", "get").mockReturnValue(true);
  await fill(number, "");
  expect(button(fixture.container, "Search").disabled).toBe(true);
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it.each(["from", "to"] as const)(
  "keeps an unfinished native date %s invalid through the mode switch",
  async (bound) => {
    const fixture = await mountFilter();
    await fill(fixture.container.querySelector('input[type="text"]'), "Ada");
    const popup = await openDateRange(fixture.container);
    const date = popup.querySelector(`input[aria-label="Created at ${bound}"]`);
    await fill(date, "2026-10-08");
    vi.spyOn(ValidityState.prototype, "badInput", "get").mockReturnValue(true);
    await fill(date, "");
    expect(button(fixture.container, "Search").disabled).toBe(true);
    await act(async () => button(fixture.container, "Condition builder").click());
    expect(button(fixture.container, "Search").disabled).toBe(true);
    await act(async () => button(fixture.container, "Search").click());
    expect(fixture.onApply).not.toHaveBeenCalled();
  },
);

const INCOMPLETE_INPUTS = [
  ['input[aria-label="Created at from"]', "02"],
  ['input[aria-label="Created at to"]', "02"],
  ['input[type="number"]', "-"],
  ['input[type="number"]', "1e"],
] as const;

it.each(INCOMPLETE_INPUTS)(
  "records native input on %s when %s leaves the exposed value empty",
  async (selector, text) => {
    expect(INCOMPLETE_INPUTS).toHaveLength(4);
    const fixture = await mountFilter();
    await fill(fixture.container.querySelector('input[type="text"]'), "Ada");
    const editor = selector.includes("Created at")
      ? await openDateRange(fixture.container)
      : fixture.container;
    const input = editor.querySelector<HTMLInputElement>(selector);
    if (!input) {
      throw new Error("Expected native filter input");
    }
    expect(input.value).toBe("");
    expect(button(fixture.container, "Search").disabled).toBe(false);
    vi.spyOn(ValidityState.prototype, "badInput", "get").mockReturnValue(true);
    // Native date/number parts can change while value stays empty, so React change never fires.
    await act(async () =>
      input.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }),
      ),
    );
    expect(input.value).toBe("");
    expect(button(fixture.container, "Search").disabled).toBe(true);
    await act(async () => button(fixture.container, "Condition builder").click());
    expect(button(fixture.container, "Search").disabled).toBe(true);
    await act(async () => button(fixture.container, "Search").click());
    expect(fixture.onApply).not.toHaveBeenCalled();
  },
);

it.each([
  ["from", "keyup"],
  ["to", "keyup"],
  ["from", "focusout"],
  ["to", "focusout"],
] as const)("records an incomplete date %s using only %s", async (bound, eventType) => {
  const fixture = await mountFilter();
  await fill(fixture.container.querySelector('input[type="text"]'), "Ada");
  const popup = await openDateRange(fixture.container);
  const date = popup.querySelector<HTMLInputElement>(`input[aria-label="Created at ${bound}"]`);
  if (!date) {
    throw new Error("Expected native date input");
  }
  expect(date.value).toBe("");
  vi.spyOn(ValidityState.prototype, "badInput", "get").mockReturnValue(true);
  // Blink date parts can emit only keyup/blur while the exposed value remains empty.
  await act(async () =>
    date.dispatchEvent(
      eventType === "keyup"
        ? new KeyboardEvent("keyup", { key: "2", bubbles: true })
        : new FocusEvent("focusout", { bubbles: true }),
    ),
  );
  expect(button(fixture.container, "Search").disabled).toBe(true);
  await act(async () => button(fixture.container, "Condition builder").click());
  expect(button(fixture.container, "Search").disabled).toBe(true);
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it("resets native partial controls when explicitly clearing the filter draft", async () => {
  const fixture = await mountFilter();
  await fill(fixture.container.querySelector('input[type="text"]'), "Ada");
  const popup = await openDateRange(fixture.container);
  const date = popup.querySelector<HTMLInputElement>('input[type="date"]');
  if (!date) {
    throw new Error("Expected native date input");
  }
  expect(date.form).toBe(fixture.container.querySelector("form"));
  vi.spyOn(ValidityState.prototype, "badInput", "get").mockReturnValue(true);
  await act(async () =>
    date.dispatchEvent(new KeyboardEvent("keyup", { key: "2", bubbles: true })),
  );
  const reset = vi.spyOn(HTMLFormElement.prototype, "reset");
  await act(async () => button(fixture.container, "Clear filters").click());
  expect(reset).toHaveBeenCalledOnce();
  expect(fixture.onClear).toHaveBeenCalledOnce();
  expect(button(fixture.container, "Search").disabled).toBe(false);
  expect(fixture.container.textContent).not.toContain("Enter a valid value.");
});

it("names AND and OR by match mode while locale changes retain the builder draft", async () => {
  await act(async () => {
    await import("./components/condition-builder/condition-builder.tsx");
  });
  const fixture = await mountFilter(
    {},
    { combinator: "or", rules: [{ field: "name", operator: "contains", value: "Ada" }] },
  );
  await vi.waitFor(() =>
    expect(fixture.container.querySelector('[data-testid="combinators"]')).not.toBeNull(),
  );
  // The plain registry control retains its neutral accessible name without a business Form label.
  function expectMatchMode(label: string, selected: string) {
    const trigger = fixture.container.querySelector<HTMLButtonElement>(
      'button[data-testid="combinators"]',
    );
    if (!trigger) {
      throw new Error("Expected actual combinator control");
    }
    expect(trigger.getAttribute("aria-labelledby")).toBeNull();
    expect(trigger.getAttribute("aria-label")).toBe(label);
    expect(trigger.textContent).toBe(selected);
  }
  expectMatchMode("Match mode", "Match any");
  await act(async () => {
    await fixture.i18n.changeLanguage("zh-CN");
  });
  expectMatchMode("匹配方式", "任一满足");
  expect(fixture.container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe(
    "Ada",
  );
  await choose("匹配方式", "全部满足");
  expectMatchMode("匹配方式", "全部满足");
  await act(async () => {
    await fixture.i18n.changeLanguage("en");
  });
  expectMatchMode("Match mode", "Match all");
  await act(async () => button(fixture.container, "Apply").click());
  expect(fixture.onApplyBuilder).toHaveBeenCalledWith({
    combinator: "and",
    rules: [{ field: "name", operator: "contains", value: "Ada" }],
  });
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it("selects an empty ordinary draft from an applied OR without changing committed conditions", async () => {
  const fixture = await mountFilter(
    {},
    { combinator: "or", rules: [{ field: "name", operator: "contains", value: "Ada" }] },
  );
  await act(async () => button(fixture.container, "Normal filters").click());
  expect(fixture.container.querySelector('[role="alert"]')).toBeNull();
  expect(fixture.container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe("");
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
  await act(async () => button(fixture.container, "Search").click());
  expect(fixture.onApply).toHaveBeenCalledWith({});
});

it("keeps the date endpoints' field context and scopes Clear to the actual Form size", async () => {
  const fixture = await mountFilter();
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      appearance: { ...DEFAULT_APPEARANCE, form: { size: "large" } },
    }),
  );
  const popup = await openDateRange(fixture.container);
  for (const bound of ["from", "to"]) {
    const input = popup.querySelector(`input[aria-label="Created at ${bound}"]`);
    const labelId = input?.getAttribute("aria-labelledby");
    if (!labelId) {
      throw new Error("Expected Base UI's real label association");
    }
    const label = document.getElementById(labelId)?.cloneNode(true);
    if (!(label instanceof HTMLElement)) {
      throw new Error("Expected a real endpoint label");
    }
    label.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
    expect(label.textContent?.trim()).toBe(`Created at ${bound}`);
  }
});

it("keeps Clear in the portalled large Form action scope", async () => {
  const fixture = await mountFilter();
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      appearance: { ...DEFAULT_APPEARANCE, form: { size: "large" } },
    }),
  );
  const popup = await openDateRange(fixture.container);
  const clear = [...popup.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.textContent === "Clear range",
  );
  expect(clear?.hasAttribute("data-form-action")).toBe(true);
  expect(
    clear
      ?.closest<HTMLElement>("[data-form-presentation]")
      ?.style.getPropertyValue("--form-control-height"),
  ).toBe("3rem");
});

// The actual lazy builder creates its rule through the same native controls as the table.
async function mountBuilderRule(fieldName: string) {
  const fixture = await mountFilter();
  await act(async () => button(fixture.container, "Condition builder").click());
  await vi.waitFor(() => button(fixture.container, "Add rule"));
  await act(async () => button(fixture.container, "Add rule").click());
  await choose("Field", fieldName);
  return fixture;
}

it("keeps real condition controls outside personal Form presentation while preserving normal fields", async () => {
  const fixture = await mountBuilderRule("Amount");
  await act(async () =>
    applyAccountAppearance({
      id: "one",
      isPasswordSetupRequired: false,
      appearance: { ...DEFAULT_APPEARANCE, form: { size: "large", layout: "vertical" } },
    }),
  );
  const matchMode = fixture.container.querySelector('button[aria-label="Match mode"]');
  expect(matchMode?.textContent).toBe("Match all");
  expect(matchMode?.closest("[data-form-field], [data-form-presentation]")).toBeNull();
  const value = fixture.container.querySelector('input[aria-label="Value"]');
  expect(value?.closest("[data-form-field], [data-form-presentation]")).toBeNull();
  expect(button(fixture.container, "Add rule").hasAttribute("data-form-action")).toBe(false);
  expect(button(fixture.container, "Add rule").closest("[data-form-presentation]")).toBeNull();
  await act(async () => button(fixture.container, "Normal filters").click());
  expect(
    fixture.container
      .querySelector('input[aria-label="Name"]')
      ?.closest("[data-form-presentation]"),
  ).not.toBeNull();
});

it("associates invalid range feedback with the real endpoint group and clears it on correction", async () => {
  const fixture = await mountBuilderRule("Amount");
  await choose("Comparison", "between");
  const group = fixture.container.querySelector('[role="group"][aria-label="Value"]');
  expect(group?.querySelectorAll('input[type="number"]')).toHaveLength(2);
  expect(
    group
      ?.getAttribute("aria-describedby")
      ?.split(" ")
      .map((id) => document.getElementById(id)?.textContent),
  ).toContain("Complete this rule.");
  const inputs = group?.querySelectorAll<HTMLInputElement>('input[type="number"]');
  expect(inputs?.[0]?.getAttribute("aria-invalid")).toBe("true");
  expect(inputs?.[1]?.getAttribute("aria-invalid")).toBe("true");
  await fill(inputs?.[0] ?? null, "1");
  await fill(inputs?.[1] ?? null, "3");
  expect(inputs?.[0]?.getAttribute("aria-invalid")).toBe("false");
  expect(inputs?.[1]?.getAttribute("aria-invalid")).toBe("false");
  expect(group?.getAttribute("aria-describedby")).toBeNull();
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
});

it("associates invalid enum feedback with its real Select and clears it on correction", async () => {
  const fixture = await mountBuilderRule("State");
  await choose("Comparison", "in");
  const trigger = fixture.container.querySelector('button[aria-label="Value"]');
  expect(trigger?.getAttribute("aria-invalid")).toBe("true");
  expect(
    trigger
      ?.getAttribute("aria-describedby")
      ?.split(" ")
      .map((id) => document.getElementById(id)?.textContent),
  ).toContain("Complete this rule.");
  await choose("Value", "Active");
  expect(trigger?.getAttribute("aria-invalid")).not.toBe("true");
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
});
