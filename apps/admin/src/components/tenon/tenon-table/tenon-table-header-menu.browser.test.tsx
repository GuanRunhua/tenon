import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { centre, stopTouchEmulation, touch } from "#test/pointer.ts";
import {
  cleanupCard,
  COLUMN_HELPER,
  ENUM_OPTIONS,
  mountCard,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";

import type { TenonTableSettings } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

// Record title stands in for Users' Name (sorts, never hides) and Status for Roles (no sort).
const COLUMNS = COLUMN_HELPER.columns([
  COLUMN_HELPER.accessor("title", { header: "Record title", enableHiding: false }),
  COLUMN_HELPER.accessor("status", {
    header: "Status",
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  }),
  COLUMN_HELPER.accessor("rank", { header: "Rank", size: 200 }),
  COLUMN_HELPER.display({
    id: "actions",
    size: 52,
    enableHiding: false,
    meta: { label: "Actions" },
    cell: () => "Open",
  }),
]);
const firstRecord = page.getByText("First record", { exact: true });
const menu = page.getByRole("menu");
function menuButton(name: string) {
  return page.getByRole("button", { name: `${name} column options`, exact: true });
}
function header(name: string) {
  const cell = [...table().querySelectorAll<HTMLElement>("thead th")].find(
    (th) => th.firstElementChild?.textContent === name,
  );
  if (!cell) {
    throw new Error(`Expected the ${name} header`);
  }
  return cell;
}
// Act through a role locator: the in-page engine calls a header a cell, the action engine does not.
function columnHeader(name: string) {
  return page.getByRole("columnheader").filter({ hasText: name });
}
function headerNames() {
  return Array.from(
    table().querySelectorAll<HTMLElement>("thead th"),
    (th) => th.firstElementChild?.textContent,
  );
}
// Each item's name and, for a sort radio, whether it is checked.
function menuItems() {
  return Array.from(
    menu.element().querySelectorAll('[role="menuitem"], [role="menuitemradio"], p'),
    (item) =>
      item.getAttribute("role") === "menuitemradio"
        ? `${item.textContent} ${item.getAttribute("aria-checked")}`
        : item.textContent,
  );
}
async function openMenu(name: string) {
  await userEvent.click(columnHeader(name), { button: "right" });
  await expect.element(menu).toBeVisible();
}
async function closeMenu() {
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
}
// Whether the browser keeps its own menu for a right-click: a capture listener sees every event.
function recordContextMenus() {
  const events: MouseEvent[] = [];
  const record = (event: MouseEvent) => events.push(event);
  window.addEventListener("contextmenu", record, true);
  onTestFinished(() => window.removeEventListener("contextmenu", record, true));
  return () => events.at(-1)?.defaultPrevented;
}

it("shows the menu icon after the filter while its header is hovered, except on narrow non-fill headers", async () => {
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title", size: 100, meta: { fill: true } }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
      }),
      COLUMN_HELPER.accessor("rank", { header: "Rank", size: 100 }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  // The fill column keeps its icon at any size; a narrower column drops it but keeps the menu.
  await expect.element(menuButton("Record title")).toBeInTheDocument();
  await expect.element(menuButton("Rank")).not.toBeInTheDocument();
  const status = menuButton("Status").element();
  expect(status.tabIndex).toBe(-1);
  expect(status.getAttribute("aria-haspopup")).toBe("menu");
  const wrapper = status.closest("[data-header-menu]") ?? document.body;
  expect(wrapper.previousElementSibling?.matches("[data-header-filter]")).toBe(true);
  const cell = header("Status").getBoundingClientRect();
  const box = status.getBoundingClientRect();
  expect(box.width).toBe(32);
  expect(box.left >= cell.left && box.right <= cell.right).toBe(true);
  const opacity = () => getComputedStyle(wrapper).opacity;
  expect(opacity()).toBe("0");
  await userEvent.hover(columnHeader("Status"));
  await expect.poll(opacity).toBe("1");
  await userEvent.click(status);
  await expect.element(menu).toBeVisible();
  // The open menu hides the page from role queries, so read the button found before it opened.
  await expect.poll(() => status.getAttribute("aria-expanded")).toBe("true");
  // The menu opens below the icon, aligned to its end.
  const popup = menu.element().getBoundingClientRect();
  expect(popup.top).toBeGreaterThanOrEqual(box.bottom);
  expect(Math.round(popup.right)).toBe(Math.round(box.right));
  await closeMenu();
  await openMenu("Rank");
  await closeMenu();
});

