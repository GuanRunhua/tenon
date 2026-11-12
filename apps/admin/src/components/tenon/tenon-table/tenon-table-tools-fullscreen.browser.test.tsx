import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupTools, renderTools } from "#test/table-tools.tsx";

const fullscreen = page.getByRole("button", { name: /^(Full screen|Exit full screen)$/ });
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

// Fullscreen owns its own Escape and Tab handling; each key is pressed with focus on its target.
async function pressOn(target: HTMLElement | SVGElement, keys: string) {
  target.focus();
  await userEvent.keyboard(keys);
}

// After a key press, focusing the toggle shows its tooltip, and the tooltip takes the first Escape.
async function escapeFromToggle(toggle: HTMLElement | SVGElement) {
  const tooltip = page.getByText("Exit full screen", { exact: true });
  toggle.focus();
  await expect.element(tooltip).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => tooltip.elements()).toHaveLength(0);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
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
    await userEvent.click(fullscreen);
    const toggle = fullscreen.element();
    await expect.element(fullscreen).toHaveAttribute("aria-pressed", "true");
    await expect.element(fullscreen).toHaveAccessibleName("Exit full screen");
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
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    // Escape that an inner handler already consumed leaves fullscreen on.
    const section = editor.element();
    section.addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    await pressOn(section, "{Escape}");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    portal.remove();
    // Escape from inside the composite exits and returns focus to the toggle.
    await pressOn(section, "{Escape}");
    await expect.element(fullscreen).toHaveAttribute("aria-pressed", "false");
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

it("lets real settings dialog and keyword disclosure consume Escape before exiting fullscreen", async () => {
  await renderTools({ toolbar: { tools: { fullscreen: true } } });
  await userEvent.click(fullscreen);
  const toggle = fullscreen.element();
  await userEvent.click(page.getByRole("button", { name: "Settings", exact: true }));
  const dialog = page.getByRole("dialog");
  await expect.element(dialog).toBeVisible();
  await expect.poll(() => dialog.element().contains(document.activeElement)).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => dialog.elements()).toHaveLength(0);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  const search = page.getByRole("button", { name: /^Show search/ });
  await userEvent.click(search);
  const disclosure = page.getByRole("button", { name: /^Hide search/ }).element();
  const input = page.getByRole("searchbox", { name: "Search", exact: true });
  // Expanding the keyword search focuses its input.
  await expect.element(input).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => disclosure.getAttribute("aria-expanded")).toBe("false");
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  await escapeFromToggle(toggle);
  await expect.poll(() => toggle.getAttribute("aria-pressed")).toBe("false");
});

it("wraps reverse Tab from the programmatically focused Advanced section inside fullscreen", async () => {
  await renderTools({ toolbar: { tools: { fullscreen: true } } });
  await userEvent.click(fullscreen);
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
    await userEvent.click(fullscreen);
    // Chromium's shorthand write replaces both longhands while fullscreen holds the page.
    expect(main.style.getPropertyValue("overflow-y")).toBe("hidden");
    const complete = {
      unmount: () => fixture.screen.unmount(),
      toggle: () => userEvent.click(fullscreen),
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
    await userEvent.click(fullscreen);
    await expect.element(fullscreen).toHaveAttribute("aria-pressed", "true");
    // A phone browser clamps main once the fixed composite leaves normal flow.
    main.scrollTop = 0;
    const complete = {
      hide: async () => fixture.updateToolbar({ tools: { fullscreen: false } }),
      toggle: () => userEvent.click(fullscreen),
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
  await userEvent.click(fullscreen);
  await expect.element(fullscreen).toHaveAttribute("aria-pressed", "true");
  expect(owner.style.overflow).toBe("hidden");
  expect(main.style.overflow).toBe("auto");
  owner.scrollTop = 0;
  await userEvent.click(fullscreen);
  await expect.element(fullscreen).toHaveAttribute("aria-pressed", "false");
  expect(owner.scrollTop).toBe(160);
  expect(main.scrollTop).toBe(8);
  expect(fixture.result().table.search).toStrictEqual(before);
});

it("leaves a new route's main scroll untouched when the fullscreen owner unmounts", async () => {
  const fixture = await renderTools({ toolbar: { tools: { fullscreen: true } }, scroll: "main" });
  const { main } = fixture;
  main.scrollTop = 100;
  await userEvent.click(fullscreen);
  await expect.element(fullscreen).toHaveAttribute("aria-pressed", "true");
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

it("cycles keyboard focus in phone fullscreen and cleans up on unmount", async () => {
  // The old matchMedia stub matched nothing: a phone below the 768px breakpoint.
  await page.viewport(390, 640);
  const fixture = await renderTools({ toolbar: { tools: { fullscreen: true } } });
  const { main, aside } = fixture;
  await userEvent.click(fullscreen);
  await expect.element(fullscreen).toHaveAttribute("aria-pressed", "true");
  const card = page.getByRole("region", { name: "Tool rows", exact: true });
  expect(card.element().getAttribute("style")).toBeNull();
  const last = rowsPerPage.element();
  const first = page.getByRole("button", { name: /^Show search/ }).element();
  await pressOn(last, "{Tab}");
  await expect.poll(() => document.activeElement).toBe(first);
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.poll(() => document.activeElement).toBe(last);
  await expect.element(fullscreen).toHaveAttribute("aria-pressed", "true");
  await fixture.screen.unmount();
  expect(main.style.overflow).toBe("");
  expect(aside.hasAttribute("inert")).toBe(false);
});
