import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  column,
  current,
  MODES,
  mountPreferences,
  resizeHandle,
  setEditing,
  setUpPreferences,
  tearDownPreferences,
} from "#test/data-table-preferences.tsx";
import { centre, mouse, stopTouchEmulation, touch } from "#test/pointer.ts";

beforeEach(setUpPreferences);
afterEach(async () => {
  tearDownPreferences();
  await stopTouchEmulation();
});

// Actual native document listeners must retire the old gesture even when editing ends first.
it.each(MODES)(
  "cancels an active native resize on lock and consumes its late release (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mountPreferences(mode);
    const before = structuredClone(current().owner.raw);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    const start = centre(resizeHandle);
    await mouse("mousePressed", start.x, start.y);
    await mouse("mouseMoved", start.x + 40, start.y);
    await expect.poll(() => column("name").getSize()).toBe(240);
    expect(column("name").getIsResizing()).toBe(true);
    expect(fixture.changed).not.toHaveBeenCalled();
    await setEditing(true);
    await expect.poll(() => column("name").getIsResizing()).toBe(false);
    expect(column("name").getSize()).toBe(200);
    expect(current().owner.raw).toStrictEqual(before);
    await setEditing(false);
    await mouse("mouseMoved", start.x + 70, start.y);
    await mouse("mouseReleased", start.x + 80, start.y);
    // The release reached the retired gesture's document listeners; a new size would show here.
    await expect.element(resizeHandle).toHaveAttribute("aria-valuenow", "200");
    expect(column("name").getIsResizing()).toBe(false);
    expect(column("name").getSize()).toBe(200);
    expect(current().owner.raw).toStrictEqual(before);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    // Name's header cell is its own keyboard target; Alt+→ widens it.
    resizeHandle.element().closest("th")?.focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await expect.poll(() => current().owner.value.sizes.name).toBe(208);
    expect(fixture.changed).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(mode === "stored" ? 1 : 0);
  },
);

it("retires an active native touch resize on lock and accepts the next gesture after touchcancel", async () => {
  const fixture = await mountPreferences("controlled");
  const before = structuredClone(current().owner.raw);
  const start = centre(resizeHandle);
  await touch("touchStart", start);
  await touch("touchMove", { x: start.x + 40, y: start.y });
  await expect.poll(() => column("name").getSize()).toBe(240);
  await setEditing(true);
  await touch("touchCancel");
  await expect.poll(() => column("name").getIsResizing()).toBe(false);
  expect(column("name").getSize()).toBe(200);
  expect(current().owner.raw).toStrictEqual(before);
  expect(fixture.changed).not.toHaveBeenCalled();
  await stopTouchEmulation();
  await setEditing(false);
  const next = centre(resizeHandle);
  await mouse("mousePressed", next.x, next.y);
  await mouse("mouseMoved", next.x + 32, next.y);
  await mouse("mouseReleased", next.x + 32, next.y);
  await expect.poll(() => current().owner.value.sizes.name).toBe(232);
  expect(column("name").getIsResizing()).toBe(false);
  expect(fixture.changed).toHaveBeenCalledTimes(1);
});