it("opens a header's menu on right-click and leaves body cells and headers without content to the browser", async () => {
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  const lastContextMenuPrevented = recordContextMenus();
  await userEvent.click(page.getByText("Open", { exact: true }), { button: "right" });
  expect(lastContextMenuPrevented()).toBe(false);
  await userEvent.click(page.getByRole("columnheader").nth(3), { button: "right" });
  expect(lastContextMenuPrevented()).toBe(false);
  // A real input round trip lets an opening commit before the absence is checked.
  await userEvent.keyboard("{Shift}");
  expect(menu.query()).toBeNull();
  await openMenu("Record title");
  expect(lastContextMenuPrevented()).toBe(true);
  await closeMenu();
});

it("leaves a right-click in a column's filter popup to the browser", async () => {
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  const lastContextMenuPrevented = recordContextMenus();
  await userEvent.click(page.getByRole("button", { name: "Filter Record title", exact: true }));
  const input = page.getByRole("dialog", { name: "Record title" }).getByRole("textbox");
  await expect.element(input).toBeVisible();
  // The popup is portalled outside the header but bubbles through it in React.
  await userEvent.click(input, { button: "right" });
  expect(lastContextMenuPrevented()).toBe(false);
  await userEvent.keyboard("{Shift}");
  expect(menu.query()).toBeNull();
});

it("lists each group that applies, with the effective direction checked", async () => {
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  await openMenu("Record title");
  expect(menuItems()).toStrictEqual([
    "Ascending true",
    "Descending false",
    "Pin to left",
    "Pin to right",
  ]);
  await closeMenu();
  await openMenu("Status");
  expect(menuItems()).toStrictEqual(["Pin to left", "Pin to right", "Hide column"]);
  await closeMenu();
  await openMenu("Rank");
  expect(menuItems()).toStrictEqual([
    "Ascending false",
    "Descending false",
    "Pin to left",
    "Pin to right",
    "Hide column",
  ]);
  await closeMenu();
});

it("sorts from the menu and removes the parameter for the default order", async () => {
  const fixture = await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  await openMenu("Rank");
  await userEvent.click(menu.getByRole("menuitemradio", { name: "Ascending" }));
  await expect.element(menu).not.toBeInTheDocument();
  await expect.poll(() => fixture.result().table.search.sort).toBe("rank");
  await openMenu("Record title");
  await userEvent.click(menu.getByRole("menuitemradio", { name: "Descending" }));
  await expect.poll(() => fixture.result().table.search.sort).toBe("-title");
  await openMenu("Record title");
  await userEvent.click(menu.getByRole("menuitemradio", { name: "Ascending" }));
  await expect.poll(() => fixture.result().table.search.sort).toBeUndefined();
});

it("pins at the inner edge, switches sides, unpins to the manual order and hides", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({ columns: COLUMNS, settings: { persistenceKey: "header-menu", onChange } });
  await expect.element(firstRecord).toBeVisible();
  const pinning = () => onChange.mock.lastCall?.[0]?.pinning;
  await openMenu("Rank");
  await userEvent.click(menu.getByRole("menuitem", { name: "Pin to left" }));
  await expect.poll(pinning).toStrictEqual({ start: ["rank"], end: [] });
  await openMenu("Status");
  await userEvent.click(menu.getByRole("menuitem", { name: "Pin to left" }));
  await expect.poll(pinning).toStrictEqual({ start: ["rank", "status"], end: [] });
  expect(headerNames().slice(0, 3)).toStrictEqual(["Rank", "Status", "Record title"]);
  await openMenu("Status");
  expect(menuItems()).toStrictEqual(["Pin to right", "Unpin", "Hide column"]);
  await userEvent.click(menu.getByRole("menuitem", { name: "Pin to right" }));
  await expect.poll(pinning).toStrictEqual({ start: ["rank"], end: ["status"] });
  await openMenu("Status");
  expect(menuItems()).toStrictEqual(["Pin to left", "Unpin", "Hide column"]);
  await userEvent.click(menu.getByRole("menuitem", { name: "Unpin" }));
  await openMenu("Rank");
  await userEvent.click(menu.getByRole("menuitem", { name: "Unpin" }));
  await expect.poll(pinning).toStrictEqual({ start: [], end: [] });
  expect(headerNames()).toStrictEqual(["Record title", "Status", "Rank", ""]);
  await openMenu("Status");
  await userEvent.click(menu.getByRole("menuitem", { name: "Hide column" }));
  await expect.poll(() => onChange.mock.lastCall?.[0]?.hidden).toStrictEqual(["status"]);
  expect(headerNames()).toStrictEqual(["Record title", "Rank", ""]);
});

