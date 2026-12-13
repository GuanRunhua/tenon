import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";

import { centre, stopTouchEmulation, touch } from "#test/pointer.ts";
import { cleanupCard, mountCard, resizeHandle, scrollport, setUpCard } from "#test/tenon-table.tsx";

import type { TenonTableSettings } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(async () => {
  await stopTouchEmulation();
  cleanupCard();
});

const titleHandle = resizeHandle("Record title");
const firstRecord = page.getByText("First record", { exact: true });

it("gives every resize handle a 44px touch target at a 14px root, the last one inside the table", async () => {
  document.documentElement.style.fontSize = "14px";
  onTestFinished(() => {
    document.documentElement.style.fontSize = "";
  });
  await mountCard({ width: 900 });
  await expect.element(firstRecord).toBeVisible();
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const title = titleHandle.element();
  const status = resizeHandle("Status").element();
  const { x, y } = centre(title);
  expect(document.elementFromPoint(x - 21, y)).toBe(title);
  expect(document.elementFromPoint(x + 21, y)).toBe(title);
  // The last handle's target starts at the table's edge and reaches 44px into the table.
  const edge = status.getBoundingClientRect().right;
  expect(document.elementFromPoint(edge - 43, y)).toBe(status);
  expect(scrollport().scrollWidth).toBe(scrollport().clientWidth);
});

it("uses native touch move/cancel and keeps sort separate from the resize gesture", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    width: 600,
    settings: { persistenceKey: "touch-records", onChange },
  });
  await expect.element(firstRecord).toBeVisible();
  const start = centre(titleHandle);
  await touch("touchStart", start);
  await touch("touchMove", { x: start.x + 16, y: start.y });
  // The fill column's touch gesture starts from its rendered 456px.
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "472");
  expect(onChange).not.toHaveBeenCalled();
  await touch("touchCancel");
  await expect.poll(() => onChange.mock.calls.length).toBe(1);
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 472, status: 144 });
  expect(fixture.result().table.search.sort).toBeUndefined();
});
