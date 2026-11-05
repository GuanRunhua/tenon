// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createSearchConfig, FILTER_TEXT_MAX_LENGTH, VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree } from "@tenon/contracts";

import type { OrdinaryFilterValues } from "../../types/list-search.types.ts";
import { toInstantFilterTree } from "../../utils/filter-tree.util.ts";
import { toOrdinaryFilterTree } from "../../utils/ordinary-filter.util.ts";
import { createQueryBuilderFields } from "../../utils/query-builder-fields.util.ts";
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
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.stubEnv("TZ", "Australia/Sydney");
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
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
  const onDirty = vi.fn<(dirty: boolean) => void>();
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
        onDirtyChange={onDirty}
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
        <TenonFormConfigProvider date={{ format: "yyyy-MM-dd" }}>
          <FilterView />
        </TenonFormConfigProvider>
      </I18nextProvider>,
    ),
  );
  return { container, i18n, onApply, onApplyBuilder, onClear, onDirty };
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
  const native = [...document.querySelectorAll<HTMLInputElement>('input[role="combobox"]')].find(
    (input) => input.labels?.[0]?.textContent?.replaceAll("\u2060", "").replace(/:$/, "") === label,
  );
  const trigger =
    native ?? document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!trigger) {
    throw new Error(`Expected select: ${label}`);
  }
  if (trigger.getAttribute("aria-expanded") !== "true") {
    await act(async () => {
      trigger.focus();
      if (native) {
        trigger.dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
        );
      } else {
        trigger.click();
      }
    });
  }
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (item) => item.textContent === value,
  );
  if (!option) {
    throw new Error(`Expected option: ${value}`);
  }
  await act(async () => option.click());
  await act(async () =>
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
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

// Real member names identify their typed dictionary; raw business keys never become native paths.
function input(kind: "text" | "number") {
  const element = document.querySelector<HTMLInputElement>(`input[name^="${kind}."]`);
  if (!element) {
    throw new Error(`Missing ${kind} member`);
  }
  return element;
}
function date(bound: "from" | "to") {
  const element = document.querySelector<HTMLInputElement>(
    `[data-date-range] input[name$=".${bound}"]`,
  );
  if (!element) {
    throw new Error(`Missing ${bound} endpoint`);
  }
  return element;
}
async function openDateRange(container: HTMLElement) {
  const trigger = container.querySelector<HTMLButtonElement>(
    '[data-date-range] button[aria-label="Open calendar"]',
  );
  if (!trigger) {
    throw new Error("Expected native compound range calendar");
  }
  await act(async () => trigger.click());
  const popup = document.querySelector<HTMLElement>('[data-slot="popover-content"]');
  if (!popup) {
    throw new Error("Expected native calendar popup");
  }
  return popup;
}

async function applySearch(fixture: Awaited<ReturnType<typeof mountFilter>>) {
  const calls = fixture.onApply.mock.calls.length;
  await act(async () => button(fixture.container, "Search").click());
  // Native validation runs first; the search applies once it passes.
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(fixture.onApply).toHaveBeenCalledTimes(calls + 1);
  });
}

it("generates one native form and preserves zero, false and a real empty enum value", async () => {
  const fixture = await mountFilter();
  expect(fixture.container.querySelectorAll("form")).toHaveLength(1);
  expect(fixture.container.querySelectorAll("[data-date-range]")).toHaveLength(1);
  expect(button(fixture.container, "Search").disabled).toBe(false);
  await fill(input("number"), "0");
  await choose("Enabled", "No");
  await choose("State", "Empty state");
  expect(fixture.onApply).not.toHaveBeenCalled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ amount: 0, enabled: false, state: [""] });
  await choose("State", "Empty state");
  expect(button(fixture.container, "Search").disabled).toBe(false);
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ amount: 0, enabled: false });
});

