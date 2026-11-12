import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { mountFrame, resetFrame } from "#test/app-frame.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

afterEach(resetFrame);

const nameInput = page.getByRole("textbox", { name: /^Name/ });
const search = page.getByRole("combobox", { name: "Search pages" });

function required<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${name}`);
  }
  return value;
}
function options() {
  return page.getByRole("option").elements();
}
function searchIsOpen() {
  return page.getByRole("combobox", { name: "Search pages", includeHidden: true }).query() !== null;
}

it("keeps hidden search available with Meta/Ctrl K, includes actual overview and deep pages, and handles primitive keyboard navigation", async () => {
  const fixture = await mountFrame({ navigationMode: "horizontal" });
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    layout: {
      ...getAppearanceSnapshot().preferences.layout,
      isNavigationSearchVisible: false,
      isThemeSwitchVisible: false,
      isLanguageSwitchVisible: false,
    },
  });
  const header = page.getByRole("banner");
  await expect
    .element(header.getByRole("button", { name: "Search pages", includeHidden: true }))
    .not.toBeInTheDocument();
  await expect
    .element(
      header.getByRole("switch", {
        name: fixture.i18n.t("appearance.darkMode"),
        includeHidden: true,
      }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(header.getByRole("button", { name: /^Language/, includeHidden: true }))
    .not.toBeInTheDocument();
  page.getByRole("heading", { level: 1 }).element().focus();
  await userEvent.keyboard("{Control>}k{/Control}");
  await expect.element(search).toBeVisible();
  await expect.poll(() => options()).toHaveLength(5);
  expect(options()).toHaveLength(fixture.frame().projection.pages.length);
  await userEvent.fill(search, "Users");
  await expect.poll(() => options()).toHaveLength(2);
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe("/settings/detail");
  await expect.poll(searchIsOpen).toBe(false);
  await expect
    .poll(() => document.activeElement)
    .toBe(page.getByRole("heading", { level: 1 }).query());
});

it("does not take a dirty Form or actual modal/owned popup focus, and filters permissions through the existing projection", async () => {
  const fixture = await mountFrame({ navigationMode: "vertical-mix" });
  const input = required(nameInput.query(), "the actual business input");
  input.focus();
  await userEvent.keyboard("{Control>}k{/Control}");
  // A shortcut the frame takes opens search in the same task; the next frame shows none.
  await new Promise<number>((resolve) => requestAnimationFrame(resolve));
  expect(searchIsOpen()).toBe(false);
  expect(document.activeElement).toBe(input);
  await userEvent.click(
    required(
      document.querySelector<HTMLElement>('[data-nav-entry="section:system"]'),
      "the System trigger",
    ),
  );
  await expect.element(page.getByRole("dialog", { name: "System" })).toBeVisible();
  await userEvent.keyboard("{Control>}k{/Control}");
  await new Promise<number>((resolve) => requestAnimationFrame(resolve));
  expect(searchIsOpen()).toBe(false);
  fixture.frame().closeFloating();
  await expect.poll(() => fixture.frame().isPanelFloating).toBe(false);
  await fixture.setAccount({ permissions: [] });
  await expect.poll(() => fixture.frame().projection.pages.length).toBe(3);
  page.getByRole("heading", { level: 1 }).element().focus();
  await userEvent.keyboard("{Control>}k{/Control}");
  await expect.element(search).toBeVisible();
  await expect.poll(() => options()).toHaveLength(3);
  // The announcing status stays mounted and empty while results are listed; the empty state
  // renders inside it only when nothing matches.
  const status = page.getByRole("dialog").getByRole("status", { includeHidden: true }).element();
  const list = required(options()[0]?.parentElement, "the result list");
  expect(status.getAttribute("aria-live")).toBe("polite");
  expect(status.matches(":empty")).toBe(true);
  expect(list.matches(":empty")).toBe(false);
  const combobox = search.element();
  await userEvent.fill(search, "no such page");
  await expect.poll(() => options()).toHaveLength(0);
  expect(search.element()).toBe(combobox);
  expect(page.getByRole("dialog").getByRole("status", { includeHidden: true }).element()).toBe(
    status,
  );
  expect(status.matches(":empty")).toBe(false);
  expect(status.querySelector('[data-slot="empty"]')?.getAttribute("data-size")).toBe("compact");
  expect(status.textContent).toBe("No matching pages");
  expect(list.isConnected).toBe(true);
  expect(list.matches(":empty")).toBe(true);
});

it("closes selecting the current page and gives a useful current h1 focus even when Router navigation is a noop", async () => {
  const fixture = await mountFrame();
  await fixture.router.navigate({ href: "/system/users" });
  const locationKey = fixture.router.state.resolvedLocation?.state.__TSR_key;
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.fill(search, "Users");
  await expect.poll(() => options()).toHaveLength(2);
  await userEvent.keyboard("{Enter}");
  await expect.poll(searchIsOpen).toBe(false);
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/system/users");
  expect(fixture.router.state.resolvedLocation?.state.__TSR_key).toBe(locationKey);
  await expect
    .poll(() => document.activeElement)
    .toBe(page.getByRole("heading", { level: 1 }).query());
});

it("returns cancelled search to its original connected focus and retires open search for pending setup", async () => {
  const fixture = await mountFrame();
  const target = page.getByRole("heading", { level: 1 }).element();
  target.focus();
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.fill(search, "Home");
  await userEvent.keyboard("{Escape}");
  await expect.poll(searchIsOpen).toBe(false);
  await expect.poll(() => document.activeElement).toBe(target);
  await userEvent.keyboard("{Control>}k{/Control}");
  await expect.poll(searchIsOpen).toBe(true);
  await fixture.setAccount({ isPasswordSetupRequired: true });
  await expect.poll(searchIsOpen).toBe(false);
});

it("confirms whole reset through the actual Sheet ACK without resetting dirty business Form, Query, tabs or full URL", async () => {
  // The Settings press blurs the business field, so the form also validates on change to keep
  // its invalid state to compare after the reset.
  const fixture = await mountFrame(
    { scrollMode: "layout", isFooterVisible: true },
    { hasTable: true, validatesOnChange: true },
  );
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    themePreset: "enterprise-grid",
    form: { layout: "inline", hasColon: false },
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 14 },
      radius: { ...getAppearanceSnapshot().preferences.tokens.radius, basePx: 0 },
    },
  });
  await userEvent.click(
    required(document.querySelector<HTMLElement>("[data-nav-toggle]"), "the toggle"),
  );
  await expect.poll(() => localStorage.getItem("tenon.sidebar")).toBe("collapsed");
  const input = required(nameInput.query(), "the actual business input");
  await userEvent.fill(nameInput, "x");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText(/Too short/)).toBeVisible();
  const tabs = fixture.tabs();
  const href = fixture.router.state.resolvedLocation?.href;
  const tablePage = fixture.queryClient.getQueryData(["frame-table"]);
  const account = required(getCachedAccount(fixture.queryClient), "the authenticated owner");
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      Response.json({ json: { ...account, preferences: preferencesSchema.parse({}) } }),
    );
  await userEvent.click(page.getByRole("button", { name: "Interface settings" }));
  await userEvent.click(page.getByRole("button", { name: "Restore defaults" }));
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Restore defaults" }),
  );
  await expect.poll(() => localStorage.getItem("tenon.sidebar")).toBe("expanded");
  expect(request).toHaveBeenCalledOnce();
  // The open Settings sheet hides the page from the accessibility tree.
  expect(page.getByRole("textbox", { name: /^Name/, includeHidden: true }).query()).toBe(input);
  expect(input).toHaveValue("x");
  expect(fixture.container.textContent).toContain("Too short");
  expect(fixture.tabs()).toBe(tabs);
  expect(fixture.router.state.resolvedLocation?.href).toBe(href);
  expect(fixture.queryClient.getQueryData(["frame-table"])).toBe(tablePage);
  expect(getCachedAccount(fixture.queryClient)?.locale).toBe(account.locale);
  expect(fixture.mounted).toHaveBeenCalledOnce();
});

it("searches the existing translated ancestor trail and navigates a deep page by primitive pointer selection", async () => {
  const fixture = await mountFrame();
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.fill(search, "System Users");
  await expect.poll(() => options()).toHaveLength(2);
  const deep = required(
    options().find((option) => option.textContent?.includes("System / System")),
    "the deep page option",
  );
  await userEvent.click(deep);
  await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe("/settings/detail");
  await expect.poll(searchIsOpen).toBe(false);
});

it("associates an Auto tab-height number field with actual body height and preserves the same control through geometry changes", async () => {
  const fixture = await mountFrame();
  const request = vi.spyOn(globalThis, "fetch");
  const body = required(fixture.container.querySelector(".page-tab-body"), "a tab body");
  await userEvent.click(page.getByRole("button", { name: "Interface settings" }));
  await userEvent.click(
    page.getByRole("tab", { name: "Layout" }).or(page.getByRole("button", { name: "Layout" })),
  );
  const numberInput = page.getByLabelText("Tab height", { exact: true }).element();
  if (!(numberInput instanceof HTMLInputElement)) {
    throw new Error("Expected the tab-height number field");
  }
  const ids = numberInput.getAttribute("aria-describedby");
  function describedText() {
    return (numberInput.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  }
  const actual = () => Math.round(body.getBoundingClientRect().height);
  expect(describedText()).toContain("Auto");
  expect(describedText()).toContain(`Actual ${actual()} px`);
  expect(describedText()).toContain("tab body");
  const before = actual();
  // A larger root font makes the actual body taller while the saved height stays Auto.
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 20 },
    },
  });
  await expect.poll(actual).toBeGreaterThan(before);
  await expect.poll(describedText).toContain(`Actual ${actual()} px`);
  expect(page.getByLabelText("Tab height", { exact: true }).element()).toBe(numberInput);
  expect(numberInput.getAttribute("aria-describedby")).toBe(ids);
  expect(fixture.frame().layout.tabHeight).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("navigates by pressing a real search option at a 14px root", async () => {
  const fixture = await mountFrame();
  await fixture.setAppearance({
    ...getAppearanceSnapshot().preferences,
    tokens: {
      ...getAppearanceSnapshot().preferences.tokens,
      typography: { ...getAppearanceSnapshot().preferences.tokens.typography, rootFontSizePx: 14 },
    },
  });
  await expect.poll(() => getComputedStyle(document.documentElement).fontSize).toBe("14px");
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.fill(search, "Users");
  await expect.poll(() => options()).toHaveLength(2);
  await userEvent.click(required(options()[1], "the second option"));
  await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe("/settings/detail");
});

it("marks stored and live drafts with a decorative dot before the title in every tab style", async () => {
  const fixture = await mountFrame();
  const store = fixture.tabs();
  // A live draft: the shown page holds a dirty form that leaving would retain.
  const live = required(store.getState().registerDraftForm("form"), "the live draft");
  live.setLive(true);
  // A stored draft, kept with the Roles tab after its page was left.
  await fixture.router.navigate({ href: "/system/roles" });
  await expect
    .poll(() => fixture.container.querySelector('[data-page-tab="/system/roles"]'))
    .not.toBeNull();
  const stored = required(store.getState().registerDraftForm("form"), "the stored draft");
  stored.put({ fields: new Map([["name", "Roles draft"]]) });
  stored.unregister();
  expect(stored.path).toBe("/system/roles");
  function dot(path: string) {
    return fixture.container.querySelector(`[data-page-tab="${path}"] [data-tab-draft]`);
  }
  const styles = ["browser", "solid", "underline"] as const;
  expect(styles).toHaveLength(3);
  for (const tabStyle of styles) {
    await fixture.setLayout({ tabStyle });
    for (const [path, title] of [
      ["/system/users", "Users"],
      ["/system/roles", "System"],
    ] as const) {
      await expect.poll(() => dot(path) !== null).toBe(true);
      const mark = dot(path);
      expect(mark?.getAttribute("aria-hidden")).toBe("true");
      // The dot precedes the title inside the activation control, whose name stays the title.
      expect(mark?.parentElement?.getAttribute("aria-label")).toBe(title);
      expect(mark?.nextElementSibling?.textContent).toBe(title);
    }
    expect(dot("/")).toBeNull();
  }
  live.setLive(false);
  await expect.poll(() => dot("/system/users")).toBeNull();
  expect(dot("/system/roles")).not.toBeNull();
});
