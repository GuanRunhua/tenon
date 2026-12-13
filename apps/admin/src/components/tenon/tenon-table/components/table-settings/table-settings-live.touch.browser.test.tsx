import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

import { centre, stopTouchEmulation, touch } from "#test/pointer.ts";
import { button, mountSettings, sectionIds, setUpSettings } from "#test/table-settings.tsx";

beforeEach(() => setUpSettings());
afterEach(async () => {
  localStorage.clear();
  await stopTouchEmulation();
});

it("drops a tapped row in place on a second tap of its grip, by finger too", async () => {
  const fixture = await mountSettings();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(() => matchMedia("(pointer: coarse)").matches).toBe(true);
  const grip = button("Reorder Email");
  // The column list loads lazily, and no earlier test in this file has loaded it.
  await expect.element(grip).toBeVisible();
  for (const pressed of ["true", "false"]) {
    await touch("touchStart", centre(grip));
    await touch("touchEnd");
    await expect.element(grip).toHaveAttribute("aria-pressed", pressed);
  }
  expect(sectionIds("center")).toStrictEqual(["name", "email", "status"]);
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("always shows pin toggles on coarse pointers, 44px apart", async () => {
  await mountSettings();
  const pins = () => button("Pin Email left").element().parentElement ?? document.body;
  const opacity = () => getComputedStyle(pins()).opacity;
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(opacity).toBe("1");
  const row = document.querySelector('[data-column-id="email"]')?.getBoundingClientRect();
  expect(row?.height).toBeGreaterThanOrEqual(44);
  expect(centre(button("Pin Email right")).x - centre(button("Pin Email left")).x).toBe(44);
});
