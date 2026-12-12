import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createSearchConfig, FILTER_TEXT_MAX_LENGTH, VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree } from "@tenon/contracts";

import type { NormalFilterValues } from "../../types/list-search.types.ts";
import { toInstantFilterTree } from "../../utils/filter-tree.util.ts";
import { toNormalFilterTree } from "../../utils/normal-filter.util.ts";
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
    name: { valueType: VALUE_TYPES.TEXT, filter: true, sort: true },
    amount: { valueType: VALUE_TYPES.NUMBER, filter: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, filter: true },
    state: { valueType: VALUE_TYPES.ENUM, filter: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true },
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

beforeEach(async () => {
  // The panel sits on a desktop list page; calendar days convert to instants in Sydney.
  await page.viewport(1280, 800);
  await cdp().send("Emulation.setTimezoneOverride", { timezoneId: "Australia/Sydney" });
});
afterEach(async () => {
  await cdp().send("Emulation.setTimezoneOverride", { timezoneId: "" });
});

// Mount the shipped private panel with its existing declaration and commit callbacks.
async function mountFilter(
  values: NormalFilterValues<typeof CONFIG> = {},
  filter?: FilterTree<typeof FIELDS>,
) {
  const i18n = createI18n();
  const onApply = vi.fn<(values: NormalFilterValues<typeof CONFIG>) => void>();
  const onApplyBuilder = vi.fn<(tree: FilterTree<typeof FIELDS>) => void>();
  const onClear = vi.fn<() => void>();
  const onDirty = vi.fn<(dirty: boolean) => void>();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <TenonFormConfigProvider date={{ format: "yyyy-MM-dd" }}>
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
          onApplyNormal={onApply}
          onClear={onClear}
        />
      </TenonFormConfigProvider>
    </I18nextProvider>,
  );
  await expect.poll(() => document.querySelector("[data-tenon-form-loading]")).toBeNull();
  return { screen, i18n, onApply, onApplyBuilder, onClear, onDirty };
}
type Fixture = Awaited<ReturnType<typeof mountFilter>>;

const search = page.getByRole("button", { name: "Search", exact: true });
const normalTab = page.getByRole("tab", { name: "Normal filters", exact: true });
const builderTab = page.getByRole("tab", { name: "Condition builder", exact: true });

// Real member names identify their typed dictionary; raw business keys never become native paths.
function input(kind: "text" | "number") {
  const element = document.querySelector<HTMLInputElement>(`input[name^="${kind}."]`);
  if (!element) {
    throw new Error(`Missing ${kind} member`);
  }
  return element;
}
// The range endpoints are found by their member names, which the name rule above also covers.
function date(bound: "from" | "to") {
  const element = document.querySelector<HTMLInputElement>(
    `[data-date-range] input[name$=".${bound}"]`,
  );
  if (!element) {
    throw new Error(`Missing ${bound} endpoint`);
  }
  return element;
}
// A Normal member's combobox, labelled by its field label.
function member(label: string) {
  return page.getByRole("combobox", { name: new RegExp(`^${label}`) });
}

// Typing into a NumberInput: select its text and insert, which `fill` does not do reliably.
async function typeNumber(text: string) {
  const element = input("number");
  await userEvent.click(page.elementLocator(element));
  element.select();
  await cdp().send("Input.insertText", { text });
}

// Choose an option and close the menu with Escape, as a keyboard user leaves a multiple select.
async function choose(control: Locator, option: string) {
  if (control.element().getAttribute("aria-expanded") !== "true") {
    await userEvent.click(control);
  }
  await userEvent.click(page.getByRole("option", { name: option, exact: true }));
  if (control.element().getAttribute("aria-expanded") === "true") {
    await userEvent.keyboard("{Escape}");
  }
  await expect.element(control).not.toHaveAttribute("aria-expanded", "true");
}

// Press a button while focus stays in the draft field. A pointer press elsewhere blurs a
// NumberInput, which settles its unfinished text; this keeps the draft the guard is about.
async function pressKeepingFocus(target: Locator) {
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  document.addEventListener("mousedown", keepFocus, { capture: true });
  try {
    await userEvent.click(target);
  } finally {
    document.removeEventListener("mousedown", keepFocus, { capture: true });
  }
}

// Search is disabled while a draft blocks it, so no user input can submit; a programmatic
// submission proves the form's own guard holds as well.
function submitNormalForm(fixture: Fixture) {
  const form = fixture.screen.container.querySelector<HTMLFormElement>('form[id$="normal-form"]');
  if (!form) {
    throw new Error("Expected the Normal form");
  }
  form.requestSubmit();
}

async function applySearch(fixture: Fixture) {
  const calls = fixture.onApply.mock.calls.length;
  await userEvent.click(search);
  // Native validation runs first; the search applies once it passes.
  await expect.poll(() => fixture.onApply.mock.calls.length).toBe(calls + 1);
}

