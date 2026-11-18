import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import {
  card,
  cleanupCard,
  clickFilterTab,
  DEFINITION,
  ENUM_OPTIONS,
  filtersPanel,
  filtersToggle,
  mountCard,
  openFilters,
  selectOption,
  setUpCard,
} from "#test/tenon-table.tsx";
import type { Controller } from "#test/tenon-table.tsx";

import { createTableColumns } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

const selectedTab = page.getByRole("tab", { selected: true });
const fieldSelectors = filtersPanel.getByRole("combobox", { name: "Field", exact: true });
const builderValues = filtersPanel.getByRole("textbox", { name: "Value", exact: true });
function panelButton(name: string) {
  return filtersPanel.getByRole("button", { name, exact: true });
}
// The panel the toggle controls, found through its `aria-controls` relationship.
function controlledPanel() {
  return document.getElementById(filtersToggle.element().getAttribute("aria-controls") ?? "");
}

it("keeps a hidden applied enum readable in the builder without exposing it to new rules", async () => {
  const filter = {
    combinator: "and",
    rules: [{ field: "status", operator: "in", value: ["ready"] }],
  } satisfies NonNullable<Controller["search"]["filter"]>;
  const columns = createTableColumns(DEFINITION, {
    title: { header: "Record title" },
    status: { header: "Status", enumOptions: ENUM_OPTIONS, meta: { search: false } },
  });
  const fixture = await mountCard({ columns, search: { filter } });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  await expect.element(fieldSelectors).toMatchTextContent("Status");
  await expect.element(filtersPanel).toMatchTextContent("Done");
  await userEvent.click(panelButton("Apply"));
  expect(fixture.result().table.search.filter).toStrictEqual(filter);
  await userEvent.click(panelButton("Add rule"));
  await expect.poll(() => fieldSelectors.elements().length).toBe(2);
  await expect.element(fieldSelectors.nth(1)).toMatchTextContent("Record title");
  await userEvent.click(fieldSelectors.nth(1));
  await expect.element(page.getByRole("option").first()).toBeVisible();
  expect(
    page
      .getByRole("option")
      .elements()
      .map((option) => option.textContent),
  ).not.toContain("Status");
  expect(fixture.result().table.search.filter).toStrictEqual(filter);
});

it("lights no header funnel while a builder query is applied and opens the builder from it", async () => {
  // Funnels show on hover, so the pointer starts off the page.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  const fixture = await mountCard({
    search: {
      filter: { combinator: "and", rules: [{ field: "status", operator: "in", value: ["ready"] }] },
    },
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const quick = page.getByRole("button", { name: /^Filter Status/ });
  // The builder owns the applied rule, so the column's funnel stays idle: unmarked, hidden at
  // rest and not Primary.
  await expect.element(quick).not.toHaveAttribute("data-active");
  expect(
    getComputedStyle(quick.element().closest("[data-header-filter]") ?? document.body).opacity,
  ).toBe("0");
  const probe = document.createElement("span");
  probe.style.color = "var(--primary)";
  card.element().append(probe);
  const primary = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(quick.element().querySelector("svg") ?? document.body).color).not.toBe(
    primary,
  );
  await userEvent.click(quick);
  await expect.element(filtersToggle).toHaveAttribute("aria-expanded", "true");
  await expect.element(selectedTab).toHaveTextContent("Condition builder");
});

it("preserves false and zero in normal controls and distinguishes empty enum members from clearing", async () => {
  const fixture = await mountCard({ memory: true });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "priority" }), "0");
  await selectOption(filtersPanel.getByRole("combobox", { name: "Enabled" }), "No");
  await selectOption(filtersPanel.getByRole("combobox", { name: "Code" }), "Empty code");
  await userEvent.click(panelButton("Search"));
  await expect
    .poll(() => fixture.result().table.search)
    .toMatchObject({ priority: 0, enabled: false, code: "" });
  expect(fixture.result().table.input.filter).toMatchObject({
    combinator: "and",
    rules: expect.arrayContaining([
      { field: "priority", operator: "=", value: 0 },
      { field: "enabled", operator: "=", value: false },
      { field: "code", operator: "in", value: [""] },
    ]),
  });
});

