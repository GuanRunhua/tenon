import { afterEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { TAB_REVEAL_MARGIN, TAB_WIDTH_DURATION_S } from "#/lib/constants/tabs.constants.ts";
import { mountFrame, resetFrame } from "#test/app-frame.tsx";
import { setReducedMotion } from "#test/emulated-media.ts";

afterEach(async () => {
  vi.useRealTimers();
  await resetFrame();
});

const EXTRA_PAGES = 12;
const MOTIONS = ["reduce", "no-preference"] as const;

// Whether the page's tab lies wholly inside the strip's visible width.
function isShown(path: string) {
  const scroller = document.querySelector<HTMLElement>(".page-tab-scroller");
  const tab = document.querySelector<HTMLElement>(`[data-page-tab="${path}"]`);
  if (!scroller || !tab) {
    return false;
  }
  const viewport = scroller.getBoundingClientRect();
  const bounds = tab.getBoundingClientRect();
  return bounds.left >= viewport.left - 1 && bounds.right <= viewport.right + 1;
}

// Waits for the tab's entrance, then for the strip to show it with the row's end margin.
async function expectRevealed(path: string) {
  const tab = () => document.querySelector<HTMLElement>(`[data-page-tab="${path}"]`);
  // A tab enters from zero width, where its edge lies inside the strip before any reveal.
  await expect.poll(() => getComputedStyle(tab() ?? document.body).opacity).toBe("1");
  const scroller = document.querySelector<HTMLElement>(".page-tab-scroller");
  // `isShown` accepts a tab that is 1px short of the strip's edge.
  await expect
    .poll(
      () =>
        (scroller?.getBoundingClientRect().right ?? 0) -
        (tab()?.getBoundingClientRect().right ?? 0),
    )
    .toBeGreaterThanOrEqual(TAB_REVEAL_MARGIN - 1);
}

it.each(MOTIONS)(
  "shows scroll arrows once tabs overflow and brings the active tab into view in either direction (motion %s)",
  async (motion) => {
    expect(MOTIONS).toHaveLength(2);
    const frame = await mountFrame({}, { extraMenus: EXTRA_PAGES, width: 1024 });
    await setReducedMotion(motion);
    const strip = page.getByRole("navigation", { name: "Open pages", exact: true });
    const scrollLeft = strip.getByRole("button", { name: "Scroll tabs left", exact: true });
    const scrollRight = strip.getByRole("button", { name: "Scroll tabs right", exact: true });
    expect(scrollLeft.query()).toBeNull();
    for (let index = 0; index < EXTRA_PAGES; index++) {
      await frame.router.navigate({ to: `/extra-${index}` });
    }
    const last = `/extra-${EXTRA_PAGES - 1}`;
    await expect.poll(() => frame.stripTabs()).toContain(last);
    await expect.element(scrollLeft).toBeVisible();
    await expect.poll(() => isShown(last)).toBe(true);
    await expect.element(scrollLeft).toBeEnabled();

    // The first page's tab now lies to the left of the visible strip.
    expect(isShown("/system/users")).toBe(false);
    await frame.router.navigate({ to: "/system/users", search: { q: "retained" } });
    await expect.poll(() => isShown("/system/users")).toBe(true);
    await expect.element(scrollRight).toBeEnabled();
  },
);

it("reveals a new tab with its margin when the reveal's timer fires before the tab has grown", async () => {
  const frame = await mountFrame({}, { extraMenus: EXTRA_PAGES, width: 1024 });
  await setReducedMotion("no-preference");
  for (let index = 0; index < EXTRA_PAGES - 1; index++) {
    await frame.router.navigate({ to: `/extra-${index}` });
  }
  await expectRevealed(`/extra-${EXTRA_PAGES - 2}`);

  // A slow frame leaves the tab still growing when the timer measures it; firing the timer as
  // soon as the tab exists does the same on any machine.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // The fixture's extra pages are not in the registered route tree, so the path stays a template.
  const lastIndex: number = EXTRA_PAGES - 1;
  const last = `/extra-${lastIndex}`;
  await frame.router.navigate({ to: last });
  await expect.poll(() => frame.stripTabs()).toContain(last);
  await vi.advanceTimersByTimeAsync(TAB_WIDTH_DURATION_S * 1000);
  vi.useRealTimers();
  await expectRevealed(last);
});