it("generates one native form and preserves zero, false and a real empty enum value", async () => {
  const fixture = await mountFilter();
  await expect.element(search).toBeEnabled();
  expect(fixture.screen.container.querySelectorAll("form")).toHaveLength(1);
  expect(fixture.screen.container.querySelectorAll("[data-date-range]")).toHaveLength(1);
  await typeNumber("0");
  await choose(member("Enabled"), "No");
  await choose(member("State"), "Empty state");
  expect(fixture.onApply).not.toHaveBeenCalled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ amount: 0, enabled: false, state: [""] });
  // Choosing the selected option again removes it from the multiple select.
  await choose(member("State"), "Empty state");
  await expect.element(search).toBeEnabled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ amount: 0, enabled: false });
});

it("uses independently optional date bounds and keeps calendar-to-instant conversion unchanged", async () => {
  const fixture = await mountFilter();
  await userEvent.fill(page.elementLocator(date("from")), "2026-10-03");
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ createdAt: { from: "2026-10-03" } });
  await userEvent.clear(page.elementLocator(date("from")));
  await userEvent.fill(page.elementLocator(date("to")), "2026-10-04");
  await expect.element(search).toBeEnabled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalledTimes(2);
  expect(fixture.onApply).toHaveBeenLastCalledWith({ createdAt: { to: "2026-10-04" } });
  await userEvent.fill(page.elementLocator(date("from")), "2026-10-03");
  await applySearch(fixture);
  const normalValues = fixture.onApply.mock.calls.at(-1)?.[0];
  const tree = toNormalFilterTree(normalValues, CONFIG);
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
  // A reversed range blocks Search and the transfer to the builder.
  await userEvent.fill(page.elementLocator(date("from")), "2026-10-05");
  await expect.element(search).toBeDisabled();
  await userEvent.click(builderTab);
  await expect.element(normalTab).toHaveAttribute("aria-selected", "true");
  expect(fixture.onApply).toHaveBeenCalledTimes(3);
});

