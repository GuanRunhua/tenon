import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import {
  column,
  current,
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
