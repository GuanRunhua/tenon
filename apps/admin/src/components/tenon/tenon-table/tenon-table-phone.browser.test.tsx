import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupCard, filtersPanel, mountCard, PAGE } from "#test/tenon-table.tsx";
import { TenonCommunicationException } from "@tenon/exceptions";

// Below 768px the toolbar, the filter editor and the chips take their compact phone forms.
beforeEach(async () => {
  await page.viewport(390, 844);
});
afterEach(cleanupCard);

const search = page.getByRole("searchbox", { name: "Search", exact: true });
const filters = page.getByRole("button", { name: /^Filters/ });
const filterSheet = page.getByRole("dialog", { name: "Filters", exact: true });
const BUILDER = {
  combinator: "and",
  rules: [{ field: "status", operator: "in", value: ["ready"] }],
};

function rect(element: Element) {
  return element.getBoundingClientRect();
}
function toolbar() {
  const element = document.querySelector('[data-slot="table-toolbar"]');
  if (!element) {
    throw new Error("Expected the table toolbar");
  }
  return element;
}
function firstCard() {
  const element = document.querySelector('[data-slot="table-card-item"]');
  if (!element) {
    throw new Error("Expected a card");
  }
  return element;
}

it("shows a full-width search above Filters, Sort, Refresh and Columns, without the gear or full screen", async () => {
  await mountCard({ toolbar: { tools: { fullscreen: true } } });
  await expect.element(search).toBeVisible();
  const bar = rect(toolbar());
  const field = rect(search.element());
  expect([field.left, field.width, field.height]).toStrictEqual([bar.left, bar.width, 44]);
  const buttons = [...toolbar().querySelectorAll("button")];
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toStrictEqual([
    "Filters",
    "Sort: Record title, Ascending",
    "Refresh",
    "Columns",
  ]);
  expect(buttons.slice(0, 2).map((button) => button.textContent)).toStrictEqual([
    "Filters",
    "Record title",
  ]);
  // One row under the search, drawn 44px tall, ending at the toolbar's end.
  expect(buttons.map((button) => rect(button).height)).toStrictEqual([44, 44, 44, 44]);
  expect(new Set(buttons.map((button) => rect(button).top)).size).toBe(1);
  expect(rect(buttons[0] ?? document.body).top).toBeGreaterThan(field.bottom);
  expect(rect(buttons[3] ?? document.body).right).toBe(bar.right);
  expect(page.getByText("Full screen").query()).toBeNull();
  // The search stays shown: its clear and Escape keep the emptied field focused.
  await userEvent.fill(search, "First");
  await userEvent.click(page.getByRole("button", { name: "Clear search", exact: true }));
  await expect.element(search).toHaveValue("");
  await expect.element(search).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.element(search).toBeVisible();
  await expect.element(search).toHaveFocus();
});

it("keeps the compact toolbar without Sort for a phone table, whose headers sort it", async () => {
  await mountCard({ layout: "table" });
  await expect.element(search).toBeVisible();
  expect(
    [...toolbar().querySelectorAll("button")].map((button) => button.getAttribute("aria-label")),
  ).toStrictEqual(["Filters", "Refresh", "Columns"]);
});

it("filters in a bottom sheet with Normal fields alone, keeping a builder query until Search replaces it", async () => {
  const fixture = await mountCard({ search: { filter: BUILDER } });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  expect(filtersPanel.query()).toBeNull();
  await userEvent.click(filters);
  await expect.element(filterSheet).toBeVisible();
  expect(filterSheet.element().getAttribute("data-side")).toBe("bottom");
  // The sheet holds the only filter editor, in Normal mode, without tabs or the builder.
  await expect.element(filtersPanel).toBeVisible();
  expect(filtersPanel.elements()).toHaveLength(1);
  expect(filterSheet.element().contains(filtersPanel.element())).toBe(true);
  expect(page.getByRole("tab").query()).toBeNull();
  const title = filterSheet.getByRole("textbox", { name: "Record title", exact: true });
  await expect.element(title).toHaveValue("");
  // Every label sits above its control, so the narrow sheet reads as one column.
  const label = filterSheet.getByText("Record title", { exact: true }).element();
  expect(rect(label).bottom).toBeLessThanOrEqual(rect(title.element()).top);
  expect(rect(label).left).toBe(rect(title.element()).left);
  // The label already names each select, so an empty one reads All alone.
  const status = filterSheet.getByRole("combobox", { name: "Status", exact: true });
  await expect.element(status).toHaveAttribute("placeholder", "All");
  await userEvent.click(filterSheet.getByRole("button", { name: "Clear filters", exact: true }));
  expect(fixture.result().table.search.filter).toStrictEqual(BUILDER);
  await expect.element(filterSheet).toBeVisible();
  await userEvent.fill(title, "First");
  await userEvent.click(filterSheet.getByRole("button", { name: "Search", exact: true }));
  await expect.element(filterSheet).not.toBeInTheDocument();
  await expect.poll(() => fixture.result().table.filterValues.title).toBe("First");
  expect(fixture.result().table.search.filter).toBeUndefined();
});

