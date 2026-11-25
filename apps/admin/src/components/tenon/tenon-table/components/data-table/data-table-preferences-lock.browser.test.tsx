import { getDefaultColumnResizingState } from "@tanstack/react-table/static-functions";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  BASELINE,
  budgetEditor,
  column,
  current,
  MODES,
  mountPreferences,
  refreshRows,
  resizeHandle,
  columnsPopover,
  gear,
  setEditing,
  setUpPreferences,
  STORAGE_KEY,
  tearDownPreferences,
} from "#test/data-table-preferences.tsx";

beforeEach(setUpPreferences);
afterEach(tearDownPreferences);

// Reading an entry renews the cache's time of last use; compare the settings it keeps.
function parseSettingsWithoutSavedAt(entry: string | null) {
  const { savedAt: _savedAt, ...settings }: Record<string, unknown> = JSON.parse(entry ?? "{}");
  return settings;
}

it.each(MODES)(
  "reveals only an existing authorized editor and freezes every native preference channel (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mountPreferences(mode);
    const before = structuredClone(current().owner.raw);
    const storedBefore = localStorage.getItem(STORAGE_KEY);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    expect(column("budget").getIsVisible()).toBe(false);
    await expect.element(resizeHandle).toBeInTheDocument();
    await setEditing(true);
    const node = budgetEditor.element();
    expect(node).toBeInstanceOf(HTMLInputElement);
    expect(node.closest("td")).not.toBeNull();
    expect(column("budget").getIsVisible()).toBe(true);
    expect(column("budget").getIsPinned()).toBe("end");
    expect(current().owner.value.hidden).toContain("budget");
    expect(
      current()
        .table.getAllLeafColumns()
        .map(({ id }) => id),
    ).not.toContain("permission-excluded");
    await expect.element(gear).toBeDisabled();
    // A press on the disabled gear is a real click that opens nothing.
    await userEvent.click(gear, { force: true });
    await expect.element(columnsPopover).not.toBeInTheDocument();
    expect(document.querySelector('[data-column-divider="resize"]')).toBeNull();
    // Every native engine channel a header, menu or plugin could call.
    const table = current().table;
    table.setColumnOrder(["note", "budget", "name"]);
    table.resetColumnOrder();
    table.setColumnPinning({ start: ["note"], end: [] });
    table.resetColumnPinning();
    table.setColumnVisibility({ name: true, note: false, budget: true });
    table.resetColumnVisibility();
    table.setColumnResizing({
      ...getDefaultColumnResizingState(),
      isResizingColumn: "name",
      columnSizingStart: [["name", 200]],
      startSize: 200,
      deltaOffset: 40,
    });
    table.setColumnSizing((previous) => ({ ...previous, name: 240 }));
    table.resetColumnSizing();
    table.setColumnResizing(getDefaultColumnResizingState());
    await refreshRows();
    expect(budgetEditor.element()).toBe(node);
    expect(current().owner.raw).toStrictEqual(before);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await setEditing(false);
    expect(column("budget").getIsVisible()).toBe(false);
    expect(current().owner.raw).toStrictEqual(before);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(storedBefore);
    await expect.element(gear).toBeEnabled();
    await expect.element(resizeHandle).toBeInTheDocument();
  },
);

it.each(MODES)(
  "ordinary header/controller writes still commit original preferences without reveal leakage (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mountPreferences(mode);
    await setEditing(true);
    await setEditing(false);
    const write = vi.spyOn(Storage.prototype, "setItem");
    // Name's header cell is its own keyboard target; Alt+→ widens it.
    resizeHandle.element().closest("th")?.focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await expect.poll(() => current().owner.value.sizes.name).toBe(208);
    expect(fixture.changed).toHaveBeenCalledTimes(1);
    // Each write must reach the next render before the next one, as separate user actions do.
    current().table.setColumnOrder(["note", "name", "budget"]);
    await expect.poll(() => current().owner.value.order).toStrictEqual(["note", "name", "budget"]);
    current().table.setColumnPinning({ start: ["note"], end: ["budget"] });
    await expect
      .poll(() => current().owner.value.pinning)
      .toStrictEqual({ start: ["note"], end: ["budget"] });
    current().table.setColumnVisibility((previous) => ({ ...previous, note: false }));
    await expect
      .poll(() => current().owner.value.hidden.toSorted())
      .toStrictEqual(["budget", "note"]);
    expect(fixture.changed).toHaveBeenCalledTimes(4);
    expect(current().owner.value.order).toStrictEqual(["note", "name", "budget"]);
    expect(current().owner.value.pinning).toStrictEqual({ start: ["note"], end: ["budget"] });
    expect(current().owner.raw?.hidden).toContain("absent");
    expect(current().owner.raw?.sizes?.absent).toBe(123);
    expect(write).toHaveBeenCalledTimes(mode === "stored" ? 4 : 0);
    const acknowledged = structuredClone(current().owner.raw);
    await setEditing(true);
    expect(column("budget").getIsVisible()).toBe(true);
    expect(column("note").getIsVisible()).toBe(false);
    await setEditing(false);
    expect(current().owner.raw).toStrictEqual(acknowledged);
    expect(column("budget").getIsVisible()).toBe(false);
    expect(fixture.changed).toHaveBeenCalledTimes(4);
  },
);

