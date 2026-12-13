import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";

import { mountList, offsetPage, offsetRead, OffsetList } from "#test/table-view.tsx";

// The old matchMedia stub matched every query, including the desktop one.
beforeEach(() => page.viewport(1280, 800));
afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

// The rectangle the Button's coarse `::after` covers, inside its 1px border.
function touchTarget(element: Element) {
  const box = element.getBoundingClientRect();
  const after = getComputedStyle(element, "::after");
  const border = Number.parseFloat(getComputedStyle(element).borderTopWidth);
  return {
    left: box.left + border + Number.parseFloat(after.left),
    right: box.right - border - Number.parseFloat(after.right),
    top: box.top + border + Number.parseFloat(after.top),
    bottom: box.bottom - border - Number.parseFloat(after.bottom),
  };
}

it("draws 32px page buttons whose 44px coarse targets do not overlap", async () => {
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  offsetRead.mockImplementation(async (input) => offsetPage(input, 60));
  await mountList(OffsetList, "/?page=2");
  const buttons = page
    .getByRole("navigation", { name: "Page 2 of 3", exact: true })
    .getByRole("button");
  await expect.poll(() => buttons.elements()).toHaveLength(4);
  const targets = buttons.elements().map((button) => {
    expect(button.getBoundingClientRect().width).toBe(32);
    expect(button.getBoundingClientRect().height).toBe(32);
    return touchTarget(button);
  });
  for (const box of targets) {
    expect(box.right - box.left).toBeGreaterThanOrEqual(44);
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(44);
  }
  // In one row, no target overlaps its neighbour exactly when every edge follows the one before.
  const edges = targets.flatMap((box) => [box.left, box.right]);
  expect(edges).toStrictEqual(edges.toSorted((a, b) => a - b));
});