it("keeps a pin the cap releases and notes it in that column's menu", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({
    columns: COLUMNS,
    settings: { persistenceKey: "header-menu-cap", onChange },
    // Two thirds of 540px holds Record title but not Rank beside it.
    width: 540,
  });
  await expect.element(firstRecord).toBeVisible();
  await openMenu("Record title");
  await userEvent.click(menu.getByRole("menuitem", { name: "Pin to left" }));
  await openMenu("Rank");
  await userEvent.click(menu.getByRole("menuitem", { name: "Pin to left" }));
  await expect
    .poll(() => onChange.mock.lastCall?.[0]?.pinning)
    .toStrictEqual({ start: ["title", "rank"], end: [] });
  await openMenu("Rank");
  expect(menuItems()).toStrictEqual([
    "Ascending false",
    "Descending false",
    "Pin to right",
    "Unpin",
    "Some pinned columns are temporarily unpinned to leave room for scrolling.",
    "Hide column",
  ]);
  await closeMenu();
  await openMenu("Record title");
  expect(menuItems()).not.toContain(
    "Some pinned columns are temporarily unpinned to leave room for scrolling.",
  );
  await closeMenu();
});

it("offers no pin items below 768px", async () => {
  await page.viewport(600, 900);
  await mountCard({ columns: COLUMNS, layout: "table" });
  await expect.element(firstRecord).toBeVisible();
  await openMenu("Status");
  expect(menuItems()).toStrictEqual(["Hide column"]);
  await closeMenu();
});

it("opens the menu from a touch hold on the sort area without sorting, keeping focus in the menu", async () => {
  onTestFinished(stopTouchEmulation);
  const fixture = await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  await touch(
    "touchStart",
    centre(header("Rank").querySelector("[data-header-sort]") ?? header("Rank")),
  );
  await expect.element(menu).toBeVisible();
  await touch("touchEnd");
  // A real input round trip lets the release's mouse events land before focus is checked.
  await userEvent.keyboard("{Shift}");
  expect(menu.element().contains(document.activeElement)).toBe(true);
  await closeMenu();
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("names the menu after its column", async () => {
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  await openMenu("Status");
  await expect
    .element(page.getByRole("menu", { name: "Status column options", exact: true }))
    .toBeVisible();
  await closeMenu();
});

it("opens a touch hold at the touch point after the ⋮ button opened the menu", async () => {
  onTestFinished(stopTouchEmulation);
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  await userEvent.hover(columnHeader("Record title"));
  await userEvent.click(menuButton("Record title"));
  await expect.element(menu).toBeVisible();
  await closeMenu();
  // The title sits at the header's start, far from the ⋮ button at its end.
  const point = centre(
    header("Record title").querySelector("[data-header-sort]") ?? header("Record title"),
  );
  await touch("touchStart", point);
  await expect.element(menu).toBeVisible();
  await touch("touchEnd");
  expect(Math.abs(menu.element().getBoundingClientRect().left - point.x)).toBeLessThan(40);
  await closeMenu();
});

it("leaves a touch hold on the filter to the filter", async () => {
  onTestFinished(stopTouchEmulation);
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  const filter = header("Record title").querySelector("[data-header-filter] button");
  if (!filter) {
    throw new Error("Expected the Record title filter");
  }
  await touch("touchStart", centre(filter));
  // Longer than Base UI's 500ms hold.
  await new Promise((resolve) => setTimeout(resolve, 700));
  expect(menu.query()).toBeNull();
  await touch("touchCancel");
});
