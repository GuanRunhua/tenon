import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";

import {
  budgetCheckbox,
  columnsPopover,
  current,
  gear,
  MODES,
  mountPreferences,
  openColumns,
  setEditing,
  setUpPreferences,
  tearDownPreferences,
  waitForColumnsClosed,
} from "#test/data-table-preferences.tsx";

beforeEach(setUpPreferences);
afterEach(async () => {
  tearDownPreferences();
  await setReducedMotion("reduce");
});

// The project runs under reduced motion, where the popup closes without an exit transition.
async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}

it.each(MODES)(
  "the actual Columns popover closes without a write on an active edit and writes after restoration (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mountPreferences(mode);
    await openColumns();
    await setEditing(true);
    await waitForColumnsClosed();
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(current().owner.value.hidden).toContain("budget");
    await setEditing(false);
    await expect.element(columnsPopover).not.toBeInTheDocument();
    await openColumns();
    await expect.element(budgetCheckbox).toHaveAttribute("aria-checked", "false");
    await userEvent.click(budgetCheckbox);
    await expect.element(budgetCheckbox).toHaveAttribute("aria-checked", "true");
    expect(fixture.changed).toHaveBeenCalledTimes(1);
    expect(current().owner.value.hidden).not.toContain("budget");
    expect(current().owner.raw?.hidden).toContain("absent");
  },
);

it("keeps the native Columns exit mounted and inert after unlock and refuses its writes", async () => {
  // The exit under test is the motion users without reduced motion see.
  await setReducedMotion("no-preference");
  const fixture = await mountPreferences("controlled");
  await openColumns();
  const popup = columnsPopover.element();
  const checkbox = budgetCheckbox.element();
  // A close during the entry would reverse it from its start, leaving no exit to hold.
  await expect.poll(() => popup.getAnimations()).toHaveLength(0);
  // Hold the popup's real exit transition from the moment it starts, so the exit can be inspected;
  // the observer runs before the next style pass, and reading the animations starts the transition.
  const held = new Set<Animation>();
  const observer = new MutationObserver(() => {
    if (popup.hasAttribute("data-closed")) {
      for (const animation of popup.getAnimations()) {
        animation.pause();
        held.add(animation);
      }
    }
  });
  observer.observe(popup, { attributes: true });
  try {
    await setEditing(true);
    await expect.poll(() => popup.hasAttribute("data-closed")).toBe(true);
    await expect.poll(() => held.size).toBeGreaterThan(0);
    expect(popup.isConnected).toBe(true);
    expect(popup.hasAttribute("inert")).toBe(true);
    // A press where the retired checkbox sits reaches nothing: the closing popup is inert.
    await userEvent.click(checkbox, { force: true });
    expect(fixture.changed).not.toHaveBeenCalled();
    await setEditing(false);
    expect(popup.isConnected).toBe(true);
    expect(popup.hasAttribute("inert")).toBe(true);
    await expect.element(gear).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(checkbox, { force: true });
    expect(fixture.changed).not.toHaveBeenCalled();
  } finally {
    observer.disconnect();
    for (const animation of held) {
      animation.play();
    }
  }
  await expect.poll(() => popup.isConnected).toBe(false);
  await openColumns();
  await expect.element(budgetCheckbox).toHaveAttribute("aria-checked", "false");
});
