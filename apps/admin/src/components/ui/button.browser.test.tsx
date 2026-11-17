import { afterEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { Button } from "./button.tsx";

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

// Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
async function useCoarsePointer() {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
}

const CORNERS: Array<[number, number]> = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

// Whether the element takes a tap at each corner of a width × height rectangle centred on it.
function takesCorners(element: Element, width: number, height: number) {
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  return CORNERS.map(
    ([dx, dy]) =>
      element === document.elementFromPoint(x + (dx * width) / 2, y + (dy * height) / 2),
  );
}

it("keeps a coarse Button's drawn size and centres a 44px hit area on it", async () => {
  await useCoarsePointer();
  await render(
    <div className="flex items-start gap-20 p-20">
      <Button size="icon" aria-label="Small" />
      <Button className="size-11" aria-label="Touch sized" />
      <Button>Wide label</Button>
    </div>,
  );
  const small = page.getByRole("button", { name: "Small" }).element();
  expect(small.getBoundingClientRect().height).toBe(32);
  expect(small.getBoundingClientRect().width).toBe(32);
  // 1px inside and outside a centred 44px square; Chromium rounds half-pixel points.
  expect(takesCorners(small, 42, 42)).toStrictEqual([true, true, true, true]);
  expect(takesCorners(small, 46, 46)).toStrictEqual([false, false, false, false]);
  // A side of 44px or more is its own target.
  const sized = page.getByRole("button", { name: "Touch sized" }).element();
  expect(takesCorners(sized, 42, 42)).toStrictEqual([true, true, true, true]);
  expect(takesCorners(sized, 46, 46)).toStrictEqual([false, false, false, false]);
  const wide = page.getByRole("button", { name: "Wide label" }).element();
  const { width } = wide.getBoundingClientRect();
  expect(wide.getBoundingClientRect().height).toBe(32);
  // Above and below the box, the target spans the padding box, inside the 1px border.
  expect(takesCorners(wide, width - 4, 42)).toStrictEqual([true, true, true, true]);
  expect(takesCorners(wide, width + 2, 42)).toStrictEqual([false, false, false, false]);
});
