import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import {
  cleanupCard,
  COLUMN_HELPER,
  COLUMNS,
  EMPTY_PAGE,
  ENUM_OPTIONS,
  filtersPanel,
  filtersToggle,
  mountCard,
  openFilters,
  resizeHandle,
  scrollport,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";

import type { TenonTableSettings } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

const RANK = COLUMN_HELPER.accessor("rank", { header: "Rank" });
const STATUS = COLUMN_HELPER.accessor("status", {
  header: "Status",
  meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
});
const firstRecord = page.getByText("First record", { exact: true });
const viewDetails = page.getByRole("button", { name: "View details" });
const titleSort = page.getByRole("button", { name: /^(Sort|Restore default sorting for) Record/ });
const rankSort = page.getByRole("button", { name: /^(Sort|Restore default sorting for) Rank/ });
function quickFilter(name: string) {
  return page.getByRole("button", { name: new RegExp(`^Filter ${name}`) });
}
// Header cells without a control of their own are focus targets; text is the one way to find one.
function headerCell(name: string) {
  const cell = [...table().querySelectorAll<HTMLElement>("thead th")].find(
    (th) => th.firstElementChild?.textContent === name,
  );
  if (!cell) {
    throw new Error(`Expected the ${name} header`);
  }
  return cell;
}
// The focused element, for polling focus moves the header makes on its own.
function focused() {
  return document.activeElement;
}
// The open tooltip's text; the key line writes Alt+ as ⌥ and Shift+ as ⇧ on Apple platforms.
function openTooltip() {
  return document
    .querySelector('[data-slot="tooltip-content"][data-open]')
    ?.textContent?.replaceAll("⌥", "Alt+")
    .replaceAll("⇧", "Shift+");
}
function caret(element: Element) {
  return element instanceof HTMLInputElement ? element.selectionStart : undefined;
}
function isInHeader() {
  return table().tHead?.contains(document.activeElement) ?? false;
}

it("makes the header one Tab stop between the controls before it and the first row", async () => {
  await mountCard({
    columns: COLUMN_HELPER.columns([...COLUMNS, RANK]),
    onRowOpen: vi.fn<() => void>(),
  });
  await expect.element(firstRecord).toBeVisible();
  viewDetails.element().focus();
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  // The first leaf target holds the stop until another column is used.
  await expect.poll(focused).toBe(titleSort.element());
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.poll(isInHeader).toBe(false);
  expect(table().contains(document.activeElement)).toBe(false);
  await userEvent.keyboard("{Tab}");
  await expect.poll(focused).toBe(titleSort.element());
  await userEvent.keyboard("{Tab}");
  await expect.poll(focused).toBe(viewDetails.element());
});

it("leaves an empty table's header for the next control in one Tab", async () => {
  await mountCard({ response: Promise.resolve(EMPTY_PAGE) });
  await expect.element(page.getByText("No records yet", { exact: true })).toBeVisible();
  titleSort.element().focus();
  await userEvent.keyboard("{Tab}");
  await expect.poll(focused).not.toBe(titleSort.element());
  expect(isInHeader()).toBe(false);
});

it("moves one column per arrow, skips columns with nothing to focus and returns Tab to the column last used", async () => {
  await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.display({ id: "tools", header: "", size: 96, enableResizing: false }),
      STATUS,
      RANK,
    ]),
    onRowOpen: vi.fn<() => void>(),
  });
  await expect.element(firstRecord).toBeVisible();
  titleSort.element().focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(rankSort.element());
  // No wrap at either end.
  await userEvent.keyboard("{ArrowRight}");
  await userEvent.keyboard("{ArrowLeft}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard("{Home}");
  await expect.poll(focused).toBe(titleSort.element());
  await userEvent.keyboard("{ArrowLeft}");
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard("{End}");
  await expect.poll(focused).toBe(rankSort.element());
  await userEvent.keyboard("{ArrowLeft}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard("{Tab}");
  await expect.poll(focused).toBe(viewDetails.element());
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  // Hiding the column last used returns the stop to the first column.
  await userEvent.click(page.getByRole("button", { name: "Table settings", exact: true }));
  const popover = page.getByRole("dialog", { name: "Table settings", exact: true });
  await userEvent.click(popover.getByRole("checkbox", { name: "Status", exact: true }));
  await expect.element(quickFilter("Status")).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await expect.element(popover).not.toBeInTheDocument();
  viewDetails.element().focus();
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.poll(focused).toBe(titleSort.element());
});

