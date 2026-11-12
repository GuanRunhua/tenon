import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { isSidebarExpanded, mountFrame, resetFrame, resizeTo } from "#test/app-frame.tsx";

afterEach(resetFrame);

const nameInput = page.getByRole("textbox", { name: /^Name/ });

function required<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${name}`);
  }
  return value;
}
function systemTrigger() {
  return required(
    document.querySelector<HTMLElement>('[data-nav-entry="section:system"]'),
    "the System trigger",
  );
}
function railTrigger(id: string | undefined) {
  return required(
    [...document.querySelectorAll<HTMLElement>(".app-navigation-rail [data-nav-entry]")].find(
      (element) => element.dataset.navEntry === id,
    ),
    "the actual panel rail trigger",
  );
}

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

it("binds desktop sidebar text inside its local appearance region", async () => {
  const fixture = await mountFrame();
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    layout: { ...getAppearanceSnapshot().preferences.layout, isDarkSidebarEnabled: true },
  });
  const sidebar = required(
    fixture.container.querySelector<HTMLElement>('[data-slot="sidebar-container"]'),
    "the desktop sidebar",
  );
  await expect.poll(() => sidebar.dataset.appearanceRegion).toBe("dark");
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  const current = required(
    sidebar.querySelector<HTMLElement>('[aria-current="page"]'),
    "the current item",
  );
  expect(current.textContent).toBe("Users");
  // Switched on while mounted, the region rebinds the text it already inherited.
  expect(lightness(getComputedStyle(document.body).color)).toBeLessThan(0.5);
  await expect.poll(() => lightness(getComputedStyle(current).color)).toBeGreaterThan(0.5);
});

it("owns floating and drawer portals, dismisses on Escape and anchor exit, and preserves saved pin", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix", subpanelWidth: 288 });
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    layout: { ...getAppearanceSnapshot().preferences.layout, isDarkSidebarEnabled: true },
  });
  const trigger = systemTrigger();
  await userEvent.click(trigger);
  const popup = page.getByRole("dialog", { name: "System" });
  await expect.element(popup).toHaveAttribute("data-pinned", "false");
  await expect.element(popup).toHaveAttribute("data-appearance-region", "dark");
  expect(popup.element().classList.contains("dark")).toBe(true);
  expect(popup.element()).toHaveStyle({ colorScheme: "dark" });
  expect(popup.element().style.getPropertyValue("--subpanel-stored-width")).toBe("288px");
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  await expect.poll(() => document.activeElement).toBe(trigger);
  await userEvent.click(trigger);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  // A short page leaves the trigger below the side menu's scrollport.
  await resizeTo(1440, 120);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  await expect.poll(() => document.activeElement).toBe(document.querySelector("[data-nav-toggle]"));
  await resizeTo(1440, 800);
  await fixture.setLayout({ isSubpanelPinned: true });
  await expect.poll(() => fixture.frame().isPanelPinned).toBe(true);
  expect(document.querySelector('[data-app-subpanel][data-pinned="true"]')).not.toBeNull();
  await resizeTo(767);
  await expect.poll(() => document.querySelector("[data-app-subpanel]")).toBeNull();
  await userEvent.click(
    required(document.querySelector<HTMLElement>("[data-nav-toggle]"), "the toggle"),
  );
  await expect.poll(() => document.querySelectorAll('[data-mobile="true"]')).toHaveLength(1);
  const drawer = required(
    document.querySelector<HTMLElement>('[data-mobile="true"]'),
    "the drawer",
  );
  expect(drawer.dataset.appearanceRegion).toBe("dark");
  expect(drawer.style.colorScheme).toBe("dark");
  expect(drawer).toMatchTextContent("Users");
  expect(fixture.frame().layout.isSubpanelPinned).toBe(true);
  await userEvent.keyboard("{Escape}");
  await resizeTo(1024);
  await expect.poll(() => fixture.frame().isPanelPinned).toBe(true);
});

it("retires floating visibility across breakpoint bands without changing saved navigation intent", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  await userEvent.click(systemTrigger());
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  await resizeTo(767);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  await resizeTo(1024);
  await expect.poll(() => fixture.frame().isMobile).toBe(false);
  expect(fixture.frame().isPanelFloating).toBe(false);
  await resizeTo(900);
  await userEvent.click(systemTrigger());
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  await resizeTo(1024);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  expect(fixture.frame().layout.navigationMode).toBe("vertical-mix");
  expect(fixture.frame().layout.isSubpanelPinned).toBe(false);
  expect(localStorage.getItem("tenon.sidebar")).toBeNull();
});

async function requestBody(
  fetch: { mock: { calls: Parameters<typeof globalThis.fetch>[] } },
  index: number,
) {
  const [request, init] = required(fetch.mock.calls[index], "the actual RPC call");
  const encoded =
    request instanceof Request
      ? request.clone()
      : new Request(new URL(String(request), window.location.href), init);
  return encoded.json();
}

it("saves pin/unpin through the actual preference mutation and keeps URL, store and width intent", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix", subpanelWidth: 288 });
  const account = required(getCachedAccount(fixture.queryClient), "the ambient account");
  const saved = {
    ...account,
    preferences: {
      ...account.preferences,
      layout: { ...account.preferences.layout, isSubpanelPinned: true },
    },
  };
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ json: saved }));
  const store = fixture.tabs();
  await userEvent.click(systemTrigger());
  await userEvent.click(page.getByRole("button", { name: "Pin submenu" }));
  // The pin shows at once; the cached account follows the acknowledged write.
  await expect
    .poll(() => getCachedAccount(fixture.queryClient)?.preferences.layout.isSubpanelPinned)
    .toBe(true);
  expect(fetch).toHaveBeenCalledOnce();
  expect(await requestBody(fetch, 0)).toStrictEqual({
    json: { layout: { isSubpanelPinned: true } },
  });
  await expect.poll(() => fixture.frame().isPanelPinned).toBe(true);
  expect(fixture.tabs()).toBe(store);
  await expect.poll(() => document.activeElement).toBe(systemTrigger());
  expect(fixture.router.state.location.href).toBe("/system/users?q=retained");
  const unpinned = {
    ...saved,
    preferences: {
      ...saved.preferences,
      layout: { ...saved.preferences.layout, isSubpanelPinned: false },
    },
  };
  fetch.mockResolvedValueOnce(Response.json({ json: unpinned }));
  await userEvent.click(page.getByRole("button", { name: "Unpin submenu" }));
  await expect
    .poll(() => getCachedAccount(fixture.queryClient)?.preferences.layout.isSubpanelPinned)
    .toBe(false);
  expect(fetch).toHaveBeenCalledTimes(2);
  await expect.poll(() => fixture.frame().isPanelPinned).toBe(false);
  expect(fixture.frame().isPanelFloating).toBe(true);
  expect(fixture.frame().layout.subpanelWidth).toBe(288);
});

it.each(["top-hybrid-header-first", "vertical-mix", "vertical-hybrid-header-first"] as const)(
  "retires %s temporary browse and floating intent through real Back",
  async (navigationMode) => {
    const fixture = await mountFrame({ navigationMode });
    await fixture.router.navigate({ href: "/" });
    // Collapse through the frame interface: Home has no side region, so no toggle is rendered.
    fixture.frame().changeOpen(false);
    await expect.poll(() => localStorage.getItem("tenon.sidebar")).toBe("collapsed");
    await userEvent.click(systemTrigger());
    if (navigationMode === "vertical-hybrid-header-first") {
      const entry = fixture.frame().projection.railEntries.find((item) => item.children.length > 0);
      await userEvent.click(railTrigger(entry?.id));
    }
    await expect.poll(() => fixture.frame().projection.selectedPrimaryId).toBe("section:system");
    await fixture.router.navigate({ href: "/system/users?review-back=true" });
    fixture.router.history.back();
    await expect.poll(() => fixture.router.state.resolvedLocation?.href).toBe("/");
    await expect
      .poll(() => fixture.frame().projection.selectedPrimaryId)
      .toBe(fixture.frame().projection.currentPrimaryId);
    expect(fixture.frame().isPanelFloating).toBe(false);
    expect(fixture.frame().projection.hasSide).toBe(navigationMode === "vertical-mix");
    expect(localStorage.getItem("tenon.sidebar")).toBe("collapsed");
    expect(fixture.frame().layout.navigationMode).toBe(navigationMode);
    expect(fixture.frame().layout.isSubpanelPinned).toBe(false);
  },
);

it("retires actual same-href navigation and mode round trips while profile edits keep mounted business state", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  const trigger = systemTrigger();
  await userEvent.click(trigger);
  const store = fixture.tabs();
  const input = nameInput.query();
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    themePreset: "enterprise-grid",
  });
  expect(fixture.frame().isPanelFloating).toBe(true);
  expect(nameInput.query()).toBe(input);
  const before = fixture.router.state.resolvedLocation?.state.__TSR_key;
  fixture.router.history.push("/system/users?q=retained");
  await expect.poll(() => fixture.router.state.resolvedLocation?.state.__TSR_key).not.toBe(before);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  expect(fixture.tabs()).toBe(store);
  await userEvent.click(trigger);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  await fixture.setLayout({ navigationMode: "top-hybrid-sidebar-first" });
  await fixture.setLayout({ navigationMode: "vertical-mix" });
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  await fixture.setLayout({ navigationMode: "top-hybrid-header-first" });
  await fixture.router.navigate({ href: "/" });
  await userEvent.click(systemTrigger());
  await expect.poll(() => fixture.frame().projection.hasSide).toBe(true);
  await fixture.setLayout({ navigationMode: "horizontal" });
  await fixture.setLayout({ navigationMode: "top-hybrid-header-first" });
  await expect.poll(() => fixture.frame().projection.hasSide).toBe(false);
});

it("gives the actual floating dialog its localized visible group name", async () => {
  await mountFrame({ navigationMode: "vertical-mix" });
  await userEvent.click(systemTrigger());
  const popup = page.getByRole("dialog", { name: "System" });
  await expect.element(popup).toBeVisible();
  expect(popup.element().hasAttribute("data-app-subpanel")).toBe(true);
  expect(popup.element()).toMatchTextContent("System");
});

it.each(["vertical-mix", "vertical-hybrid-header-first"] as const)(
  "announces actual closed/open/Escape/outside/pinned %s panel state",
  async (navigationMode) => {
    const fixture = await mountFrame({ navigationMode });
    if (navigationMode === "vertical-hybrid-header-first") {
      await fixture.router.navigate({ href: "/settings/detail" });
    }
    await expect.poll(() => fixture.frame().projection.railEntries.length).toBeGreaterThan(0);
    const entry = fixture.frame().projection.railEntries.find((item) => item.children.length > 0);
    const trigger = railTrigger(entry?.id);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(trigger);
    await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Escape}");
    await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(nameInput);
    await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
    await fixture.setLayout({ isSubpanelPinned: true });
    await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger.hasAttribute("data-browsed")).toBe(true);
  },
);

it("reports the actual Header subtree on the sidebar-first rail", async () => {
  const fixture = await mountFrame({ navigationMode: "top-hybrid-sidebar-first" });
  const system = required(
    document.querySelector<HTMLElement>('.app-navigation-rail [data-nav-entry="section:system"]'),
    "the System rail entry",
  );
  expect(system.getAttribute("aria-expanded")).toBe("true");
  await fixture.router.navigate({ href: "/" });
  await expect.element(system).toHaveAttribute("aria-expanded", "false");
  expect(fixture.frame().projection.headerEntries).toHaveLength(0);
});

it("keeps an outside input and a new route h1 focused when floating navigation closes", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  const trigger = systemTrigger();
  await userEvent.click(trigger);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  const input = required(nameInput.query(), "the actual outside input");
  await userEvent.click(input);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  expect(document.activeElement).toBe(input);
  await userEvent.click(trigger);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  await fixture.router.navigate({ href: "/system/roles?focus-owner=true" });
  await expect
    .poll(() => document.activeElement)
    .toBe(page.getByRole("heading", { level: 1 }).query());
  await userEvent.click(trigger);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => document.activeElement).toBe(trigger);
});

it("keeps later focus when pinning follows an unrelated floating close", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  const trigger = systemTrigger();
  await userEvent.click(trigger);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  await userEvent.click(trigger);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  const input = required(nameInput.query(), "the actual outside input");
  input.focus();
  await fixture.setLayout({ isSubpanelPinned: true });
  await expect.poll(() => fixture.frame().isPanelPinned).toBe(true);
  expect(document.activeElement).toBe(input);
});

function tooltipText() {
  return [...document.querySelectorAll('[data-slot="tooltip-content"]')].map(
    (tip) => tip.textContent,
  );
}

// Outside the icon rail a row names itself in a tooltip only while its label is cut off.
it("shows a sidebar row's full name in a tooltip only while its expanded label is cut off", async () => {
  const fixture = await mountFrame({}, { hasLongMenu: true });
  expect(isSidebarExpanded()).toBe(true);
  const fullName = fixture.i18n.t("navigation.notFoundDescription");
  const long = page.getByRole("link", { name: fullName });
  const label = long.getByText(fullName, { exact: true }).element();
  expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
  await userEvent.hover(long);
  await expect.poll(tooltipText).toStrictEqual([fullName]);
  const users = page.getByRole("link", { name: "Users" });
  const usersLabel = users.getByText("Users", { exact: true }).element();
  expect(usersLabel.scrollWidth).toBe(usersLabel.clientWidth);
  await userEvent.hover(users);
  await expect.poll(tooltipText).toStrictEqual([]);
  // Keyboard focus names the cut-off row too: Tab moves from Home to it, then on to Users.
  await userEvent.unhover(users);
  page.getByRole("link", { name: "Home" }).element().focus();
  await userEvent.keyboard("{Tab}");
  await expect.poll(() => document.activeElement).toBe(long.element());
  await expect.poll(tooltipText).toStrictEqual([fullName]);
  await userEvent.keyboard("{Tab}");
  await expect.poll(() => document.activeElement).toBe(users.element());
  await expect.poll(tooltipText).toStrictEqual([]);
});