it("reopens stored preferences after edit without saving the temporary reveal", async () => {
  const fixture = await mountPreferences("stored");
  const saved = localStorage.getItem(STORAGE_KEY);
  await setEditing(true);
  await fixture.screen.unmount();
  await mountPreferences("stored", false);
  expect(parseSettingsWithoutSavedAt(localStorage.getItem(STORAGE_KEY))).toStrictEqual(
    parseSettingsWithoutSavedAt(saved),
  );
  expect(column("budget").getIsVisible()).toBe(false);
  expect(current().owner.value.sizes.name).toBe(200);
  expect(current().owner.value.pinning.end).toStrictEqual(["budget"]);
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("restores the latest controlled preferences after an external value replacement during edit", async () => {
  const fixture = await mountPreferences("controlled");
  await setEditing(true);
  current().replaceControlled({
    ...BASELINE,
    hidden: ["budget", "note", "absent"],
    sizes: { ...BASELINE.sizes, note: 240 },
  });
  await expect.poll(() => current().owner.value.sizes.note).toBe(240);
  expect(column("budget").getIsVisible()).toBe(true);
  expect(column("note").getIsVisible()).toBe(false);
  await setEditing(false);
  expect(column("budget").getIsVisible()).toBe(false);
  expect(column("note").getIsVisible()).toBe(false);
  expect(current().owner.value.sizes.note).toBe(240);
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

it("drops the header menu's pin and hide items under the lock", async () => {
  await mountPreferences("controlled");
  const menu = page.getByRole("menu");
  const note = page.getByRole("columnheader").filter({ hasText: "Note" });
  await userEvent.click(note, { button: "right" });
  await expect.element(menu.getByRole("menuitem", { name: "Hide column" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await setEditing(true);
  // Nothing sorts here, so the lock leaves Note without a menu.
  await userEvent.click(note, { button: "right" });
  // A real input round trip lets an opening commit before the absence is checked.
  await userEvent.keyboard("{Shift}");
  expect(menu.query()).toBeNull();
});

it("keeps a sorting column's sort items under the lock", async () => {
  await mountPreferences("controlled", true, ["name"]);
  const menu = page.getByRole("menu");
  const name = page.getByRole("columnheader").filter({ hasText: "Name" });
  await userEvent.click(name, { button: "right" });
  await expect.element(menu.getByRole("menuitem", { name: "Pin to left" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  await setEditing(true);
  await userEvent.click(name, { button: "right" });
  await expect.element(menu).toBeVisible();
  expect(
    Array.from(menu.element().querySelectorAll('[role^="menuitem"]'), (item) => item.textContent),
  ).toStrictEqual(["Ascending", "Descending"]);
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
});

it("leaves a menu the lock removed closed when the lock ends", async () => {
  await mountPreferences("controlled");
  const menu = page.getByRole("menu");
  await userEvent.click(page.getByRole("columnheader").filter({ hasText: "Note" }), {
    button: "right",
  });
  await expect.element(menu).toBeVisible();
  await setEditing(true);
  await expect.element(menu).not.toBeInTheDocument();
  await setEditing(false);
  // A real input round trip lets a reopening commit before the absence is checked.
  await userEvent.keyboard("{Shift}");
  expect(menu.query()).toBeNull();
});
