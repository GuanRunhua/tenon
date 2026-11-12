import { afterEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  isSidebarExpanded,
  mountFrame,
  resetFrame,
  resizeTo,
  setReducedMotion,
} from "#test/app-frame.tsx";

afterEach(resetFrame);

// Past the sidebar's 240ms move, the table's width settling (`TABLE_WIDTH_SETTLE_MS`) and any
// commit that follows them.
function settle() {
  return new Promise((resolve) => setTimeout(resolve, 600));
}

function required<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${name}`);
  }
  return value;
}

it("re-renders no page part when the sidebar toggles, the window resizes within a band or a link preloads", async () => {
  const fixture = await mountFrame({}, { hasTable: true, preload: true });
  // The sidebar moves for real, so the content width changes on every frame of a toggle.
  await setReducedMotion("no-preference");
  await expect.poll(() => document.querySelectorAll("tbody tr").length).toBeGreaterThan(0);
  await settle();
  // The page around the table renders nothing; the table renders once, after its width settles.
  async function expectFrameOnly(change: () => Promise<void>) {
    const before = fixture.renders();
    await change();
    await settle();
    const after = fixture.renders();
    expect(after.page).toBe(before.page);
    expect(after.table - before.table).toBeLessThanOrEqual(1);
  }
  const toggle = required(document.querySelector<HTMLElement>("[data-nav-toggle]"), "toggle");
  await expectFrameOnly(async () => {
    await userEvent.click(toggle);
    await expect.poll(isSidebarExpanded).toBe(false);
  });
  await expectFrameOnly(async () => {
    await userEvent.click(toggle);
    await expect.poll(isSidebarExpanded).toBe(true);
  });
  await expectFrameOnly(() => resizeTo(1280));

  const before = fixture.renders();
  const roles = required(
    document.querySelector<HTMLElement>('[data-slot="sidebar"] a[href="/system/roles"]'),
    "Roles link",
  );
  await userEvent.hover(roles);
  await expect.poll(() => fixture.loadedRoles.mock.calls.length).toBeGreaterThan(0);
  await settle();
  expect(fixture.renders()).toStrictEqual(before);
});

it("keeps the frame value when a navigation changes only the search", async () => {
  // A table's sort, search or page is such a navigation; every frame reader would re-render.
  const fixture = await mountFrame();
  const before = fixture.frame();
  await fixture.router.navigate({ to: ".", search: { q: "frame" } });
  // The layout records the page's new address once it has rendered it, frame readers included.
  const store = fixture.tabs();
  const usersHref = () => store.getState().tabs.find((tab) => tab.path === "/system/users")?.href;
  await expect.poll(usersHref).toBe("/system/users?q=frame");
  const after = fixture.frame();
  const changed = Object.keys(after).filter(
    (key) => Reflect.get(after, key) !== Reflect.get(before, key),
  );
  expect(changed).toStrictEqual([]);
  expect(after).toBe(before);
});