it("opens the advanced form above the separate table card and moves focus into it", async () => {
  const fixture = await mountCard();
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  // An icon action: its name comes from its label, with no visible text.
  await expect.element(filtersToggle).toHaveTextContent("");
  expect(card.element().contains(filtersToggle.element())).toBe(true);
  await userEvent.click(filtersToggle);
  const panel = controlledPanel();
  expect(panel).not.toBeNull();
  expect(card.element().contains(panel)).toBe(false);
  expect(panel?.compareDocumentPosition(card.element())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  // Rendered above the card, not over it.
  expect(panel?.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    card.element().getBoundingClientRect().top,
  );
  await expect.poll(() => document.activeElement).toBe(panel);
  await expect.element(filtersToggle).toHaveAttribute("aria-expanded", "true");
  await expect.element(selectedTab).toHaveTextContent("Normal filters");
});

it("converts current normal edits to JSON only on builder Apply and replaces that source on valid empty Search", async () => {
  const fixture = await mountCard({
    search: { q: "First", status: "ready", sort: "-title", foreign: "keep" },
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "Record title" }), "Ada");
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "priority" }), "0");
  expect(fixture.navigate).not.toHaveBeenCalled();
  await expect.element(page.getByRole("button", { name: /^Filter Status/ })).toBeDisabled();
  await clickFilterTab("Condition builder");
  expect(
    Array.from(filtersPanel.element().querySelectorAll("input"), (input) => input.value),
  ).toContain("Ada");
  expect(fixture.navigate).not.toHaveBeenCalled();
  await userEvent.click(panelButton("Apply"));
  await expect.poll(() => fixture.result().table.search.filter).toBeDefined();
  expect(fixture.result().table.search).not.toHaveProperty("status");
  expect(fixture.result().table.search).not.toHaveProperty("priority");
  expect(fixture.result().table.input.filter?.rules).toStrictEqual([
    { field: "title", operator: "contains", value: "Ada" },
    { field: "priority", operator: "=", value: 0 },
    { field: "status", operator: "in", value: ["ready"] },
  ]);
  const href = fixture.router.state.location.href;
  await clickFilterTab("Normal filters");
  expect(fixture.router.state.location.href).toBe(href);
  await expect.element(filtersPanel.getByRole("textbox", { name: "Record title" })).toHaveValue("");
  await userEvent.click(panelButton("Search"));
  await expect.poll(() => fixture.result().table.search.filter).toBeUndefined();
  expect(fixture.result().table.search).toStrictEqual({ q: "First", sort: "-title" });
  expect(fixture.router.parseLocation(fixture.history.location).search).toHaveProperty(
    "foreign",
    "keep",
  );
});

it("opens OR expressions in the builder and selects an empty normal draft without changing applied results", async () => {
  const filter = {
    combinator: "or",
    rules: [{ field: "title", operator: "contains", value: "First" }],
  } as const;
  const fixture = await mountCard({ search: { filter, status: "ready", foreign: "keep" } });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  await expect.element(selectedTab).toHaveTextContent("Condition builder");
  const calls = fixture.request.mock.calls.length;
  const href = fixture.router.state.location.href;
  await clickFilterTab("Normal filters");
  await expect.element(filtersPanel.getByRole("textbox", { name: "Record title" })).toHaveValue("");
  expect(fixture.router.state.location.href).toBe(href);
  expect(fixture.request).toHaveBeenCalledTimes(calls);
  expect(fixture.result().table.search).not.toHaveProperty("status");
  await expect.element(page.getByText(/Clear draft and switch/)).not.toBeInTheDocument();
});

