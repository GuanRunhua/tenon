import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupTools, renderTools } from "#test/table-tools.tsx";

const gear = page.getByRole("button", { name: "Table settings", exact: true });
const fullscreenButton = page.getByRole("button", { name: "Full screen", exact: true });
const exitFullscreen = page.getByRole("button", { name: "Exit full screen", exact: true });
const filters = page.getByRole("button", { name: /^Filters/ });
const editor = page.getByRole("region", { name: "Filters", exact: true });
const rowsPerPage = page.getByRole("combobox", { name: "Rows per page", exact: true });

beforeEach(async () => {
  // The old matchMedia stub matched every query, the desktop breakpoint among them.
  await page.viewport(1280, 800);
});
afterEach(() => {
  cleanupTools();
});

// The Full screen button reads Exit full screen while full screen lasts.
async function enterFullscreen() {
  await userEvent.click(fullscreenButton);
  await expect.element(exitFullscreen).toBeVisible();
}

// Fullscreen owns its own Escape and Tab handling; each key is pressed with focus on its target.
async function pressOn(target: HTMLElement | SVGElement, keys: string) {
  target.focus();
  await userEvent.keyboard(keys);
}

// After a key press, focusing a tool shows its tooltip, and the tooltip takes the first Escape.
async function escapeFrom(tool: HTMLElement | SVGElement, name: string) {
  const tooltip = page.getByText(name, { exact: true });
  tool.focus();
  await expect.element(tooltip).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => tooltip.elements()).toHaveLength(0);
  expect(exitFullscreen.query()).not.toBeNull();
  await userEvent.keyboard("{Escape}");
}

it.each([false, true])(
  "maximizes the mounted composite, isolates app siblings while keeping portals and restores focus/overflow in memory=%s",
  async (memory) => {
    const fixture = await renderTools({ memory, toolbar: { tools: { fullscreen: true } } });
    const { main, aside } = fixture;
    const heading = page.getByRole("heading", { name: "Page heading", exact: true }).element();
    main.style.overflow = "auto";
    aside.setAttribute("inert", "kept");
    // A popup portalled to the body, outside the composite, as Base UI renders one.
    const portal = document.createElement("div");
    portal.setAttribute("role", "dialog");
    const portalButton = document.createElement("button");
    portalButton.textContent = "Portal action";
    portal.append(portalButton);
    document.body.append(portal);
    const before = fixture.router.state.location.href;
    const beforeSearch = fixture.result().table.search;
    const originalCell = page.getByRole("cell", { name: "Tool record", exact: true }).element();
    await enterFullscreen();
    const toggle = exitFullscreen.element();
    expect(main.style.overflow).toBe("hidden");
    expect(heading.hasAttribute("inert")).toBe(true);
    expect(aside.getAttribute("inert")).toBe("kept");
    expect(portal.hasAttribute("inert")).toBe(false);
    const card = page.getByRole("region", { name: "Tool rows", exact: true }).element();
    const boundary = card.parentElement?.parentElement;
    await userEvent.click(filters);
    await expect.element(editor).toBeVisible();
    expect(boundary?.contains(editor.element())).toBe(true);
    expect(editor.element().closest("[inert]")).toBeNull();
    // Escape in a body portal belongs to that popup.
    await pressOn(portalButton, "{Escape}");
    expect(exitFullscreen.query()).not.toBeNull();
    // Escape that an inner handler already consumed leaves fullscreen on.
    const section = editor.element();
    section.addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    await pressOn(section, "{Escape}");
    expect(exitFullscreen.query()).not.toBeNull();
    portal.remove();
    // Escape from inside the composite exits and returns focus to the Full screen button.
    await pressOn(section, "{Escape}");
    await expect.element(exitFullscreen).not.toBeInTheDocument();
    expect(main.style.overflow).toBe("auto");
    expect(heading.hasAttribute("inert")).toBe(false);
    expect(aside.getAttribute("inert")).toBe("kept");
    expect(document.activeElement).toBe(toggle);
    expect(fixture.router.state.location.href).toBe(before);
    expect(fixture.result().table.search).toStrictEqual(beforeSearch);
    expect(page.getByRole("cell", { name: "Tool record", exact: true }).element()).toBe(
      originalCell,
    );
    expect(fixture.request).toHaveBeenCalledOnce();
    expect(localStorage.length).toBe(0);
  },
);

