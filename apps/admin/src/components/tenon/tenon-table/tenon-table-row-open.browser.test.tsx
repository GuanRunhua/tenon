import { createPortal } from "react-dom";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { Switch } from "#/components/ui/switch.tsx";
import { mouse } from "#test/pointer.ts";
import {
  cleanupCard,
  COLUMN_HELPER,
  mountCard,
  PAGE,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";
import type { Page } from "#test/tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

const RECORD = PAGE.items[0];
const firstRecord = page.getByText("First record", { exact: true });
const chevron = page.getByRole("button", { name: "View details", exact: true });
function openSpy() {
  return vi.fn<(record: Page["items"][number]) => void>();
}
// Header and body cells are layout structure; their texts and boxes give the column placement.
function headerTexts() {
  return Array.from(table().querySelectorAll("thead th"), (header) => header.textContent);
}
function bodyCells() {
  return [...table().querySelectorAll<HTMLElement>("tbody tr:first-child td")];
}
function row() {
  const element = table().querySelector<HTMLElement>("tbody tr");
  if (!element) {
    throw new Error("Expected a body row");
  }
  return element;
}

it("appends a 52px unpinned chevron column last, also under a saved order that reorders the columns", async () => {
  await mountCard({
    onRowOpen: openSpy(),
    settings: {
      value: { order: ["status", "title"], pinning: { start: [], end: [] } },
      onChange: () => {},
    },
  });
  await expect.element(chevron).toBeVisible();
  expect(headerTexts()).toStrictEqual(["Status", "Record title", ""]);
  const cell = bodyCells().at(-1);
  expect(cell?.contains(chevron.element())).toBe(true);
  expect(cell?.getBoundingClientRect().width).toBe(52);
  expect(cell && getComputedStyle(cell).position).not.toBe("sticky");
  expect(chevron.element().getAttribute("aria-haspopup")).toBe("dialog");
  expect(chevron.element().getAttribute("data-row-action-id")).toBe(RECORD?.id);
});

it("keeps the chevron column sticky after end pins", async () => {
  await mountCard({
    onRowOpen: openSpy(),
    settings: { value: { pinning: { start: [], end: ["status"] } }, onChange: () => {} },
  });
  await expect.element(chevron).toBeVisible();
  expect(headerTexts()).toStrictEqual(["Record title", "Status", ""]);
  const [, status, open] = bodyCells();
  expect(open && getComputedStyle(open).position).toBe("sticky");
  expect(open && getComputedStyle(open).right).toBe("0px");
  expect(status && getComputedStyle(status).position).toBe("sticky");
  expect(status && getComputedStyle(status).right).toBe("52px");
});

it("opens a row from a click on its cells and moves focus to the row's chevron", async () => {
  const onRowOpen = openSpy();
  await mountCard({ onRowOpen });
  await expect.element(firstRecord).toBeVisible();
  expect(getComputedStyle(row()).cursor).toBe("pointer");
  await userEvent.click(firstRecord);
  expect(onRowOpen).toHaveBeenCalledExactlyOnceWith(RECORD);
  await expect.element(chevron).toHaveFocus();
  // A mouse click leaves no focus ring on the chevron.
  expect(chevron.element().matches(":focus-visible")).toBe(false);
});

it("keeps rows plain without a row-open handler", async () => {
  await mountCard();
  await expect.element(firstRecord).toBeVisible();
  expect(headerTexts()).toStrictEqual(["Record title", "Status"]);
  expect(getComputedStyle(row()).cursor).not.toBe("pointer");
});

it("ignores a click that ends a text selection in the row", async () => {
  const onRowOpen = openSpy();
  await mountCard({ onRowOpen });
  await expect.element(firstRecord).toBeVisible();
  const box = firstRecord.element().getBoundingClientRect();
  const y = box.top + box.height / 2;
  await mouse("mousePressed", box.left + 1, y);
  await mouse("mouseMoved", box.left + 40, y);
  await mouse("mouseReleased", box.left + 40, y);
  expect(getSelection()?.isCollapsed).toBe(false);
  expect(onRowOpen).not.toHaveBeenCalled();
  // A plain click collapses the selection as it presses, so it opens.
  await userEvent.click(firstRecord);
  expect(onRowOpen).toHaveBeenCalledExactlyOnceWith(RECORD);
});

it("ignores clicks on controls in the row and in popups portalled from it", async () => {
  const onRowOpen = openSpy();
  await mountCard({
    onRowOpen,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.display({
        id: "controls",
        header: "Controls",
        size: 640,
        maxSize: 640,
        cell: () => (
          <>
            <Switch aria-label="Row switch" />
            <a href="#row-link" onClick={(event) => event.preventDefault()}>
              Row link
            </a>
            <button type="button">Row button</button>
            <input aria-label="Row input" />
            <select aria-label="Row select">
              <option>One</option>
            </select>
            <textarea aria-label="Row textarea" />
            <label>
              Row label
              <input type="checkbox" />
            </label>
            <span role="button" tabIndex={0}>
              Role button
            </span>
            <span role="checkbox" aria-checked="false" tabIndex={0}>
              Role checkbox
            </span>
            <span role="menuitem" tabIndex={-1}>
              Role menuitem
            </span>
            {createPortal(<p>Portalled note</p>, document.body)}
          </>
        ),
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  for (const target of [
    page.getByRole("switch", { name: "Row switch" }),
    page.getByRole("link", { name: "Row link" }),
    page.getByRole("button", { name: "Row button" }),
    page.getByRole("textbox", { name: "Row input" }),
    page.getByRole("combobox", { name: "Row select" }),
    page.getByRole("textbox", { name: "Row textarea" }),
    page.getByText("Row label", { exact: true }),
    page.getByRole("button", { name: "Role button" }),
    page.getByRole("checkbox", { name: "Role checkbox" }),
    page.getByRole("menuitem", { name: "Role menuitem" }),
    page.getByText("Portalled note", { exact: true }),
  ]) {
    await userEvent.click(target);
    await userEvent.keyboard("{Escape}");
  }
  expect(onRowOpen).not.toHaveBeenCalled();
});

it("opens from the chevron by keyboard once per press", async () => {
  const onRowOpen = openSpy();
  await mountCard({ onRowOpen });
  await expect.element(chevron).toBeVisible();
  chevron.element().focus();
  await userEvent.keyboard("{Enter}");
  expect(onRowOpen).toHaveBeenCalledExactlyOnceWith(RECORD);
  await userEvent.keyboard(" ");
  expect(onRowOpen).toHaveBeenCalledTimes(2);
});

it("returns focus to the chevron after a row click opened a record and it closed", async () => {
  const fixture = await mountCard({ onRowOpen: openSpy() });
  await expect.element(firstRecord).toBeVisible();
  await userEvent.click(firstRecord);
  await expect.element(chevron).toHaveFocus();
  // The record's popup takes focus while it is open.
  page.getByRole("button", { name: "Refresh", exact: true }).element().focus();
  fixture.result().actions.returnFocus(RECORD?.id);
  await expect.element(chevron).toHaveFocus();
});

it("leaves the chevron column out of the Columns list", async () => {
  await mountCard({ onRowOpen: openSpy() });
  await expect.element(chevron).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Table settings", exact: true }));
  const popover = page.getByRole("dialog", { name: "Table settings", exact: true });
  await expect.element(popover).toBeVisible();
  await expect.element(popover.getByRole("checkbox", { name: "Record title" })).toBeVisible();
  await expect.element(popover.getByRole("checkbox", { name: "Status" })).toBeVisible();
  expect(popover.getByRole("checkbox").elements()).toHaveLength(2);
});
