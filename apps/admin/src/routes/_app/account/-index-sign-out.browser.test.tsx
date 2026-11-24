import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { startPageLoad } from "#/lib/utils/page-load.util.ts";
import {
  ACCOUNT,
  tabs,
  guard,
  renderAccount,
  resetAccount,
  getRequestPath,
} from "#test/account.tsx";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
afterEach(resetAccount);
const nameInput = page.getByRole("textbox", { name: "Name", exact: true });

async function keepTabDraft() {
  const kept = tabs?.getState().registerDraftForm("kept");
  kept?.put({ fields: new Map([["name", "Kept draft"]]) });
  kept?.unregister();
}

it("signs out a dirty Profile with one sign-in page load, clearing tabs and appearance without a leave prompt", async () => {
  const router = await renderAccount(900, "/account?section=profile", [], true);
  await userEvent.fill(nameInput, "Unsaved before sign-out");
  const ordinaryUnload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(ordinaryUnload);
  expect(ordinaryUnload.defaultPrevented).toBe(true);
  expect(guard?.hasProtection()).toBe(true);
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).not.toBeNull();
  expect(getAppearanceSnapshot()).toMatchObject({ accountId: ACCOUNT.id, canSave: true });
  const prompts: boolean[] = [];
  vi.mocked(startPageLoad).mockImplementation(() => {
    // The browser asks beforeunload listeners as the document load starts.
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    prompts.push(unload.defaultPrevented);
  });
  const signOuts: string[] = [];
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = getRequestPath(url);
    if (path === "/api/auth/sign-out") {
      signOuts.push(path);
      return Response.json({ success: true });
    }
    throw new Error("Unexpected request");
  });

  await userEvent.click(page.getByRole("button", { name: "Account", exact: true }));
  await expect.element(page.getByRole("menu")).toBeVisible();
  await userEvent.click(page.getByRole("menuitem", { name: "Sign out", exact: true }));

  await expect.poll(() => startPageLoad).toHaveBeenCalled();
  expect(vi.mocked(startPageLoad).mock.calls).toStrictEqual([["/sign-in"]]);
  expect(signOuts).toHaveLength(1);
  expect(prompts).toStrictEqual([false]);
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).toBeNull();
  expect(getAppearanceSnapshot()).toMatchObject({ accountId: null, canSave: false });
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  expect(guard?.hasProtection()).toBe(false);
  expect(page.getByRole("alertdialog").query()).toBeNull();
  expect(router.state.location.pathname).toBe("/account");
  // Until the page load replaces it, Profile keeps rendering its draft without the removed account.
  await expect
    .element(page.getByRole("textbox", { name: "Name", exact: true }))
    .toHaveValue("Unsaved before sign-out");
  await expect.element(page.getByRole("group", { name: "Email" })).toBeVisible();
});

it("asks before signing out while a page tab holds a draft; Cancel keeps the session, and a failure after Sign out shows as a global error message that stays in the menu", async () => {
  const router = await renderAccount(900, "/account?section=profile", [], true);
  await keepTabDraft();
  const signOuts: string[] = [];
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = getRequestPath(url);
    if (path !== "/api/auth/sign-out") {
      throw new Error("Unexpected request");
    }
    signOuts.push(path);
    throw new TypeError("Failed to fetch");
  });
  const unconfirmed = "We could not confirm the result.";

  await userEvent.click(page.getByRole("button", { name: "Account", exact: true }));
  await expect.element(page.getByRole("menu")).toBeVisible();
  await userEvent.click(page.getByRole("menuitem", { name: "Sign out", exact: true }));
  await expect.poll(() => page.getByRole("menu").query()).toBeNull();
  expect(
    page.getByRole("alertdialog").getByRole("heading", { level: 2 }).query()?.textContent,
  ).toBe("Sign out?");
  expect(
    page.getByText("1 tab has unsaved changes. They won't be saved.", { exact: true }).query()
      ?.textContent,
  ).toBe("1 tab has unsaved changes. They won't be saved.");
  await expect
    .poll(() => document.activeElement)
    .toBe(
      page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }).element(),
    );
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }).element(),
  );
  await expect.poll(() => page.getByRole("alertdialog").query()).toBeNull();
  expect(signOuts).toHaveLength(0);

  await userEvent.click(page.getByRole("button", { name: "Account", exact: true }));
  await expect.element(page.getByRole("menu")).toBeVisible();
  await userEvent.click(page.getByRole("menuitem", { name: "Sign out", exact: true }));
  await expect
    .poll(() => document.activeElement)
    .toBe(
      page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }).element(),
    );
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Sign out", exact: true }).element(),
  );

  // The menu closed for the prompt, so the failure shows as a global message.
  await expect
    .poll(() =>
      [...document.querySelectorAll('[data-slot="message"]')].map((item) => item.textContent),
    )
    .toStrictEqual([unconfirmed]);
  expect(signOuts).toHaveLength(1);
  expect(startPageLoad).not.toHaveBeenCalled();
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);
  // The session and its drafts stay: the account tab keeps its draft dot.
  expect(document.querySelectorAll("[data-page-tab] [data-tab-draft]")).toHaveLength(1);

  // Reopening the menu still shows the failure with Reload, since the result is unknown.
  await userEvent.click(page.getByRole("button", { name: "Account", exact: true }));
  await expect.element(page.getByRole("menu")).toBeVisible();
  expect(page.getByRole("menu").getByRole("alert").query()?.textContent).toBe(unconfirmed);
  expect(page.getByRole("menuitem", { name: "Reload page", exact: true }).element()).toBeDefined();
  expect(
    page
      .getByRole("menuitem", { name: "Sign out", exact: true })
      .element()
      .hasAttribute("data-disabled"),
  ).toBe(true);
});

it("keeps sign-out failures in the menu, with reload recovery for an unconfirmed one and no page load", async () => {
  const router = await renderAccount();
  let attempts = 0;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (getRequestPath(url) !== "/api/auth/sign-out") {
      throw new Error("Unexpected request");
    }
    attempts++;
    if (attempts === 1) {
      return new Response(null, { status: 500 });
    }
    throw new TypeError("Failed to fetch");
  });

  await userEvent.click(page.getByRole("button", { name: "Account", exact: true }));
  await expect.element(page.getByRole("menu")).toBeVisible();
  await userEvent.click(page.getByRole("menuitem", { name: "Sign out", exact: true }));
  await expect.poll(() => page.getByRole("menu").getByRole("alert").query()).not.toBeNull();
  expect(
    page
      .getByRole("menuitem", { name: "Sign out", exact: true })
      .element()
      .hasAttribute("data-disabled"),
  ).toBe(false);
  expect(
    [...page.getByRole("menuitem").elements()].some((item) => item.textContent === "Reload page"),
  ).toBe(false);

  await userEvent.click(page.getByRole("menuitem", { name: "Sign out", exact: true }));
  await expect
    .poll(() => page.getByRole("menuitem", { name: "Reload page", exact: true }).element())
    .toBeDefined();
  expect(page.getByRole("menu").getByRole("alert").query()).not.toBeNull();
  expect(document.querySelector('[data-slot="message"]')).toBeNull();
  expect(
    page
      .getByRole("menuitem", { name: "Sign out", exact: true })
      .element()
      .hasAttribute("data-disabled"),
  ).toBe(true);
  expect(attempts).toBe(2);
  expect(startPageLoad).not.toHaveBeenCalled();
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).not.toBeNull();
});
