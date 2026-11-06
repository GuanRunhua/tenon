import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  INITIAL,
  openPrompts,
  PATH,
  promptButton,
  renderOwners,
  resetHarness,
} from "#test/page-guard.tsx";

afterEach(resetHarness);

it("focuses Keep editing before the native shared prompt hides its focused outside opener", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const opener = page
    .getByRole("form", { name: "table-a", exact: true })
    .getByRole("button", { name: "Save", exact: true })
    .element();
  if (!(opener instanceof HTMLButtonElement)) {
    throw new Error("Expected the actual outside workflow opener");
  }
  opener.focus();
  expect(document.activeElement).toBe(opener);
  const nativeSetAttribute = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "setAttribute",
  )?.value;
  if (typeof nativeSetAttribute !== "function") {
    throw new Error("Expected native attribute writes");
  }
  const focusedAtHide: (Element | null)[] = [];
  // Observe the real native hide boundary while preserving every attribute write unchanged.
  const attributes = vi.spyOn(Element.prototype, "setAttribute").mockImplementation(function (
    this: Element,
    name,
    value,
  ) {
    if (name === "aria-hidden" && value === "true" && this.contains(opener)) {
      focusedAtHide.push(document.activeElement);
    }
    Reflect.apply(nativeSetAttribute, this, [name, value]);
  });
  let refreshing: Promise<void> | undefined;
  try {
    refreshing = fixture.store.getState().refreshTab(PATH);

    await expect.poll(() => openPrompts()).toHaveLength(1);
    expect(focusedAtHide.length).toBeGreaterThan(0);
    expect(focusedAtHide).toStrictEqual(focusedAtHide.map(() => promptButton(false)));
    expect(document.activeElement).toBe(promptButton(false));
  } finally {
    attributes.mockRestore();
    await fixture.decide(false);
    await refreshing;
  }
});

it("keeps shared discard focus when the actual tab menu completes its close", async () => {
  const fixture = await renderOwners(false, true);
  await fixture.edit("table-a");
  const opener = page.getByRole("button", { name: "Fixture tab" }).element();
  if (!(opener instanceof HTMLButtonElement)) {
    throw new Error("Expected actual native menu opener");
  }

  opener.focus();
  await userEvent.click(page.getByRole("button", { name: "Fixture tab" }), { button: "right" });

  await expect.element(page.getByRole("menu")).toBeVisible();
  const refresh = page.getByRole("menuitem", { name: "Refresh", exact: true }).element();
  if (!(refresh instanceof HTMLElement)) {
    throw new Error("Expected native tab Refresh item");
  }
  const stolenWhilePromptOpen: Element[] = [];
  function recordFocus(event: FocusEvent) {
    if (event.target instanceof Element && event.target === opener && openPrompts().length > 0) {
      stolenWhilePromptOpen.push(event.target);
    }
  }
  document.addEventListener("focusin", recordFocus);
  try {
    refresh.focus();
    await userEvent.click(page.getByRole("menuitem", { name: "Refresh", exact: true }));

    await fixture.menuClosed;
    await expect.poll(() => page.getByRole("menu").elements()).toHaveLength(0);
    expect(openPrompts()).toHaveLength(1);
    expect(stolenWhilePromptOpen).toStrictEqual([]);
    expect(document.activeElement).toBe(promptButton(false));
    expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  } finally {
    document.removeEventListener("focusin", recordFocus);
    await fixture.decide(false);
  }
});

it("keeps the named close prompt's focus when the actual tab menu completes its close", async () => {
  const fixture = await renderOwners(false, true);
  // A live draft on the shown tab, as a retainable protected form reports one under the tab bar
  // that holds the actual menu.
  const unregisterTabBar = fixture.store.getState().registerTabBar();
  const seeded = fixture.store.getState().registerDraftForm("seeded");
  seeded?.setLive(true);
  const opener = page.getByRole("button", { name: "Fixture tab" }).element();
  if (!(opener instanceof HTMLButtonElement)) {
    throw new Error("Expected actual native menu opener");
  }

  opener.focus();
  await userEvent.click(page.getByRole("button", { name: "Fixture tab" }), { button: "right" });

  await expect.element(page.getByRole("menu")).toBeVisible();
  const close = page.getByRole("menuitem", { name: "Close", exact: true }).element();
  if (!(close instanceof HTMLElement)) {
    throw new Error("Expected native tab Close item");
  }
  const stolenWhilePromptOpen: Element[] = [];
  function recordFocus(event: FocusEvent) {
    if (event.target instanceof Element && event.target === opener && openPrompts().length > 0) {
      stolenWhilePromptOpen.push(event.target);
    }
  }
  document.addEventListener("focusin", recordFocus);
  try {
    close.focus();
    await userEvent.click(page.getByRole("menuitem", { name: "Close", exact: true }));

    await fixture.menuClosed;
    await expect.poll(() => page.getByRole("menu").elements()).toHaveLength(0);
    expect(openPrompts()).toHaveLength(1);
    await expect.element(page.getByRole("alertdialog")).toHaveAccessibleName("Close “System”?");
    expect(stolenWhilePromptOpen).toStrictEqual([]);
    expect(document.activeElement).toBe(
      page.getByRole("button", { name: "Cancel", exact: true }).element(),
    );
  } finally {
    document.removeEventListener("focusin", recordFocus);
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
    seeded?.unregister();
    unregisterTabBar();
  }
  // Cancel keeps the tab: the page stays shown at its URL with its tab's menu opener.
  expect(fixture.router.history.location.href).toBe(INITIAL);
  expect(opener.isConnected).toBe(true);
});
