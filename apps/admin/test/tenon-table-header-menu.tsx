import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { COLUMN_HELPER, ENUM_OPTIONS, table } from "#test/tenon-table.tsx";

// The shared columns and menu queries of the split TenonTable header menu tests.

// Record title stands in for Users' Name (sorts, never hides) and Status for Roles (no sort).
export const COLUMNS = COLUMN_HELPER.columns([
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
export const firstRecord = page.getByText("First record", { exact: true });
export const menu = page.getByRole("menu");
export function menuButton(name: string) {
  return page.getByRole("button", { name: `${name} column options`, exact: true });
}
export function header(name: string) {
  const cell = [...table().querySelectorAll<HTMLElement>("thead th")].find(
    (th) => th.firstElementChild?.textContent === name,
  );
  if (!cell) {
    throw new Error(`Expected the ${name} header`);
  }
  return cell;
}
export async function closeMenu() {
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
}