it("localizes the native summary when normal filter validation rejects the model", async () => {
  const fixture = await mountFilter({ name: "x".repeat(FILTER_TEXT_MAX_LENGTH + 1) });
  await fixture.i18n.changeLanguage("zh-CN");
  await expect.element(page.getByRole("button", { name: "搜索", exact: true })).toBeDisabled();
  submitNormalForm(fixture);
  await expect
    .poll(() =>
      [
        ...fixture.screen.container.querySelectorAll(
          '[data-slot="form-summary"] [data-slot="alert-title"]',
        ),
      ].map((item) => item.textContent),
    )
    .toContain(fixture.i18n.t("common:lists.incompleteFilters"));
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it.each(["from", "to"] as const)(
  "blocks stale Search and transfer for unfinished %s text, then retires it on an equal-value Clear",
  async (bound) => {
    const fixture = await mountFilter();
    await userEvent.fill(page.elementLocator(input("text")), "Ada");
    const endpoint = page.elementLocator(date(bound));
    await userEvent.fill(endpoint, "2026-");
    await expect.element(endpoint).toHaveValue("2026-");
    await expect.element(search).toBeDisabled();
    expect(fixture.onDirty).toHaveBeenLastCalledWith(true);
    submitNormalForm(fixture);
    expect(fixture.onApply).not.toHaveBeenCalled();
    await userEvent.click(builderTab);
    await expect.element(normalTab).toHaveAttribute("aria-selected", "true");
    await expect.element(endpoint).toHaveValue("2026-");
    await userEvent.click(page.getByRole("button", { name: "Clear filters", exact: true }));
    await expect.element(page.elementLocator(date(bound))).toHaveValue("");
    await expect.element(page.elementLocator(input("text"))).toHaveValue("");
    await expect.element(search).toBeEnabled();
    expect(fixture.onClear).toHaveBeenCalledOnce();
    expect(fixture.onDirty).toHaveBeenLastCalledWith(false);
    expect(fixture.onApply).not.toHaveBeenCalled();
  },
);

it("blocks unfinished numeric text through submit and transfer and restores its semantic baseline on Discard", async () => {
  const fixture = await mountFilter({ name: "Applied", amount: 0 });
  await userEvent.fill(page.elementLocator(input("text")), "Draft");
  await typeNumber("-");
  const number = page.elementLocator(input("number"));
  await expect.element(number).toHaveValue("-");
  await expect.element(search).toBeDisabled();
  submitNormalForm(fixture);
  expect(fixture.onApply).not.toHaveBeenCalled();
  await pressKeepingFocus(builderTab);
  await expect.element(normalTab).toHaveAttribute("aria-selected", "true");
  await expect.element(number).toHaveValue("-");
  await pressKeepingFocus(page.getByRole("button", { name: "Discard draft", exact: true }));
  await expect.element(page.elementLocator(input("number"))).toHaveValue("0");
  await expect.element(page.elementLocator(input("text"))).toHaveValue("Applied");
  await expect.element(search).toBeEnabled();
  await expect.poll(() => fixture.onDirty.mock.lastCall).toStrictEqual([false]);
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it("clears only the combined range and leaves an unfinished numeric sibling untouched", async () => {
  const fixture = await mountFilter({ createdAt: { from: "2026-10-03" } });
  await typeNumber("-");
  await pressKeepingFocus(page.getByRole("button", { name: "Clear dates", exact: true }));
  await expect.element(page.elementLocator(date("from"))).toHaveValue("");
  await expect.element(page.elementLocator(input("number"))).toHaveValue("-");
  await expect.element(search).toBeDisabled();
  expect(fixture.onClear).not.toHaveBeenCalled();
});

it("keeps field identity, draft and focus through translation, and transfers the latest values without querying", async () => {
  const fixture = await mountFilter();
  const name = input("text");
  await userEvent.fill(page.elementLocator(name), "Ada");
  await expect.element(page.elementLocator(name)).toHaveFocus();
  await fixture.i18n.changeLanguage("zh-CN");
  await expect.element(page.getByRole("tab", { name: "常规筛选", exact: true })).toBeVisible();
  expect(input("text")).toBe(name);
  expect(document.activeElement).toBe(name);
  expect(name.value).toBe("Ada");
  await fixture.i18n.changeLanguage("en");
  await expect.element(normalTab).toBeVisible();
  normalTab.element().focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(builderTab).toHaveFocus();
  await expect.element(builderTab).toHaveAttribute("aria-selected", "true");
  await expect
    .element(page.getByRole("textbox", { name: "Value", exact: true }))
    .toHaveValue("Ada");
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
  await userEvent.click(page.getByRole("button", { name: "Apply", exact: true }));
  await expect
    .poll(() => fixture.onApplyBuilder.mock.calls)
    .toStrictEqual([
      [{ combinator: "and", rules: [{ field: "name", operator: "contains", value: "Ada" }] }],
    ]);
});

it("uses the real combined member calendar without querying on a date edit", async () => {
  const fixture = await mountFilter({ createdAt: { from: "2026-10-03" } });
  await userEvent.click(page.getByRole("button", { name: "Open calendar", exact: true }));
  const popup = page.getByRole("dialog");
  await expect.element(popup).toBeVisible();
  // The calendar marks each day with its ISO date; its button names depend on the locale format.
  const sameDay = popup.element().querySelector('td[data-day="2026-10-03"] button');
  if (!sameDay) {
    throw new Error("Expected October 3 in the calendar");
  }
  await userEvent.click(page.elementLocator(sameDay));
  expect(fixture.onApply).not.toHaveBeenCalled();
  await expect.element(page.elementLocator(date("from"))).toHaveValue("2026-10-03");
  await userEvent.keyboard("{Escape}");
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalledOnce();
});

it("names AND and OR by match mode while locale changes retain the builder draft", async () => {
  const fixture = await mountFilter(
    {},
    { combinator: "or", rules: [{ field: "name", operator: "contains", value: "Ada" }] },
  );
  const matchMode = fixture.screen.getByTestId("combinators");
  // The plain registry control retains its neutral accessible name without a business Form label.
  async function expectMatchMode(label: string, selected: string) {
    await expect.element(matchMode).toHaveAccessibleName(label);
    await expect.element(matchMode).toHaveTextContent(selected);
    expect(matchMode.element().getAttribute("aria-labelledby")).toBeNull();
    expect(matchMode.element().getAttribute("aria-label")).toBe(label);
  }
  await expectMatchMode("Match mode", "Match any");
  await fixture.i18n.changeLanguage("zh-CN");
  await expectMatchMode("匹配方式", "任一满足");
  await expect
    .element(fixture.screen.getByRole("textbox", { name: "值", exact: true }))
    .toHaveValue("Ada");
  await choose(matchMode, "全部满足");
  await expectMatchMode("匹配方式", "全部满足");
  await fixture.i18n.changeLanguage("en");
  await expectMatchMode("Match mode", "Match all");
  await userEvent.click(page.getByRole("button", { name: "Apply", exact: true }));
  await expect
    .poll(() => fixture.onApplyBuilder.mock.calls)
    .toStrictEqual([
      [{ combinator: "and", rules: [{ field: "name", operator: "contains", value: "Ada" }] }],
    ]);
  expect(fixture.onApply).not.toHaveBeenCalled();
});

it("selects an empty normal draft from an applied OR without changing committed conditions", async () => {
  const fixture = await mountFilter(
    {},
    { combinator: "or", rules: [{ field: "name", operator: "contains", value: "Ada" }] },
  );
  await userEvent.click(normalTab);
  await expect.element(normalTab).toHaveAttribute("aria-selected", "true");
  expect(fixture.screen.getByRole("alert").elements()).toHaveLength(0);
  await expect.element(page.elementLocator(input("text"))).toHaveValue("");
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalledWith({});
});

// The actual lazy builder creates its rule through the same native controls as the table.
async function mountBuilderRule(fieldName: string) {
  const fixture = await mountFilter();
  await userEvent.click(builderTab);
  await userEvent.click(page.getByRole("button", { name: "Add rule", exact: true }));
  await choose(page.getByRole("combobox", { name: "Field", exact: true }), fieldName);
  return fixture;
}

it("keeps real condition controls outside personal Form presentation while preserving normal fields", async () => {
  await mountBuilderRule("Amount");
  const matchMode = page.getByRole("combobox", { name: "Match mode", exact: true });
  await expect.element(matchMode).toHaveTextContent("Match all");
  expect(matchMode.element().closest("[data-form-field], [data-form-presentation]")).toBeNull();
  const value = page.getByRole("spinbutton", { name: "Value", exact: true });
  expect(value.element().closest("[data-form-field], [data-form-presentation]")).toBeNull();
  const addRule = page.getByRole("button", { name: "Add rule", exact: true }).element();
  expect(addRule.hasAttribute("data-form-action")).toBe(false);
  expect(addRule.closest("[data-form-presentation]")).toBeNull();
  await userEvent.click(normalTab);
  await expect.element(page.elementLocator(input("text"))).toBeVisible();
  expect(input("text").closest("[data-form-presentation]")).not.toBeNull();
});

// The ids an element's aria-describedby names, resolved to their text.
function descriptions(element: Element) {
  return (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent);
}

it("associates invalid range feedback with the real endpoint group and clears it on correction", async () => {
  const fixture = await mountBuilderRule("Amount");
  await choose(page.getByRole("combobox", { name: "Comparison", exact: true }), "between");
  const group = page.getByRole("group", { name: "Value", exact: true });
  const from = group.getByRole("spinbutton", { name: "From", exact: true });
  const to = group.getByRole("spinbutton", { name: "To", exact: true });
  await expect.element(from).toBeVisible();
  expect(group.element().querySelectorAll('input[type="number"]')).toHaveLength(2);
  expect(descriptions(group.element())).toContain("Complete this rule.");
  await expect.element(from).toHaveAttribute("aria-invalid", "true");
  await expect.element(to).toHaveAttribute("aria-invalid", "true");
  await userEvent.fill(from, "1");
  await userEvent.fill(to, "3");
  await expect.element(from).toHaveAttribute("aria-invalid", "false");
  await expect.element(to).toHaveAttribute("aria-invalid", "false");
  await expect.element(group).not.toHaveAttribute("aria-describedby");
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
});

it("associates invalid enum feedback with its real Select and clears it on correction", async () => {
  const fixture = await mountBuilderRule("State");
  await choose(page.getByRole("combobox", { name: "Comparison", exact: true }), "in");
  const trigger = page.getByRole("combobox", { name: "Value", exact: true });
  await expect.element(trigger).toHaveAttribute("aria-invalid", "true");
  expect(descriptions(trigger.element())).toContain("Complete this rule.");
  await choose(trigger, "Active");
  await expect.element(trigger).not.toHaveAttribute("aria-invalid", "true");
  expect(fixture.onApplyBuilder).not.toHaveBeenCalled();
});

it("keeps All as an empty placeholder and field Clear as a draft-only edit", async () => {
  const fixture = await mountFilter({ enabled: false, state: [""] });
  const boolean = member("Enabled");
  await userEvent.click(boolean);
  const options = page.getByRole("option");
  await expect.element(options.first()).toBeVisible();
  expect(options.elements().map((option) => option.textContent)).toStrictEqual(["Yes", "No"]);
  await userEvent.keyboard("{Escape}");
  await expect.element(boolean).not.toHaveAttribute("aria-expanded", "true");
  // The member's Clear is the combobox's own clear button beside its input.
  const clear = boolean
    .element()
    .closest(".tenon-form-select")
    ?.querySelector('[data-slot="combobox-clear"]');
  if (!clear) {
    throw new Error("Expected member Clear");
  }
  await userEvent.click(page.elementLocator(clear));
  await expect.element(boolean).toHaveAttribute("placeholder", expect.stringContaining("All"));
  expect(fixture.onApply).not.toHaveBeenCalled();
  expect(fixture.onClear).not.toHaveBeenCalled();
  await applySearch(fixture);
  expect(fixture.onApply).toHaveBeenCalledWith({ state: [""] });
});
