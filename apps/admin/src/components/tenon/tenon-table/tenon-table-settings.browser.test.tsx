import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanupCard,
  COLUMN_HELPER,
  ENUM_OPTIONS,
  mountCard,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

const gear = page.getByRole("button", { name: "Table settings", exact: true });
const popover = page.getByRole("dialog", { name: "Table settings", exact: true });
const firstRecord = page.getByText("First record", { exact: true });
function bodyCells() {
  return [...table().querySelectorAll<HTMLElement>("tbody tr:first-child td")];
}
async function openColumns() {
  await userEvent.click(gear);
  await expect.element(popover).toBeVisible();
}

it.each([false, { tools: { settings: false } }] as const)(
  "offers no gear with toolbar %s",
  async (toolbar) => {
    await mountCard({ toolbar });
    await expect.element(page.getByRole("table")).toBeInTheDocument();
    await expect.element(gear).not.toBeInTheDocument();
  },
);

it("replaces the Settings dialog trigger with the gear's popover and applies visibility at once", async () => {
  const fixture = await mountCard();
  await expect.element(firstRecord).toBeVisible();
  expect(page.getByRole("button", { name: "Settings", exact: true }).query()).toBeNull();
  await openColumns();
  await userEvent.click(popover.getByRole("checkbox", { name: "Record title", exact: true }));
  await expect.element(firstRecord).not.toBeInTheDocument();
  await expect.element(popover).toBeVisible();
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("reorders visible cells through grip keys and fills before an end pin", async () => {
  await mountCard({
    width: 800,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  await openColumns();
  // Focus the grip by script, then press the key under test.
  page.getByRole("button", { name: "Reorder Status", exact: true }).element().focus();
  await userEvent.keyboard("{ArrowUp}");
  await expect
    .poll(() => bodyCells().map((cell) => cell.textContent))
    .toStrictEqual(["Done", "First record"]);
  await userEvent.click(page.getByRole("button", { name: "Pin Record title right", exact: true }));
  await userEvent.keyboard("{Escape}");
  await expect.element(popover).not.toBeInTheDocument();
  const cells = bodyCells();
  expect(cells.map((cell) => cell.textContent)).toStrictEqual(["Done", "First record"]);
  // Status, now the only unpinned column, takes the leftover width beyond its 144px.
  expect(cells[0]?.getBoundingClientRect().width).toBeGreaterThan(400);
  expect(getComputedStyle(cells[1] ?? document.body).position).toBe("sticky");
  // The end pin sits flush with the scrollport's end.
  expect(Math.round(cells[1]?.getBoundingClientRect().right ?? 0)).toBe(
    Math.round(table().parentElement?.getBoundingClientRect().right ?? -1),
  );
});