it("sorts with Enter and Space, and opens a filter-only column's filter with them", async () => {
  const fixture = await mountCard();
  await expect.element(firstRecord).toBeVisible();
  titleSort.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => fixture.result().table.search.sort).toBe("-title");
  await userEvent.keyboard(" ");
  await expect.poll(() => fixture.result().table.search.sort).toBeUndefined();
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard("{Enter}");
  const menu = page.getByRole("menu");
  await expect.element(menu).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard(" ");
  await expect.element(menu).toBeVisible();
});

it("opens the focused column's filter with Alt+↓, returns Escape to the column and opens no menu on a plain ↓", async () => {
  const fixture = await mountCard({ columns: COLUMN_HELPER.columns([...COLUMNS, RANK]) });
  await expect.element(firstRecord).toBeVisible();
  const menu = page.getByRole("menu");
  quickFilter("Status").element().focus();
  // A plain ↓ belongs to the header: the next key's focus move proves it was handled first.
  await userEvent.keyboard("{ArrowDown}");
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(rankSort.element());
  expect(menu.query()).toBeNull();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(menu).toBeVisible();
  await expect.poll(() => menu.element().contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await expect.poll(focused).toBe(quickFilter("Status").element());
  // A sorting column's popover filter opens from its sort button and returns to the column.
  await userEvent.keyboard("{Home}");
  await expect.poll(focused).toBe(titleSort.element());
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  const popover = page.getByRole("dialog", { name: "Record title" });
  await expect.element(popover).toBeVisible();
  await expect.poll(() => popover.element().contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.element(popover).not.toBeInTheDocument();
  await expect.poll(focused).toBe(quickFilter("Record title").element());
  expect(fixture.result().table.search.sort).toBeUndefined();
  // An applied condition-builder filter opens the advanced panel, as a click does.
  await fixture.result().table.setFilter({
    combinator: "and",
    rules: [{ field: "status", operator: "=", value: "ready" }],
  });
  await expect.poll(() => fixture.result().table.search.filter).toBeDefined();
  titleSort.element().focus();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(filtersToggle).toHaveAttribute("aria-expanded", "true");
});

it("keeps arrow keys typed in an open filter popup inside the popup", async () => {
  await mountCard();
  await expect.element(firstRecord).toBeVisible();
  titleSort.element().focus();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  const input = page.getByRole("dialog", { name: "Record title" }).getByRole("textbox");
  await userEvent.fill(input, "abc");
  await userEvent.keyboard("{ArrowLeft}");
  expect(caret(input.element())).toBe(2);
  await userEvent.keyboard("{ArrowRight}");
  expect(caret(input.element())).toBe(3);
  expect(focused()).toBe(input.element());
});

it("opens the focused column's menu with Shift+F10 or the Menu key and returns Escape to the column, keeping one Tab stop", async () => {
  await mountCard({ columns: COLUMN_HELPER.columns([...COLUMNS, RANK]) });
  await expect.element(firstRecord).toBeVisible();
  const menu = page.getByRole("menu");
  titleSort.element().focus();
  await userEvent.keyboard("{Shift>}{F10}{/Shift}");
  await expect.element(menu).toBeVisible();
  await expect.poll(() => menu.element().contains(document.activeElement)).toBe(true);
  // The menu opens below the header; this one starts at the frame edge, so Base UI aligns it to
  // the header's end instead of its start.
  const cell = headerCell("Record title").getBoundingClientRect();
  const popup = menu.element().getBoundingClientRect();
  expect(popup.top).toBeGreaterThanOrEqual(cell.bottom);
  expect(popup.left >= cell.left && popup.right <= cell.right).toBe(true);
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(focused).toBe(menu.getByRole("menuitemradio", { name: "Ascending" }).element());
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await expect.poll(focused).toBe(titleSort.element());
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  await userEvent.keyboard("{ContextMenu}");
  await expect.element(menu).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await expect.poll(focused).toBe(quickFilter("Status").element());
  // The menu icons take no Tab stop.
  await userEvent.keyboard("{Tab}");
  await expect.poll(isInHeader).toBe(false);
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
});

it("moves focus to the header's Tab stop after hiding the column from the keyboard", async () => {
  await mountCard({ columns: COLUMN_HELPER.columns([...COLUMNS, RANK]) });
  await expect.element(firstRecord).toBeVisible();
  const menu = page.getByRole("menu");
  quickFilter("Status").element().focus();
  await userEvent.keyboard("{Shift>}{F10}{/Shift}");
  await expect.poll(() => menu.element().contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{End}");
  await expect.poll(focused).toBe(menu.getByRole("menuitem", { name: "Hide column" }).element());
  await userEvent.keyboard("{Enter}");
  await expect.element(quickFilter("Status")).not.toBeInTheDocument();
  await expect.poll(focused).toBe(titleSort.element());
});

it("reaches a filter-only column whose filter is disabled through its cell when it resizes, where Enter, Space and Alt+↓ do nothing, and skips it otherwise", async () => {
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      // Fixed, and without a menu, so the arrow keys skip it.
      COLUMN_HELPER.accessor("code", {
        header: "Code",
        enableResizing: false,
        enableHiding: false,
        enablePinning: false,
      }),
      RANK,
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  await openFilters();
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "priority" }), "7");
  await expect.element(quickFilter("Status")).toBeDisabled();
  const search = fixture.result().table.search;
  // A tall page shows that Space on the cell does not scroll it.
  document.documentElement.style.minHeight = "300vh";
  onTestFinished(() => {
    document.documentElement.style.minHeight = "";
    window.scrollTo(0, 0);
  });
  titleSort.element().focus();
  const scrollY = window.scrollY;
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(headerCell("Status"));
  await userEvent.keyboard("{Enter}");
  await userEvent.keyboard(" ");
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(rankSort.element());
  expect(page.getByRole("menu").query()).toBeNull();
  expect(fixture.result().table.search).toStrictEqual(search);
  expect(window.scrollY).toBe(scrollY);
});