it("uses independently optional date bounds and keeps calendar-to-instant conversion unchanged", async () => {
  const fixture = await mountFilter();
  await fill(date("from"), "2026-10-03");
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ createdAt: { from: "2026-10-03" } });
  await fill(date("from"), "");
  await fill(date("to"), "2026-10-04");
  expect(button(fixture.container, "Search").disabled).toBe(false);
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalledTimes(2);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ createdAt: { to: "2026-10-04" } });
  await fill(date("from"), "2026-10-03");
  await applySearch(fixture);
  const ordinary = fixture.onApply.mock.calls.at(-1)?.[0];
  const tree = toOrdinaryFilterTree(ordinary, CONFIG);
  if (!tree.success || !tree.data) {
    throw new Error("Expected complete range");
  }
  expect(toInstantFilterTree(tree.data, FIELDS)).toStrictEqual({
    combinator: "and",
    rules: [
      {
        field: "createdAt",
        operator: "between",
        value: ["2026-10-02T14:00:00.000Z", "2026-10-04T13:00:00.000Z"],
      },
    ],
  });
  await fill(date("from"), "2026-10-05");
  expect(button(fixture.container, "Search").disabled).toBe(true);
  await act(async () => button(fixture.container, "Condition builder").click());
  expect(button(fixture.container, "Normal filters").getAttribute("aria-selected")).toBe("true");
  expect(fixture.onApply).toHaveBeenCalledTimes(3);
});