it("lets the real settings popover and keyword disclosure consume Escape before exiting fullscreen", async () => {
  await renderTools({ toolbar: { tools: { fullscreen: true } } });
  await enterFullscreen();
  const toggle = exitFullscreen.element();
  await userEvent.click(gear);
  const dialog = page.getByRole("dialog", { name: "Table settings", exact: true });
  await expect.element(dialog).toBeVisible();
  await expect.poll(() => dialog.element().contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => dialog.elements()).toHaveLength(0);
  expect(exitFullscreen.query()).not.toBeNull();
  // The loaded keyword keeps the field open; Escape clears it, then collapses the field.
  const input = page.getByRole("searchbox", { name: "Search", exact: true });
  await userEvent.click(input);
  await userEvent.keyboard("{Escape}");
  await expect.element(input).toHaveValue("");
  expect(exitFullscreen.query()).not.toBeNull();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("button", { name: /^Show search/ })).toHaveFocus();
  expect(exitFullscreen.query()).not.toBeNull();
  await escapeFrom(toggle, "Exit full screen");
  await expect.poll(() => exitFullscreen.query()).toBeNull();
});

it("wraps reverse Tab from the programmatically focused Advanced section inside fullscreen", async () => {
  await renderTools({ toolbar: { tools: { fullscreen: true } } });
  await enterFullscreen();
  await userEvent.click(filters);
  await expect.element(editor).toHaveAttribute("tabindex", "-1");
  await expect.poll(() => document.activeElement).toBe(editor.element());
  // The key's default is read after dispatch from a listener that runs before every other.
  const keys: KeyboardEvent[] = [];
  const record = (event: KeyboardEvent) => keys.push(event);
  window.addEventListener("keydown", record, { capture: true });
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  window.removeEventListener("keydown", record, { capture: true });
  await expect.poll(() => document.activeElement).toBe(rowsPerPage.element());
  expect(keys.find((event) => event.key === "Tab")?.defaultPrevented).toBe(true);
});

const FULLSCREEN_COMPLETIONS = ["toggle", "unmount"] as const;
it.each(FULLSCREEN_COMPLETIONS)(
  "restores existing overflow longhands and priorities after fullscreen %s",
  async (completion) => {
    expect(FULLSCREEN_COMPLETIONS).toHaveLength(2);
    const fixture = await renderTools({ toolbar: { tools: { fullscreen: true } } });
    const { main } = fixture;
    main.style.setProperty("overflow-y", "auto", "important");
    main.style.setProperty("color", "red");
    await enterFullscreen();
    // Chromium's shorthand write replaces both longhands while fullscreen holds the page.
    expect(main.style.getPropertyValue("overflow-y")).toBe("hidden");
    const complete = {
      unmount: () => fixture.screen.unmount(),
      toggle: () => userEvent.click(exitFullscreen),
    };
    await complete[completion]();
    await expect.poll(() => main.style.getPropertyValue("overflow-y")).toBe("auto");
    expect(main.style.getPropertyPriority("overflow-y")).toBe("important");
    expect(main.style.getPropertyValue("overflow-x")).toBe("");
    expect(main.style.getPropertyValue("color")).toBe("red");
  },
);

const SCROLL_COMPLETIONS = ["toggle", "hide"] as const;
it.each(SCROLL_COMPLETIONS)(
  "restores pre-toggle main scroll after fullscreen %s",
  async (completion) => {
    expect(SCROLL_COMPLETIONS).toHaveLength(2);
    const fixture = await renderTools({ toolbar: { tools: { fullscreen: true } }, scroll: "main" });
    const { main } = fixture;
    main.scrollTop = 100;
    expect(main.scrollTop).toBe(100);
    await enterFullscreen();
    // A phone browser clamps main once the fixed composite leaves normal flow.
    main.scrollTop = 0;
    const complete = {
      hide: async () => fixture.updateToolbar({ tools: { fullscreen: false } }),
      toggle: () => userEvent.click(exitFullscreen),
    };
    await complete[completion]();
    await expect.poll(() => main.scrollTop).toBe(100);
  },
);

it("captures, locks and restores the actual layout scroll owner without changing main or query", async () => {
  const fixture = await renderTools({
    toolbar: { tools: { fullscreen: true } },
    scroll: "layout",
  });
  const { main } = fixture;
  const owner = main.parentElement;
  if (!owner) {
    throw new Error("Expected retained layout owner");
  }
  owner.dataset.scrollRestorationId = "main-content";
  owner.scrollTop = 160;
  main.scrollTop = 8;
  expect([owner.scrollTop, main.scrollTop]).toStrictEqual([160, 8]);
  const before = fixture.result().table.search;
  await enterFullscreen();
  expect(owner.style.overflow).toBe("hidden");
  expect(main.style.overflow).toBe("auto");
  owner.scrollTop = 0;
  await userEvent.click(exitFullscreen);
  await expect.element(exitFullscreen).not.toBeInTheDocument();
  expect(owner.scrollTop).toBe(160);
  expect(main.scrollTop).toBe(8);
  expect(fixture.result().table.search).toStrictEqual(before);
});