it("reaches a fixed column whose only control is its menu through its cell, where Shift+F10 opens the menu", async () => {
  await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("code", { header: "Code", enableResizing: false }),
      RANK,
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  // A Filters panel value disables the quick filters, leaving Code only its menu.
  await openFilters();
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "priority" }), "7");
  await expect.element(quickFilter("Code")).toBeDisabled();
  titleSort.element().focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(headerCell("Status"));
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(headerCell("Code"));
  await userEvent.keyboard("{Shift>}{F10}{/Shift}");
  const menu = page.getByRole("menu", { name: "Code column options", exact: true });
  await expect.element(menu.getByRole("menuitem", { name: "Hide column" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await expect.poll(focused).toBe(headerCell("Code"));
});

it("resizes the focused column with Alt+←/→, by 32px with Shift, and leaves a fixed column alone", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("rank", { header: "Rank", enableResizing: false }),
    ]),
    settings: { persistenceKey: "keyboard-sizes", onChange },
  });
  await expect.element(firstRecord).toBeVisible();
  const status = resizeHandle("Status");
  quickFilter("Status").element().focus();
  await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  await expect.element(status).toHaveAttribute("aria-valuenow", "152");
  await userEvent.keyboard("{Alt>}{Shift>}{ArrowLeft}{/Shift}{/Alt}");
  await expect.element(status).toHaveAttribute("aria-valuenow", "120");
  expect(onChange).toHaveBeenCalledTimes(2);
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(rankSort.element());
  await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  // The next key's focus move shows the resize key was handled.
  await userEvent.keyboard("{ArrowLeft}");
  await expect.poll(focused).toBe(quickFilter("Status").element());
  expect(onChange).toHaveBeenCalledTimes(2);
});