it("clears an applied builder query from its Conditions chip under the toolbar", async () => {
  const fixture = await mountCard({ search: { filter: BUILDER } });
  const chip = page.getByRole("button", { name: "Remove Conditions (1)", exact: true });
  await expect.element(chip).toBeVisible();
  expect(rect(chip.element()).top).toBeGreaterThanOrEqual(rect(filters.element()).bottom);
  await userEvent.click(chip);
  await expect.poll(() => fixture.result().table.search.filter).toBeUndefined();
});

it("scrolls module content and the filter chips sideways in one row under the toolbar, Clear all last", async () => {
  await mountCard({
    search: { title: "A long record title", status: "ready", enabled: false, rank: 0 },
    toolbar: { extra: <span>Module content</span> },
  });
  const clearAll = page.getByRole("button", { name: "Clear all", exact: true });
  await expect.element(clearAll).toBeInTheDocument();
  const row = page.getByText("Module content", { exact: true }).element().parentElement;
  if (!row) {
    throw new Error("Expected the chip row");
  }
  expect(rect(row).top).toBeGreaterThanOrEqual(rect(filters.element()).bottom);
  // One line: every item is centred on the same axis.
  expect(
    new Set([...row.children].map((item) => Math.round(rect(item).top + rect(item).height / 2)))
      .size,
  ).toBe(1);
  expect(row.lastElementChild).toBe(clearAll.element());
  expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  await expect.element(clearAll).not.toBeInViewport();
  row.scrollLeft = row.scrollWidth;
  // The integer scroll offset can leave a subpixel of the last item past the edge.
  await expect.element(clearAll).toBeInViewport({ ratio: 0.99 });
});

it("aligns the read alert and the pager with the toolbar and the cards", async () => {
  // A chosen page size, which the response confirms, keeps this one-page list's pager.
  const fixture = await mountCard({
    search: { pageSize: 20 },
    response: Promise.resolve({ ...PAGE, pagination: { ...PAGE.pagination, pageSize: 20 } }),
  });
  await expect.element(page.getByText("First record", { exact: true })).toBeVisible();
  fixture.request.mockRejectedValueOnce(new TenonCommunicationException("network"));
  await userEvent.click(page.getByRole("button", { name: "Refresh", exact: true }));
  const alert = page.getByRole("alert");
  await expect.element(alert).toBeVisible();
  const card = rect(firstCard());
  for (const element of [
    toolbar(),
    alert.element(),
    page.getByText("Total: 1", { exact: true }).element(),
  ]) {
    expect(rect(element).left).toBe(card.left);
  }
  expect(rect(page.getByRole("button", { name: "Next page", exact: true }).element()).right).toBe(
    card.right,
  );
});

it("closes Filters and the settings popover when the width crosses 768px", async () => {
  await page.viewport(1280, 900);
  await mountCard();
  await userEvent.click(filters);
  await expect.element(filters).toHaveAttribute("aria-expanded", "true");
  // The inline editor would otherwise reopen as a bottom sheet over the page.
  await page.viewport(390, 844);
  await expect.element(filters).toHaveAttribute("aria-expanded", "false");
  expect(filterSheet.query()).toBeNull();
  await page.viewport(1280, 900);
  await userEvent.click(page.getByRole("button", { name: "Table settings", exact: true }));
  await expect.element(page.getByRole("dialog", { name: "Table settings" })).toBeVisible();
  await page.viewport(390, 844);
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
});

it("draws the phone search field's focus ring inside its border, clear of the unpadded row", async () => {
  await mountCard();
  search.element().focus();
  await expect.poll(() => getComputedStyle(search.element()).boxShadow).toContain("inset");
});