it("leaves a new route's main scroll untouched when the fullscreen owner unmounts", async () => {
  const fixture = await renderTools({ toolbar: { tools: { fullscreen: true } }, scroll: "main" });
  const { main } = fixture;
  main.scrollTop = 100;
  await enterFullscreen();
  main.scrollTop = 0;
  // The new route scrolls main before the old page unmounts.
  const navigation = fixture.router.navigate({ to: "/system/users" });
  main.scrollTop = 240;
  await navigation;
  await expect.element(page.getByText("Other page", { exact: true })).toBeVisible();
  expect(document.getElementById("main-content")).toBe(main);
  expect(main.scrollTop).toBe(240);
  expect(main.style.getPropertyValue("overflow")).toBe("auto");
});

it("ends full screen when the viewport narrows below 768px, where the toolbar offers none", async () => {
  const fixture = await renderTools({ toolbar: { tools: { fullscreen: true } } });
  const { main, aside } = fixture;
  await enterFullscreen();
  expect(aside.hasAttribute("inert")).toBe(true);
  await page.viewport(390, 640);
  await expect.element(exitFullscreen).not.toBeInTheDocument();
  expect(gear.query()).toBeNull();
  await expect.poll(() => main.style.overflow).toBe("");
  expect(aside.hasAttribute("inert")).toBe(false);
  await page.viewport(1280, 800);
  await expect.element(gear).toBeVisible();
  expect(exitFullscreen.query()).toBeNull();
});

it("cycles keyboard focus in fullscreen and cleans up on unmount", async () => {
  const fixture = await renderTools({ toolbar: { tools: { fullscreen: true } } });
  const { main, aside } = fixture;
  await enterFullscreen();
  const card = page.getByRole("region", { name: "Tool rows", exact: true });
  expect(card.element().getAttribute("style")).toBeNull();
  const last = rowsPerPage.element();
  // The loaded keyword keeps the search field open, so its input leads the card.
  const first = page.getByRole("searchbox", { name: "Search", exact: true }).element();
  await pressOn(last, "{Tab}");
  await expect.poll(() => document.activeElement).toBe(first);
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.poll(() => document.activeElement).toBe(last);
  expect(exitFullscreen.query()).not.toBeNull();
  await fixture.screen.unmount();
  expect(main.style.overflow).toBe("");
  expect(aside.hasAttribute("inert")).toBe(false);
});

it("keeps focus on the Full screen button, before the gear, as full screen starts and ends from it", async () => {
  await renderTools({ toolbar: { tools: { fullscreen: true } } });
  const toggle = fullscreenButton.element();
  await enterFullscreen();
  expect(exitFullscreen.element()).toBe(toggle);
  await expect.poll(() => document.activeElement).toBe(toggle);
  expect(
    page
      .getByRole("group", { name: "Table view tools", exact: true })
      .getByRole("button")
      .elements()
      .map((node) => node.getAttribute("aria-label")),
  ).toStrictEqual(["Refresh", "Exit full screen", "Table settings"]);
  await userEvent.click(exitFullscreen);
  await expect.element(exitFullscreen).not.toBeInTheDocument();
  expect(fullscreenButton.element()).toBe(toggle);
  await expect.poll(() => document.activeElement).toBe(toggle);
});

it("returns focus to the Full screen button when Escape ends full screen", async () => {
  await renderTools({ toolbar: { tools: { fullscreen: true } } });
  const toggle = fullscreenButton.element();
  await enterFullscreen();
  await pressOn(rowsPerPage.element(), "{Escape}");
  await expect.element(exitFullscreen).not.toBeInTheDocument();
  await expect.poll(() => document.activeElement).toBe(toggle);
});

it("lets Escape close the open settings popover before it ends full screen", async () => {
  await renderTools({ toolbar: { tools: { fullscreen: true } } });
  const toggle = fullscreenButton.element();
  await enterFullscreen();
  await userEvent.click(gear);
  const popover = page.getByRole("dialog", { name: "Table settings", exact: true });
  await expect.element(popover).toBeVisible();
  // The popover moves focus inside after it opens; an earlier Escape never leaves the gear.
  await expect.poll(() => popover.element().contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => popover.elements()).toHaveLength(0);
  expect(exitFullscreen.query()).not.toBeNull();
  await expect.poll(() => document.activeElement).toBe(gear.element());
  // Keyboard focus returning to the gear reopens its tooltip, which takes the next Escape.
  await escapeFrom(gear.element(), "Table settings");
  await expect.element(exitFullscreen).not.toBeInTheDocument();
  await expect.poll(() => document.activeElement).toBe(toggle);
});
