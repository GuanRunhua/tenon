import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";

import {
  budgetCheckbox,
  current,
  MODES,
  mountPreferences,
  saveButton,
  setEditing,
  settingsButton,
  settingsDialog,
  setUpPreferences,
  tearDownPreferences,
  waitForSettingsClosed,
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
  "the actual Settings draft cannot save through an active edit and works after restoration (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mountPreferences(mode);
    await userEvent.click(settingsButton);
    await userEvent.click(budgetCheckbox);
    await expect.element(saveButton).toBeEnabled();
    await setEditing(true);
    await waitForSettingsClosed();
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(current().owner.value.hidden).toContain("budget");
    await setEditing(false);
    await expect.element(settingsDialog).not.toBeInTheDocument();
    await userEvent.click(settingsButton);
    await expect.element(budgetCheckbox).toHaveAttribute("aria-checked", "false");
    await userEvent.click(budgetCheckbox);
    await userEvent.click(saveButton);
    await waitForSettingsClosed();
    expect(fixture.changed).toHaveBeenCalledTimes(1);
    expect(current().owner.value.hidden).not.toContain("budget");
    expect(current().owner.raw?.hidden).toContain("absent");
  },
);

it("keeps the native Settings exit mounted and inert after unlock and rejects its retired Save", async () => {
  // The exit under test is the motion users without reduced motion see.
  await setReducedMotion("no-preference");
  const fixture = await mountPreferences("controlled");
  await userEvent.click(settingsButton);
  await expect.element(settingsDialog).toBeVisible();
  const popup = settingsDialog.element();
  await userEvent.click(budgetCheckbox);
  await expect.element(saveButton).toBeEnabled();
  const save = saveButton.element();
  // Hold the popup's real exit animation from the moment it starts, so the exit can be inspected;
  // the observer runs before the next style pass, when the closing animation already exists.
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
    // A press where the retired Save sits reaches nothing: the closing popup is inert.
    await userEvent.click(save, { force: true });
    expect(fixture.changed).not.toHaveBeenCalled();
    await setEditing(false);
    expect(popup.isConnected).toBe(true);
    expect(popup.hasAttribute("inert")).toBe(true);
    await expect.element(settingsButton).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(save, { force: true });
    expect(fixture.changed).not.toHaveBeenCalled();
  } finally {
    observer.disconnect();
    for (const animation of held) {
      animation.play();
    }
  }
  await expect.poll(() => popup.isConnected).toBe(false);
  await userEvent.click(settingsButton);
  await expect.element(saveButton).toBeDisabled();
  await expect.element(budgetCheckbox).toHaveAttribute("aria-checked", "false");
});
