import { afterEach, beforeEach, expect, it, onTestFinished } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { centre, stopTouchEmulation, touch } from "#test/pointer.ts";
import {
  closeMenu,
  COLUMNS,
  firstRecord,
  header,
  menu,
  menuButton,
} from "#test/tenon-table-header-menu.tsx";
import { cleanupCard, mountCard, setUpCard } from "#test/tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

it("opens the menu from a touch hold on the sort area without sorting, keeping focus in the menu", async () => {
  onTestFinished(stopTouchEmulation);
  const fixture = await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  await touch(
    "touchStart",
    centre(header("Rank").querySelector("[data-header-sort]") ?? header("Rank")),
  );
  await expect.element(menu).toBeVisible();
  await touch("touchEnd");
  // A real input round trip lets the release's mouse events land before focus is checked.
  await userEvent.keyboard("{Shift}");
  expect(menu.element().contains(document.activeElement)).toBe(true);
  await closeMenu();
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("opens a touch hold at the touch point after the ⋮ button opened the menu", async () => {
  onTestFinished(stopTouchEmulation);
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  // The idle ⋮ button is only transparent, so a click reaches it without a hover first.
  await userEvent.click(menuButton("Record title"));
  await expect.element(menu).toBeVisible();
  await closeMenu();
  // The title sits at the header's start, far from the ⋮ button at its end.
  const point = centre(
    header("Record title").querySelector("[data-header-sort]") ?? header("Record title"),
  );
  await touch("touchStart", point);
  await expect.element(menu).toBeVisible();
  await touch("touchEnd");
  expect(Math.abs(menu.element().getBoundingClientRect().left - point.x)).toBeLessThan(40);
  await closeMenu();
});

it("leaves a touch hold on the filter to the filter", async () => {
  onTestFinished(stopTouchEmulation);
  await mountCard({ columns: COLUMNS });
  await expect.element(firstRecord).toBeVisible();
  const filter = header("Record title").querySelector("[data-header-filter] button");
  if (!filter) {
    throw new Error("Expected the Record title filter");
  }
  await touch("touchStart", centre(filter));
  // Longer than Base UI's 500ms hold.
  await new Promise((resolve) => setTimeout(resolve, 700));
  expect(menu.query()).toBeNull();
  await touch("touchCancel");
});
