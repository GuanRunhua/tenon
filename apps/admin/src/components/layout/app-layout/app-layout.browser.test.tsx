import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { mountFrame, resetLayout } from "#test/app-layout.tsx";

afterEach(resetLayout);

// Approximate lightness (0 to 1) of a computed colour, read back through a canvas so any colour
// syntax works.
function lightness(color: string) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    throw new Error("Expected a 2D canvas");
  }
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
}

it("draws desktop sidebar text in its dark region's colour while the page stays light", async () => {
  await page.viewport(1440, 900);
  await mountFrame({ isDarkSidebarEnabled: true });
  await expect.element(page.getByRole("heading", { name: "Frame page" })).toBeVisible();
  const sidebar = document.querySelector<HTMLElement>('[data-slot="sidebar-container"]');
  if (!sidebar) {
    throw new Error("Expected the desktop sidebar");
  }
  expect(sidebar.dataset.appearanceRegion).toBe("dark");
  expect(lightness(getComputedStyle(document.body).color)).toBeLessThan(0.5);
  expect(lightness(getComputedStyle(sidebar).color)).toBeGreaterThan(0.5);
});

it.each(["vertical", "vertical-mix", "top-hybrid-sidebar-first"] as const)(
  "scrolls a long collapsed %s menu to its last entry in a low viewport",
  async (navigationMode) => {
    // Below 1024px the side navigation collapses to its icon rail; 320px cannot show every entry.
    await page.viewport(900, 320);
    await mountFrame({ navigationMode }, 24);
    await expect.element(page.getByRole("heading", { name: "Frame page" })).toBeVisible();
    const sidebar = document.querySelector<HTMLElement>('[data-slot="sidebar"]');
    const last = document.querySelector<HTMLAnchorElement>('a[href="/extra-23"]');
    const menu = last?.closest<HTMLElement>('[data-slot="sidebar-content"]');
    if (!sidebar || !last || !menu) {
      throw new Error("Expected the collapsed menu and its last entry");
    }
    expect(sidebar.getAttribute("data-state")).toBe("collapsed");
    await expect.element(last).not.toBeInViewport();
    const owner = document.querySelector('[data-scroll-restoration-id="main-content"]');
    const pageOffset = owner?.scrollTop;
    expect(owner).not.toBeNull();
    expect(owner?.scrollHeight).toBeGreaterThan(owner?.clientHeight ?? 0);
    await userEvent.wheel(menu, { delta: { y: 2000 } });
    await expect.element(last).toBeInViewport({ ratio: 1 });
    expect(menu.scrollTop).toBeGreaterThan(0);
    expect(owner?.scrollTop).toBe(pageOffset);
  },
);