it("seeds each reopening from its committed source and keeps simple builder output as JSON", async () => {
  const fixture = await mountCard({ memory: true });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await fixture.result().table.setFilter({
    combinator: "and",
    rules: [{ field: "title", operator: "contains", value: "First" }],
  });
  await openFilters();
  await expect.element(selectedTab).toHaveTextContent("Condition builder");
  await clickFilterTab("Normal filters");
  await userEvent.click(filtersToggle);
  await expect.element(filtersToggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(filtersToggle);
  await expect.element(selectedTab).toHaveTextContent("Condition builder");
  await expect.element(panelButton("Add rule")).toBeVisible();
  await userEvent.click(panelButton("Clear filters"));
  await expect.poll(() => fixture.result().table.search.filter).toBeUndefined();
  await expect.element(selectedTab).toHaveTextContent("Normal filters");
});

it("reopens advanced editing from committed filters after an unapplied draft", async () => {
  const fixture = await mountCard({
    search: {
      filter: {
        combinator: "and",
        rules: [{ field: "priority", operator: "=", value: 3 }],
      },
    },
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  const value = filtersPanel.getByRole("spinbutton", { name: "Value", exact: true });
  await expect.element(value).toHaveValue(3);
  await userEvent.fill(value, "7");
  await expect.element(value).toHaveValue(7);
  await userEvent.click(filtersToggle);
  await expect.element(filtersToggle).toHaveAttribute("aria-expanded", "false");
  const exitingPanel = controlledPanel();
  expect(exitingPanel === null || exitingPanel.closest("[inert]") !== null).toBe(true);
  await userEvent.click(filtersToggle);
  await expect.element(value).toHaveValue(3);
  await expect.poll(() => document.activeElement).toBe(controlledPanel());
  expect(fixture.result().table.search.filter?.rules).toStrictEqual([
    { field: "priority", operator: "=", value: 3 },
  ]);
  expect(fixture.request).toHaveBeenCalledOnce();
  expect(fixture.navigate).not.toHaveBeenCalled();
});

it.each([false, true])(
  "rebuilds open drafts from external simple and complex filter updates (memory=%s)",
  async (memory) => {
    const fixture = await mountCard({ memory });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    await openFilters();
    await userEvent.fill(filtersPanel.getByRole("textbox", { name: "Record title" }), "Unapplied");
    await fixture.result().table.setSearch({
      filter: {
        combinator: "and",
        rules: [{ field: "title", operator: "contains", value: "External" }],
      },
    });
    await expect.element(builderValues).toHaveValue("External");
    await expect.element(selectedTab).toHaveTextContent("Condition builder");
    await fixture.result().table.setSearch({
      filter: {
        combinator: "or",
        rules: [
          { field: "title", operator: "contains", value: "Ada" },
          { field: "title", operator: "contains", value: "Grace" },
        ],
      },
    });
    await expect.element(selectedTab).toHaveTextContent("Condition builder");
    await expect
      .poll(() =>
        builderValues
          .elements()
          .map((input) => (input instanceof HTMLInputElement ? input.value : "")),
      )
      .toStrictEqual(["Ada", "Grace"]);
    await expect
      .element(page.getByRole("button", { name: "Filters, Conditions: 2", exact: true }))
      .toBeInTheDocument();
  },
);

it("generates advanced fields/operators, keeps language changes in the editor and applies only valid drafts", async () => {
  const fixture = await mountCard({ memory: true });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  await clickFilterTab("Condition builder");
  await userEvent.click(panelButton("Add rule"));
  await selectOption(fieldSelectors, "priority");
  const operator = filtersPanel.getByRole("combobox", { name: "Comparison", exact: true });
  await userEvent.click(operator);
  await expect.element(page.getByRole("option").first()).toBeVisible();
  const operators = page
    .getByRole("option")
    .elements()
    .map((element) => element.textContent);
  expect(operators).toContain("Between");
  expect(operators).not.toContain("Contains");
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  const value = filtersPanel.getByRole("spinbutton", { name: "Value", exact: true });
  await userEvent.fill(value, "7");
  expect(fixture.result().table.search.filter).toBeUndefined();
  // The panel's own name is translated too, so the editor is kept as an element.
  const editor = value.element();
  await fixture.i18n.changeLanguage("zh-CN");
  const apply = page.getByRole("button", { name: "应用", exact: true });
  await expect.element(apply).toBeEnabled();
  expect(editor.isConnected).toBe(true);
  await expect.element(editor).toHaveValue(7);
  await userEvent.click(apply);
  await expect
    .poll(() => fixture.result().table.search.filter?.rules)
    .toStrictEqual([{ field: "priority", operator: "=", value: 7 }]);
});
