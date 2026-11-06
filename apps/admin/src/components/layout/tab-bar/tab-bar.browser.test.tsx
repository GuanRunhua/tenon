import { afterEach, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { mountFrame, resetFrame, setReducedMotion } from "#test/app-frame.tsx";

afterEach(resetFrame);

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
    expect(isShown("/users")).toBe(false);
    await frame.router.navigate({ to: "/users", search: { q: "retained" } });
    await expect.poll(() => isShown("/users")).toBe(true);
    await expect.element(scrollRight).toBeEnabled();
  },
);