it("moves between grouped header rows with ↑/↓ and keeps focus where that row has nothing to focus", async () => {
  await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.group({
        id: "identity",
        header: "Identity",
        columns: COLUMN_HELPER.columns([
          COLUMN_HELPER.accessor("title", { header: "Record title" }),
          STATUS,
        ]),
      }),
      RANK,
      COLUMN_HELPER.group({
        id: "locked",
        header: "Locked",
        enableResizing: false,
        columns: COLUMN_HELPER.columns([
          COLUMN_HELPER.accessor("priority", { header: "Priority" }),
        ]),
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  const identity = headerCell("Identity");
  // From a filter-only menu trigger, ↑ reaches the group above and opens no menu.
  quickFilter("Status").element().focus();
  await userEvent.keyboard("{ArrowUp}");
  await expect.poll(focused).toBe(identity);
  expect(page.getByRole("menu").query()).toBeNull();
  // No row above: focus stays, as the next move shows.
  await userEvent.keyboard("{ArrowUp}");
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(focused).toBe(titleSort.element());
  // A placeholder above Rank and a fixed group above Priority have nothing to focus.
  await userEvent.keyboard("{ArrowRight}");
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(rankSort.element());
  await userEvent.keyboard("{ArrowUp}");
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(quickFilter("Priority").element());
  await userEvent.keyboard("{ArrowUp}");
  // No row below, and a plain ↓ opens no menu.
  await userEvent.keyboard("{ArrowDown}");
  await userEvent.keyboard("{ArrowLeft}");
  await expect.poll(focused).toBe(rankSort.element());
  expect(page.getByRole("dialog").query()).toBeNull();
});

it("keeps a column reached by the keyboard clear of pinned columns, showing its whole cell when it fits", async () => {
  await mountCard({
    width: 600,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title", meta: { defaultPin: "start" } }),
      STATUS,
      COLUMN_HELPER.accessor("code", { header: "Code", size: 400 }),
      COLUMN_HELPER.accessor("priority", { header: "Priority" }),
      COLUMN_HELPER.accessor("enabled", { header: "Enabled" }),
      COLUMN_HELPER.accessor("rank", { header: "Rank", meta: { defaultPin: "end" } }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  // Visible between the pins, allowing for fractional layout.
  function isClear(element: Element) {
    const box = element.getBoundingClientRect();
    const start = headerCell("Record title").getBoundingClientRect().right;
    const end = rankSort.element().closest("th")?.getBoundingClientRect().left ?? 0;
    return box.left >= start - 1 && box.right <= end + 1;
  }
  // Each unpinned header, moving right from the start pin and then back.
  const keys = ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft"];
  const names = ["Status", "Code", "Priority", "Enabled", "Priority", "Code"];
  expect(keys).toHaveLength(names.length);
  titleSort.element().focus();
  for (const [index, key] of keys.entries()) {
    const name = names[index] ?? "";
    await userEvent.keyboard(`{${key}}`);
    await expect.poll(() => focused()?.closest("th")).toBe(headerCell(name));
    const cell = headerCell(name);
    // Code is wider than the space between the pins, so only its focused control has to show.
    expect({ name, control: isClear(focused() ?? cell), cell: isClear(cell) }).toStrictEqual({
      name,
      control: true,
      cell: name !== "Code",
    });
  }
  expect(scrollport().scrollLeft).toBeGreaterThan(0);
});

it("adds the keys that apply to a header's tooltip after keyboard focus, never after hover", async () => {
  // Tooltips open on hover, so the pointer starts off the page.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("rank", { header: "Rank", enableResizing: false }),
      COLUMN_HELPER.display({ id: "notes", header: "Notes" }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  await userEvent.hover(titleSort);
  await expect.poll(openTooltip).toBe("Sort Record title descending");
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  await expect.poll(openTooltip).toBeUndefined();
  // A key press gives the next focus keyboard modality.
  await userEvent.keyboard("{Shift}");
  titleSort.element().focus();
  await expect
    .poll(openTooltip)
    .toBe("Sort Record title descendingAlt+↓ filter · Alt+←/→ width · Shift+F10 menu");
  // A filter-only column opens its filter with Enter, so it names only the width keys.
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(openTooltip).toBe("Filter StatusAlt+←/→ width · Shift+F10 menu");
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(openTooltip).toBe("Sort Rank ascendingAlt+↓ filter · Shift+F10 menu");
  // A cell target shows its key line alone.
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(focused).toBe(headerCell("Notes"));
  await expect.poll(openTooltip).toBe("Alt+←/→ width · Shift+F10 menu");
  headerCell("Notes").blur();
  await expect.poll(openTooltip).toBeUndefined();
  // Hovering the cell past the tooltip delay opens nothing.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await userEvent.hover(page.getByRole("columnheader", { name: /^Notes/ }));
  await vi.advanceTimersByTimeAsync(1_000);
  vi.useRealTimers();
  // A real input round trip lets an opening commit before the check.
  await userEvent.keyboard("{Shift}");
  expect(openTooltip()).toBeUndefined();
});
