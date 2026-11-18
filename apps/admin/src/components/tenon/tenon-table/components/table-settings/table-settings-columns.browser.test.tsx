import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  button,
  columnCheckbox,
  gear,
  mountSettings,
  popover,
  sectionIds,
  setUpSettings,
  waitForClosed,
} from "#test/table-settings.tsx";

afterEach(() => {
  localStorage.clear();
});

it("opens the Table settings popover at the gear in one click, returns focus to the gear and closes on a second press", async () => {
  await setUpSettings();
  await mountSettings();
  await expect
    .element(page.getByRole("dialog", { name: "Table settings", exact: true }))
    .toBeVisible();
  await expect.element(gear).toHaveAttribute("aria-expanded", "true");
  // The popover sits just below the gear, overlapping it horizontally, once its 6px enter slide ends.
  await Promise.all(
    popover
      .element()
      .getAnimations()
      .map((animation) => animation.finished),
  );
  const anchor = gear.element().getBoundingClientRect();
  const box = popover.element().getBoundingClientRect();
  expect(box.top).toBeGreaterThanOrEqual(anchor.bottom);
  expect(box.top - anchor.bottom).toBeLessThanOrEqual(8);
  expect(box.left).toBeLessThan(anchor.right);
  expect(box.right).toBeGreaterThan(anchor.left);
  await expect.poll(() => popover.element().contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{Escape}");
  await waitForClosed();
  await expect.element(gear).toHaveFocus();
  await expect.element(gear).toHaveAttribute("aria-expanded", "false");
  // The gear is the popover's trigger, so a second press closes what the first opened.
  await userEvent.click(gear);
  await expect.element(popover).toBeVisible();
  await userEvent.click(gear);
  await waitForClosed();
});

it("fits the popover in a short window, scrolling its column list", async () => {
  await page.viewport(1280, 240);
  await mountSettings();
  await expect.element(popover).toBeVisible();
  const list = popover.element().querySelector("[data-column-section]")?.parentElement;
  expect(popover.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(innerHeight);
  expect(list && list.scrollHeight > list.clientHeight).toBe(true);
});

it("keeps always-visible columns reorderable by keyboard, with independent checkbox naming", async () => {
  await setUpSettings();
  const fixture = await mountSettings();
  const checkbox = columnCheckbox("Name");
  await expect.element(checkbox).toHaveAttribute("aria-disabled", "true");
  const labelId = checkbox.element().getAttribute("aria-labelledby");
  expect(labelId ? document.getElementById(labelId)?.textContent : null).toBe("Name");
  await expect.element(checkbox).toHaveAccessibleDescription("Always visible");
  const grip = button("Reorder Name");
  await expect.element(grip).toBeEnabled();
  // Focus the grip by script, then press the key under test.
  grip.element().focus();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(grip).toHaveFocus();
  expect(sectionIds("center")).toStrictEqual(["email", "name", "status"]);
  expect(fixture.result().value.order).toStrictEqual(["email", "name", "status", "actions"]);
});

it("restores focus to the replacement column grip after pinning and unpinning across sections", async () => {
  await setUpSettings();
  await mountSettings();
  const tooltip = () => document.querySelector('[data-slot="tooltip-content"]')?.textContent;
  // A key press puts the page in keyboard modality, so focusing by script shows the hint.
  await userEvent.keyboard("{Shift}");
  button("Pin Email left").element().focus();
  await expect.poll(tooltip).toBe("Pin Email left");
  await userEvent.click(button("Pin Email left"));
  await expect.element(button("Reorder Email")).toHaveFocus();
  expect(sectionIds("start")).toStrictEqual(["email"]);
  await userEvent.keyboard("{Shift}");
  button("Unpin Email").element().focus();
  await expect.poll(tooltip).toBe("Unpin Email");
  await userEvent.click(button("Unpin Email"));
  await expect.element(button("Reorder Email")).toHaveFocus();
  expect(sectionIds("center")).toStrictEqual(["name", "email", "status"]);
});

it("closes an open popover on lock and disables the gear until unlock", async () => {
  await setUpSettings();
  const fixture = await mountSettings();
  fixture.lock(true);
  await waitForClosed();
  await expect.element(gear).toBeDisabled();
  await userEvent.click(gear, { force: true });
  expect(popover.query()).toBeNull();
  fixture.lock(false);
  await expect.element(gear).toBeEnabled();
  await userEvent.click(gear);
  await expect.element(popover).toBeVisible();
  expect(fixture.changed).not.toHaveBeenCalled();
});