it("localizes the native summary when ordinary filter validation rejects the model", async () => {
  const fixture = await mountFilter({ name: "x".repeat(FILTER_TEXT_MAX_LENGTH + 1) });
  await act(async () => fixture.i18n.changeLanguage("zh-CN"));
  await act(async () =>
    fixture.container
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  await vi.waitFor(() =>
    expect(
      [...fixture.container.querySelectorAll('[data-slot="form-summary"] li')].map(
        (item) => item.textContent,
      ),
    ).toContain(fixture.i18n.t("common:lists.incompleteFilters")),
  );
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it.each(["from", "to"] as const)(
  "blocks stale Search and transfer for unfinished %s text, then retires it on an equal-value Clear",
  async (bound) => {
    const fixture = await mountFilter();
    await fill(input("text"), "Ada");
    const endpoint = date(bound);
    await fill(endpoint, "2026-");
    expect(endpoint.value).toBe("2026-");
    expect(button(fixture.container, "Search").disabled).toBe(true);
    expect(fixture.onDirty).toHaveBeenLastCalledWith(true);
    await act(async () =>
      fixture.container
        .querySelector("form")
        ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(fixture.onApply).not.toHaveBeenCalled();
    await act(async () => button(fixture.container, "Condition builder").click());
    expect(button(fixture.container, "Normal filters").getAttribute("aria-selected")).toBe("true");
    expect(endpoint.value).toBe("2026-");
    await act(async () => button(fixture.container, "Clear filters").click());
    expect(date(bound).value).toBe("");
    expect(input("text").value).toBe("");
    expect(button(fixture.container, "Search").disabled).toBe(false);
    expect(fixture.onClear).toHaveBeenCalledOnce();
    expect(fixture.onDirty).toHaveBeenLastCalledWith(false);
  },
);

it("blocks unfinished numeric text through submit and transfer and restores its semantic baseline on Discard", async () => {
  const fixture = await mountFilter({ name: "Applied", amount: 0 });
  await fill(input("text"), "Draft");
  await fill(input("number"), "-");
  expect(input("number").value).toBe("-");
  expect(button(fixture.container, "Search").disabled).toBe(true);
  await act(async () =>
    fixture.container
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(fixture.onApply).not.toHaveBeenCalled();
  await act(async () => button(fixture.container, "Condition builder").click());
  expect(button(fixture.container, "Normal filters").getAttribute("aria-selected")).toBe("true");
  await act(async () => button(fixture.container, "Discard draft").click());
  expect(input("number").value).toBe("0");
  expect(input("text").value).toBe("Applied");
  expect(button(fixture.container, "Search").disabled).toBe(false);
  expect(fixture.onDirty).toHaveBeenLastCalledWith(false);
});

it("clears only the combined range and leaves an unfinished numeric sibling untouched", async () => {
  const fixture = await mountFilter({ createdAt: { from: "2026-10-03" } });
  await fill(input("number"), "-");
  const clear = fixture.container.querySelector<HTMLButtonElement>(
    '[data-date-range] button[aria-label="Clear dates"]',
  );
  if (!clear) {
    throw new Error("Expected native range Clear");
  }
  await act(async () => clear.click());
  expect(date("from").value).toBe("");
  expect(input("number").value).toBe("-");
  expect(button(fixture.container, "Search").disabled).toBe(true);
  expect(fixture.onClear).not.toHaveBeenCalled();
});

it("keeps field identity, draft and focus through translation, and transfers the latest values without querying", async () => {
  const fixture = await mountFilter();
  const name = input("text");
  await fill(name, "Ada");
  await act(async () => name.focus());
  await act(async () => fixture.i18n.changeLanguage("zh-CN"));
  expect(input("text")).toBe(name);
  expect(document.activeElement).toBe(name);
  expect(name.value).toBe("Ada");
  await act(async () => fixture.i18n.changeLanguage("en"));
  const normal = button(fixture.container, "Normal filters");
  await act(async () => {
    normal.focus();
    normal.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
  });
  expect(document.activeElement).toBe(button(fixture.container, "Condition builder"));
  expect(button(fixture.container, "Condition builder").getAttribute("aria-selected")).toBe("true");
  await vi.waitFor(() =>
    expect(
      fixture.container.querySelector('input[aria-label="Value"]')?.getAttribute("value"),
    ).toBe("Ada"),
  );
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
  await act(async () => button(fixture.container, "Apply").click());
  expect(fixture.onApplyBuilder).toHaveBeenCalledWith({
    combinator: "and",
    rules: [{ field: "name", operator: "contains", value: "Ada" }],
  });
});

it("uses the real combined member calendar without querying on a date edit", async () => {
  const fixture = await mountFilter({ createdAt: { from: "2026-10-03" } });
  const popup = await openDateRange(fixture.container);
  const sameDay = popup.querySelector<HTMLButtonElement>('td[data-day="2026-10-03"] button');
  if (!sameDay) {
    throw new Error("Expected October 3 in native calendar");
  }
  await act(async () => sameDay.click());
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(date("from").value).toBe("2026-10-03");
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalled();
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
  expect(
    fixture.container.querySelector<HTMLInputElement>('form[id$="builder-form"] input[type="text"]')
      ?.value,
  ).toBe("Ada");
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
  expect(input("text").value).toBe("");
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalledWith({});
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
  const matchMode = fixture.container.querySelector('button[aria-label="Match mode"]');
  expect(matchMode?.textContent).toBe("Match all");
  expect(matchMode?.closest("[data-form-field], [data-form-presentation]")).toBeNull();
  const value = fixture.container.querySelector('input[aria-label="Value"]');
  expect(value?.closest("[data-form-field], [data-form-presentation]")).toBeNull();
  expect(button(fixture.container, "Add rule").hasAttribute("data-form-action")).toBe(false);
  expect(button(fixture.container, "Add rule").closest("[data-form-presentation]")).toBeNull();
  await act(async () => button(fixture.container, "Normal filters").click());
  expect(
    fixture.container.querySelector('input[name^="text."]')?.closest("[data-form-presentation]"),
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

it("keeps All as an empty placeholder and field Clear as a draft-only edit", async () => {
  const fixture = await mountFilter({ enabled: false, state: [""] });
  const boolean = [
    ...fixture.container.querySelectorAll<HTMLInputElement>('input[role="combobox"]'),
  ].find(
    (input) =>
      input.labels?.[0]?.textContent?.replaceAll("\u2060", "").replace(/:$/, "") === "Enabled",
  );
  if (!boolean) {
    throw new Error("Expected boolean member");
  }
  await act(async () => {
    boolean.focus();
    boolean.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  expect(
    [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
  ).toStrictEqual(["Yes", "No"]);
  await act(async () =>
    boolean.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  const clear = boolean
    .closest(".tenon-form-select")
    ?.querySelector<HTMLButtonElement>('[data-slot="combobox-clear"]');
  if (!clear) {
    throw new Error("Expected member Clear");
  }
  await act(async () => clear.click());
  expect(boolean.placeholder).toContain("All");
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(fixture.onClear).not.toHaveBeenCalled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalledWith({ state: [""] });
});
