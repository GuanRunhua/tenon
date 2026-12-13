import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";

import { cleanupCard, mountCard, setUpCard } from "#test/tenon-table.tsx";

beforeEach(setUpCard);
afterEach(async () => {
  cleanupCard();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

function removeButtons() {
  return page.getByRole("button", { name: /^Remove / });
}
const clearAll = page.getByRole("button", { name: "Clear all", exact: true });

// The rectangle the Button's coarse `::after` covers, inside its 1px border.
function target(element: Element) {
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

it("gives each chip action a 44px coarse target that no neighbour overlaps, also when chips wrap", async () => {
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  // A narrow card wraps the chips onto separate rows of the toolbar's start group.
  const fixture = await mountCard({
    search: { status: "ready", enabled: false, rank: 0 },
    width: 420,
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const buttons = [...removeButtons().elements(), clearAll.element()];
  expect(buttons).toHaveLength(4);
  const rows = new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
  expect(rows.size).toBeGreaterThan(1);
  const targets = buttons.map(target);
  for (const box of targets) {
    expect(box.right - box.left).toBeGreaterThanOrEqual(44);
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(44);
  }
  for (const [index, box] of targets.entries()) {
    for (const other of targets.slice(index + 1)) {
      const apart =
        box.right <= other.left ||
        other.right <= box.left ||
        box.bottom <= other.top ||
        other.bottom <= box.top;
      expect(apart).toBe(true);
    }
  }
  // Each chip × is still 24px drawn and takes taps across its whole target.
  for (const button of buttons.slice(0, 3)) {
    expect(button.getBoundingClientRect().width).toBe(24);
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    expect(document.elementFromPoint(x - 21, y - 21)).toBe(button);
    expect(document.elementFromPoint(x + 21, y + 21)).toBe(button);
  }
});
