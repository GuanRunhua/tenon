import { afterEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { mountFrame, resetLayout } from "#test/app-layout.tsx";

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  resetLayout();
});

it("keeps navigation search options at least 44px tall on coarse pointers at a 14px root", async () => {
  await mountFrame();
  await expect.element(page.getByRole("heading", { name: "Frame page" })).toBeVisible();
  expect(getComputedStyle(document.documentElement).fontSize).toBe("14px");
  await userEvent.keyboard("{Control>}k{/Control}");
  // Home has no trail line, so its option is a single line that needs the floor to reach 44px.
  await userEvent.fill(page.getByRole("combobox"), "Home");
  const option = page.getByRole("option", { name: "Home" });
  await expect.element(option).toBeVisible();
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  // The computed height ignores the dialog's opening scale(0.94), which the client rect includes.
  expect(Number.parseFloat(getComputedStyle(option.element()).height)).toBeGreaterThanOrEqual(44);
});
