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

const settingsButton = page.getByRole("button", { name: "Settings", exact: true });
const dialog = page.getByRole("dialog");
const saveButton = dialog.getByRole("button", { name: "Save", exact: true });
const firstRecord = page.getByText("First record", { exact: true });
function bodyCells() {
  return [...table().querySelectorAll<HTMLElement>("tbody tr:first-child td")];
}
// Open a row's actions menu and choose an item; the menu closes before the next step.
async function selectMenu(column: string, item: string) {
  await userEvent.click(page.getByRole("button", { name: `Settings for ${column}`, exact: true }));
  await userEvent.click(page.getByRole("menuitem", { name: item, exact: true }));
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
}
async function save() {
  await userEvent.click(saveButton);
  await expect.element(dialog).not.toBeInTheDocument();
}

it.each([false, { tools: { settings: false } }] as const)(
  "hides the settings trigger with toolbar %s",
  async (toolbar) => {
    await mountCard({ toolbar });
    await expect.element(page.getByRole("table")).toBeInTheDocument();
    await expect.element(settingsButton).not.toBeInTheDocument();
  },
);

it("owns the settings tool and applies visibility only after Save", async () => {
  const fixture = await mountCard();
  await expect.element(firstRecord).toBeVisible();
  await userEvent.click(settingsButton);
  await userEvent.click(dialog.getByRole("checkbox", { name: "Record title", exact: true }));
  await expect.element(firstRecord).toBeVisible();
  await save();
  await expect.element(firstRecord).not.toBeInTheDocument();
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("reorders visible cells through panel moves and fills before an end pin", async () => {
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
  await userEvent.click(settingsButton);
  await selectMenu("Status", "Move up");
  await save();
  expect(bodyCells().map((cell) => cell.textContent)).toStrictEqual(["Done", "First record"]);
  await userEvent.click(settingsButton);
  await selectMenu("Record title", "Pin right");
  await save();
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
