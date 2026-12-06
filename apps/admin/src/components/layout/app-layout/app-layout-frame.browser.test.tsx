import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { isSidebarExpanded, mountFrame, resetFrame, resizeTo } from "#test/app-frame.tsx";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

import { getPageScrollElement } from "./hooks/use-app-frame.ts";

afterEach(resetFrame);

const nameInput = page.getByRole("textbox", { name: /^Name/ });

function required<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${name}`);
  }
  return value;
}

// Router records an owner's offset from its scroll event, which the browser sends next frame.
async function scrollOwner(owner: Element, top: number) {
  const scrolled = new Promise((resolve) =>
    owner.addEventListener("scroll", resolve, { once: true }),
  );
  owner.scrollTop = top;
  await scrolled;
}

it("keeps a dirty validated form, focus, real tabs and full URL through every mode and profile", async () => {
  const fixture = await mountFrame();
  const input = required(nameInput.query(), "the real form input");
  const form = required(input.closest("form"), "the real form");
  await userEvent.fill(nameInput, "x");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText(/Too short/)).toBeVisible();
  expect(document.activeElement).toBe(input);
  const tabs = fixture.stripTabs();
  expect(tabs).toStrictEqual(["/", "/system/users"]);
  const modes: LayoutPreferences["navigationMode"][] = [
    "horizontal",
    "top-hybrid-header-first",
    "top-hybrid-sidebar-first",
    "vertical-mix",
    "vertical-hybrid-header-first",
    "vertical",
  ];
  expect(modes).toHaveLength(6);
  for (const navigationMode of modes) {
    await fixture.setLayout({ navigationMode });
    await expect.poll(() => fixture.frame().layout.navigationMode).toBe(navigationMode);
    expect(nameInput.query()).toBe(input);
    expect(input).toHaveValue("x");
    expect(document.activeElement).toBe(input);
    expect(form).toMatchTextContent("Too short");
    expect(fixture.stripTabs()).toStrictEqual(tabs);
    expect(fixture.router.state.location.href).toBe("/system/users?q=retained");
    expect(fixture.mounted).toHaveBeenCalledOnce();
  }
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    themeMode: "light",
    themePreset: "enterprise-grid",
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 20 },
    },
  });
  await expect.poll(() => getComputedStyle(document.documentElement).fontSize).toBe("20px");
  expect(nameInput.query()).toBe(input);
  expect(input).toHaveValue("x");
  expect(document.activeElement).toBe(input);
  expect(form).toMatchTextContent("Too short");
  await userEvent.fill(nameInput, "Complete");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => fixture.submitted.mock.calls).toStrictEqual([[{ name: "Complete" }]]);
});

it("shares wide collapse while compact/mobile transitions never write browser or account intent", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix", isSubpanelPinned: true });
  const write = vi.spyOn(Storage.prototype, "setItem");
  const toggle = () => required(document.querySelector<HTMLElement>("[data-nav-toggle]"), "toggle");
  await userEvent.click(toggle());
  await expect.poll(() => localStorage.getItem("tenon.sidebar")).toBe("collapsed");
  const initialWrites = write.mock.calls.filter(([key]) => key === "tenon.sidebar").length;
  await resizeTo(1023);
  // The wide collapse already reads closed; the compact band arrives with the media query.
  await expect.poll(() => fixture.frame().isPanelPinned).toBe(false);
  expect(isSidebarExpanded()).toBe(false);
  await userEvent.click(toggle());
  await expect.poll(isSidebarExpanded).toBe(true);
  await resizeTo(767);
  await expect.poll(() => fixture.frame().isMobile).toBe(true);
  expect(fixture.container.querySelectorAll('[data-slot="sidebar-gap"]')).toHaveLength(0);
  await resizeTo(768);
  await expect.poll(() => fixture.frame().isMobile).toBe(false);
  expect(isSidebarExpanded()).toBe(false);
  await resizeTo(1024);
  await expect.poll(() => fixture.frame().isPanelPinned).toBe(true);
  expect(isSidebarExpanded()).toBe(false);
  expect(write.mock.calls.filter(([key]) => key === "tenon.sidebar")).toHaveLength(initialWrites);
  await fixture.setLayout({ navigationMode: "horizontal" });
  await expect.poll(() => document.querySelector("[data-nav-toggle]")).toBeNull();
  // Recorded after the frame's own window listener, so it sees whether that listener took the key.
  const prevented: boolean[] = [];
  const record = (event: KeyboardEvent) => prevented.push(event.defaultPrevented);
  window.addEventListener("keydown", record);
  // The shortcut skips text inputs, so press it from the page heading.
  page.getByRole("heading", { level: 1 }).element().focus();
  await userEvent.keyboard("{Control>}b{/Control}");
  window.removeEventListener("keydown", record);
  expect(prevented).toStrictEqual([false, false]);
  expect(localStorage.getItem("tenon.sidebar")).toBe("collapsed");
  fixture.frame().resetWideCollapse();
  await expect.poll(() => localStorage.getItem("tenon.sidebar")).toBe("expanded");
});

it("publishes measured geometry, bridges current offset and keeps a single restoration identity", async () => {
  const fixture = await mountFrame({ isFooterVisible: true, isFooterFixed: true });
  const main = required(page.getByRole("main").element(), "main");
  const frame = required(
    fixture.container.querySelector<HTMLElement>("[data-app-frame]"),
    "the frame",
  );
  const header = required(frame.querySelector<HTMLElement>("[data-app-header]"), "the Header");
  const footer = required(frame.querySelector<HTMLElement>("[data-app-footer]"), "the Footer");
  await expect
    .poll(() => fixture.frame().geometryStore.getState().headerHeight)
    .toBe(header.getBoundingClientRect().height);
  expect(fixture.frame().geometryStore.getState().footerHeight).toBe(
    footer.getBoundingClientRect().height,
  );
  // The fixed Footer reserves its actual height plus the gap below it.
  expect(frame.style.getPropertyValue("--app-footer-reserve")).toBe(
    `${footer.getBoundingClientRect().height + fixture.frame().geometryStore.getState().floatGap}px`,
  );
  await scrollOwner(main, 180);
  const row = required(fixture.container.querySelector<HTMLElement>("#row"), "the page heading");
  const rowTop = row.getBoundingClientRect().top;
  await fixture.setLayout({ scrollMode: "layout", isHeaderAndTabsFixed: false });
  await expect.poll(() => getPageScrollElement()).toBe(frame);
  await expect.poll(() => frame.scrollTop).toBe(180);
  expect(main.scrollTop).toBe(0);
  expect(row.getBoundingClientRect().top).toBeCloseTo(rowTop, 3);
  expect(
    fixture.container.querySelectorAll('[data-scroll-restoration-id="main-content"]'),
  ).toHaveLength(1);
  await fixture.setLayout({ scrollMode: "content" });
  await expect.poll(() => getPageScrollElement()).toBe(main);
  await expect.poll(() => main.scrollTop).toBe(180);
  expect(frame.scrollTop).toBe(0);
  await fixture.setLayout({ headerHeight: 80, footerMinHeight: 96 });
  await expect.poll(() => fixture.frame().geometryStore.getState().headerHeight).toBe(80);
  expect(header.getBoundingClientRect().height).toBe(80);
  await expect
    .poll(() => frame.style.getPropertyValue("--app-footer-reserve"))
    .toBe(
      `${footer.getBoundingClientRect().height + fixture.frame().geometryStore.getState().floatGap}px`,
    );
  expect(footer.getBoundingClientRect().height).toBeGreaterThanOrEqual(96);
  expect(footer.textContent).toBe("Tenon Built with love");
});

it("moves breadcrumbs once and preserves the actual current cue while browsing another branch", async () => {
  const fixture = await mountFrame(
    { navigationMode: "top-hybrid-header-first", hasBreadcrumbIcons: true },
    { page: { fill: false } },
  );
  expect(fixture.container.querySelector("header [data-slot=breadcrumb]")).toBeNull();
  const crumbs = fixture.container.querySelectorAll("main [data-slot=breadcrumb]");
  expect(crumbs).toHaveLength(1);
  // The page header places it above the title, outside the outlet's own markup.
  const heading = required(fixture.container.querySelector("main h1"), "the page heading");
  expect(crumbs[0]?.compareDocumentPosition(heading)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(crumbs[0]?.closest("[data-page-transition] > div")?.contains(heading)).toBe(true);
  expect(heading.getBoundingClientRect().top).toBeGreaterThan(
    crumbs[0]?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
  );
  const home = required(
    fixture.frame().projection.primaryEntries.find((entry) => entry.to === "/"),
    "the Home entry",
  );
  const trigger = required(
    fixture.container.querySelector<HTMLElement>('[data-nav-entry="section:system"]'),
    "the System entry",
  );
  // Browsing a direct page only through the frame interface: pressing its link would navigate.
  fixture.frame().browseEntry(home, trigger);
  await expect.poll(() => fixture.frame().projection.hasSide).toBe(false);
  expect(fixture.frame().projection.currentPrimaryId).toBe("section:system");
  expect(fixture.router.state.location.href).toBe("/system/users?q=retained");
  await fixture.setLayout({ navigationMode: "vertical" });
  await expect
    .poll(() => fixture.container.querySelector("header [data-slot=breadcrumb]"))
    .not.toBeNull();
  expect(fixture.container.querySelector("main [data-slot=breadcrumb]")).toBeNull();
  await resizeTo(767);
  await expect.poll(() => fixture.container.querySelector("[data-slot=breadcrumb]")).toBeNull();
  // The page header keeps the content breadcrumb off phones and out when it is turned off.
  await fixture.setLayout({ navigationMode: "top-hybrid-header-first" });
  expect(fixture.container.querySelector("[data-slot=breadcrumb]")).toBeNull();
  await resizeTo(1440);
  await expect
    .poll(() => fixture.container.querySelectorAll("main [data-slot=breadcrumb]"))
    .toHaveLength(1);
  await fixture.setLayout({ isBreadcrumbVisible: false });
  await expect.poll(() => fixture.container.querySelector("[data-slot=breadcrumb]")).toBeNull();
});

function headerMore() {
  return page.getByRole("button", { name: "More", exact: true }).query() ?? undefined;
}
function headerEntries() {
  return [...document.querySelectorAll("[data-header-menu] [data-nav-entry]")].map((entry) =>
    entry.getAttribute("data-nav-entry"),
  );
}

it("keeps original-prefix More and moves keyboard focus with responsive repartitioning", async () => {
  // Eight more Home pages fill the Header, so narrowing it moves System into More.
  await mountFrame({ navigationMode: "horizontal" }, { extraMenus: 8 });
  const order = headerEntries();
  expect(order).toHaveLength(10);
  expect(order.at(-1)).toBe("section:system");
  const system = required(
    document.querySelector<HTMLElement>('[data-header-menu] [data-nav-entry="section:system"]'),
    "the System trigger",
  );
  system.focus();
  await resizeTo(900);
  await expect.poll(() => headerMore()).toBeDefined();
  const visible = headerEntries();
  expect(visible.length).toBeGreaterThan(0);
  expect(visible).toStrictEqual(order.slice(0, visible.length));
  expect(visible).not.toContain("section:system");
  expect(headerMore()?.hasAttribute("data-current-trail")).toBe(true);
  await expect.poll(() => document.activeElement).toBe(headerMore());
});

it("anchors a floating subtree to the retained More trigger after its browse item closes", async () => {
  const fixture = await mountFrame(
    { navigationMode: "vertical-hybrid-header-first" },
    { extraMenus: 8 },
  );
  await fixture.router.navigate({ href: "/settings/detail" });
  await resizeTo(900);
  await expect.poll(() => headerMore()).toBeDefined();
  const more = required(headerMore(), "the actual More trigger");
  await userEvent.click(more);
  const group = page.getByRole("menu").getByRole("menuitem", { name: "System" });
  await userEvent.click(group);
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(true);
  expect(fixture.frame().panelAnchor).toBe(more);
  expect(more.isConnected).toBe(true);
  expect(document.querySelector('[data-app-subpanel][data-pinned="false"]')).not.toBeNull();
  expect(fixture.router.state.location.href).toBe("/settings/detail");
});

it.each(["content", "layout"] as const)(
  "restores the same full href through real Router history in %s scrolling",
  async (scrollMode) => {
    const fixture = await mountFrame({ scrollMode });
    const otherHref = `/system/roles?other=${scrollMode}`;
    const owner = required(getPageScrollElement(), "the actual page scroll owner");
    await scrollOwner(owner, 200);
    await fixture.router.navigate({ href: otherHref });
    expect(getPageScrollElement()).toBe(owner);
    await expect.poll(() => owner.scrollTop).toBe(0);
    await scrollOwner(owner, 48);
    fixture.router.history.back();
    await expect
      .poll(() => fixture.router.state.resolvedLocation?.href)
      .toBe("/system/users?q=retained");
    await expect.poll(() => owner.scrollTop).toBe(200);
    fixture.router.history.forward();
    await expect.poll(() => fixture.router.state.resolvedLocation?.href).toBe(otherHref);
    await expect.poll(() => owner.scrollTop).toBe(48);
  },
);

it("keeps the existing full-href cache valid after both owners have been tracked across modes", async () => {
  const fixture = await mountFrame();
  const main = required(getPageScrollElement(), "the main scroll owner");
  const otherHref = "/system/roles?cross-mode-cache=true";
  await scrollOwner(main, 200);
  await fixture.router.navigate({ href: otherHref });
  await expect.poll(() => main.scrollTop).toBe(0);
  await scrollOwner(main, 48);
  await fixture.setLayout({ scrollMode: "layout" });
  await expect.poll(() => getPageScrollElement()).not.toBe(main);
  const frame = required(getPageScrollElement(), "the frame scroll owner");
  // The frame transfers the offset its owner's last scroll event reported. Router's restore sends
  // that event a frame later, so a user's mode switch always follows it.
  let frameReported: number | undefined;
  frame.addEventListener("scroll", () => {
    frameReported = frame.scrollTop;
  });
  fixture.router.history.back();
  await expect
    .poll(() => fixture.router.state.resolvedLocation?.href)
    .toBe("/system/users?q=retained");
  expect(getPageScrollElement()).toBe(frame);
  expect(frame).not.toBe(main);
  await expect.poll(() => frame.scrollTop).toBe(200);
  await expect.poll(() => frameReported).toBe(200);
  await fixture.setLayout({ scrollMode: "content" });
  await expect.poll(() => getPageScrollElement()).toBe(main);
  // The frame remembers an owner's offset from its scroll event, which follows Router's restore.
  const restored = new Promise((resolve) =>
    main.addEventListener("scroll", resolve, { once: true }),
  );
  await fixture.router.navigate({ href: otherHref });
  await restored;
  expect(main.scrollTop).toBe(48);
  await fixture.setLayout({ scrollMode: "layout" });
  await expect.poll(() => getPageScrollElement()).toBe(frame);
  fixture.router.history.back();
  await expect
    .poll(() => fixture.router.state.resolvedLocation?.href)
    .toBe("/system/users?q=retained");
  expect(getPageScrollElement()).toBe(frame);
  await expect.poll(() => frame.scrollTop).toBe(200);
  fixture.router.history.forward();
  await expect.poll(() => fixture.router.state.resolvedLocation?.href).toBe(otherHref);
  await expect.poll(() => frame.scrollTop).toBe(48);
});

it("gates the existing auxiliary close while retaining Home and the mounted session", async () => {
  const fixture = await mountFrame({ isMiddleClickCloseEnabled: false });
  const store = fixture.tabs();
  const tab = (path: string) =>
    required(
      fixture.container.querySelector<HTMLElement>(`[data-page-tab="${path}"]`),
      `the ${path} page tab`,
    );
  await userEvent.click(tab("/system/users"), { button: "middle" });
  expect(fixture.stripTabs()).toStrictEqual(["/", "/system/users"]);
  await fixture.setLayout({ isMiddleClickCloseEnabled: true });
  store.getState().openTab({ path: "/system/roles", href: "/system/roles?q=last" });
  await expect
    .poll(() => fixture.stripTabs())
    .toStrictEqual(["/", "/system/users", "/system/roles"]);
  await userEvent.click(tab("/"), { button: "middle" });
  await userEvent.click(tab("/system/roles"), { button: "middle" });
  await expect.poll(() => fixture.stripTabs()).toStrictEqual(["/", "/system/users"]);
  expect(fixture.router.state.location.href).toBe("/system/users?q=retained");
  // The session and its page stay mounted.
  expect(fixture.mounted).toHaveBeenCalledOnce();
});

it("publishes actual tab body separately from strip controls while retaining saved size and nodes", async () => {
  const fixture = await mountFrame({ tabHeight: 28 });
  const body = required(fixture.container.querySelector(".page-tab-body"), "a tab body");
  const strip = required(
    fixture.container.querySelector<HTMLElement>("[data-app-tabs]"),
    "the tab strip",
  );
  const styles = ["browser", "solid", "underline"] as const;
  expect(styles).toHaveLength(3);
  for (const tabStyle of styles) {
    await fixture.setLayout({ tabStyle });
    expect(fixture.container.querySelector(".page-tab-body")).toBe(body);
    expect(fixture.frame().layout.tabHeight).toBe(28);
  }
  // A larger root font needs a taller body than the saved 28px, without changing the saved size.
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 20 },
    },
  });
  await expect.poll(() => body.getBoundingClientRect().height).toBeGreaterThan(28);
  await expect
    .poll(() => fixture.frame().geometryStore.getState().tabHeight)
    .toBe(body.getBoundingClientRect().height);
  expect(fixture.frame().geometryStore.getState().tabsHeight).toBe(
    strip.getBoundingClientRect().height +
      (Number.parseFloat(getComputedStyle(strip).marginBottom) || 0),
  );
  expect(fixture.frame().geometryStore.getState().tabsHeight).toBeGreaterThan(
    fixture.frame().geometryStore.getState().tabHeight,
  );
  expect(fixture.frame().layout.tabHeight).toBe(28);
  await fixture.setLayout({ isTabBarVisible: false });
  await expect.poll(() => fixture.frame().geometryStore.getState().tabHeight).toBe(0);
  expect(fixture.frame().layout.tabHeight).toBe(28);
  await fixture.setLayout({ isTabBarVisible: true, tabHeight: null });
  expect(fixture.frame().layout.tabHeight).toBeNull();
  await expect.poll(() => fixture.stripTabs()).toStrictEqual(["/", "/system/users"]);
});

it("stretches the outlet for a filling page and publishes the chrome its height excludes", async () => {
  const fixture = await mountFrame(
    { scrollMode: "layout", isFooterVisible: true, isFooterFixed: true },
    { page: { fill: true } },
  );
  const frame = required(
    fixture.container.querySelector<HTMLElement>("[data-app-frame]"),
    "the frame",
  );
  const outlet = required(
    fixture.container.querySelector<HTMLElement>("main > .app-page-outlet"),
    "the outlet",
  );
  const container = required(outlet.firstElementChild, "the filling page inside the outlet");
  const card = page.getByRole("region", { name: "Filled card" });
  const footer = required(frame.querySelector<HTMLElement>("[data-app-footer]"), "the Footer");
  // The filling card reaches down to the fixed Footer's reserve, leaving only the bottom gap.
  await expect.poll(() => card.element().getBoundingClientRect().height).toBeGreaterThan(200);
  const gap = footer.getBoundingClientRect().top - card.element().getBoundingClientRect().bottom;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(48);
  // Layout scrolling fills the viewport below these, read by the stylesheet rather than measured.
  const geometry = fixture.frame().geometryStore.getState();
  expect(frame.style.getPropertyValue("--app-header-height")).toBe(`${geometry.headerHeight}px`);
  expect(frame.style.getPropertyValue("--app-tabs-height")).toBe(`${geometry.tabsHeight}px`);
  expect(frame.style.getPropertyValue("--app-footer-reserve")).toBe(
    `${geometry.footerHeight + geometry.floatGap}px`,
  );
  await fixture.setLayout({ headerHeight: 80, footerMinHeight: 96 });
  await expect.poll(() => frame.style.getPropertyValue("--app-header-height")).toBe("80px");
  await expect
    .poll(() => frame.style.getPropertyValue("--app-footer-reserve"))
    .toBe(`${footer.getBoundingClientRect().height + geometry.floatGap}px`);
  await fixture.setLayout({ scrollMode: "content" });
  expect(outlet.firstElementChild).toBe(container);
});

it("lines phone page content up with the floating Header on the canvas, and pads it inside the panel", async () => {
  const fixture = await mountFrame(
    { contentSurface: "canvas" },
    { page: { fill: false }, width: 390 },
  );
  const edges = (element: Element) => {
    const box = element.getBoundingClientRect();
    return { left: box.left, right: box.right };
  };
  const header = () => edges(required(fixture.container.querySelector("header"), "the Header"));
  const content = () => {
    const container = required(
      fixture.container.querySelector("main > .app-page-outlet > *"),
      "the page inside the outlet",
    );
    const style = getComputedStyle(container);
    const { left, right } = edges(container);
    return {
      left: left + Number.parseFloat(style.paddingLeft),
      right: right - Number.parseFloat(style.paddingRight),
    };
  };
  await expect.poll(content).toStrictEqual(header());
  // The panel draws its own edge level with the Header, so content keeps the 16px gutter inside it.
  await fixture.setLayout({ contentSurface: "panel" });
  await expect
    .poll(content)
    .toStrictEqual({ left: header().left + 16, right: header().right - 16 });
  // A Header without a float gap spans the screen, so the canvas keeps the gutter too.
  await fixture.setLayout({ contentSurface: "canvas" });
  await fixture.setAppearance({
    themeMode: "light",
    themePreset: "baseline",
    layout: { contentSurface: "canvas" },
  });
  await expect.poll(() => header().left).toBe(0);
  await expect.poll(content).toStrictEqual({ left: 16, right: header().right - 16 });
  // From 768px the canvas keeps its 24px gutter.
  await resizeTo(1024);
  const container = required(
    fixture.container.querySelector("main > .app-page-outlet > *"),
    "the page",
  );
  await expect.poll(() => getComputedStyle(container).paddingLeft).toBe("24px");
});

it("hands the same actual fullscreen composite between both page owners and restores captured offset", async () => {
  const fixture = await mountFrame({}, { hasTable: true });
  const main = required(page.getByRole("main").element(), "main");
  const frame = required(
    fixture.container.querySelector<HTMLElement>("[data-app-frame]"),
    "the frame",
  );
  const toggle = required(
    page.getByRole("button", { name: "Full screen", exact: true }).query(),
    "the Table's Full screen button",
  );
  // The same button reads Exit full screen while full screen lasts.
  const exit = page.getByRole("button", { name: "Exit full screen" });
  async function enterFullscreen() {
    await userEvent.click(toggle);
  }
  const cell = page.getByRole("cell", { name: "Frame row", exact: true }).query();
  const store = fixture.tabs();
  await scrollOwner(main, 60);
  // The press must not scroll the page first: the tool stays fully visible at this offset.
  await expect.element(toggle).toBeInViewport({ ratio: 1 });
  await enterFullscreen();
  await expect.poll(() => main.style.overflow).toBe("hidden");
  main.scrollTop = 0;
  await fixture.setLayout({ scrollMode: "layout" });
  await expect.poll(() => frame.style.overflow).toBe("hidden");
  expect(main.style.overflow).toBe("");
  await expect.element(exit).toBeVisible();
  frame.scrollTop = 0;
  await userEvent.click(exit);
  await expect.poll(() => frame.style.overflow).toBe("");
  await expect.poll(() => frame.scrollTop).toBe(60);
  expect(page.getByRole("cell", { name: "Frame row", exact: true }).query()).toBe(cell);
  expect(fixture.tabs()).toBe(store);
  expect(fixture.router.state.location.href).toBe("/system/users?q=retained");
  await scrollOwner(frame, 90);
  await expect.element(toggle).toBeInViewport({ ratio: 1 });
  await enterFullscreen();
  await expect.poll(() => frame.style.overflow).toBe("hidden");
  frame.scrollTop = 0;
  await fixture.setLayout({ scrollMode: "content" });
  await expect.poll(() => main.style.overflow).toBe("hidden");
  expect(frame.style.overflow).toBe("");
  await userEvent.click(exit);
  await expect.poll(() => main.style.overflow).toBe("");
  await expect.poll(() => main.scrollTop).toBe(90);
});
