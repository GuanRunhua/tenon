import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import {
  getInput,
  ACCOUNT,
  cleanups,
  tabs,
  guard,
  pageMounts,
  renderAccount,
  resetAccount,
  getAccountTabPath,
} from "#test/account.tsx";

import { Route } from "./index.tsx";
vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
afterEach(resetAccount);
const nameInput = page.getByRole("textbox", { name: "Name", exact: true });
function button(name: string) {
  const element = page.getByRole("button", { name, exact: true }).element();
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Expected ${name} button`);
  }
  return element;
}

it("owns a titled account tab and validated sections without a sidebar entry", () => {
  expect(Route.options.staticData).toMatchObject({
    title: "navigation.account",
    ns: ["account", "audit-log"],
  });
  expect(Route.options.staticData).not.toHaveProperty("nav");
});

it("cancels the actual active-tab refresh before invalidation and remount", async () => {
  const router = await renderAccount();
  await userEvent.fill(nameInput, "Keep this draft");
  if (!tabs) {
    throw new Error("Expected mounted session tabs");
  }
  const store = tabs;
  const path = getAccountTabPath();
  const mounts = pageMounts;
  const invalidate = vi.spyOn(router, "invalidate");
  const refreshing = store.getState().refreshTab(path);
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Keep editing"));
  await refreshing;
  expect(invalidate).not.toHaveBeenCalled();
  expect(pageMounts).toBe(mounts);
  expect(getInput("Name")?.value).toBe("Keep this draft");

  const accepted = store.getState().refreshTab(path);
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Discard"));
  await accepted;
  expect(pageMounts).toBe(mounts + 1);
  expect(invalidate).toHaveBeenCalledOnce();
});

// The migrated owner keeps the actual account route's raw Router search semantics.
it.each([900, 390])(
  "retains dirty Profile through harmless parsed search/hash changes at width %s",
  async (width) => {
    const router = await renderAccount(width);
    await userEvent.fill(nameInput, "Harmless draft");
    const input = getInput("Name");
    await router.navigate({ href: "/account?section=%22profile%22&marker=kept#profile-anchor" });
    expect(page.getByRole("alertdialog").query()).toBeNull();
    expect(nameInput.query()).toBe(input);
    expect(input.value).toBe("Harmless draft");
    if (width === 900) {
      await router.navigate({ href: "/account?marker=still-kept#other-anchor" });
    }
    expect(page.getByRole("alertdialog").query()).toBeNull();
    expect(input.value).toBe("Harmless draft");
    void router.navigate({
      href: width === 390 ? "/account?marker=kept" : "/account?section=security",
    });
    await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
    await userEvent.click(button("Keep editing"));
    expect(input.value).toBe("Harmless draft");
    expect(router.history.location.href).toContain(
      width === 390 ? "section=" : "marker=still-kept",
    );
  },
);

it("retires actual Profile navigation when compact eligibility changes during a cooperative policy", async () => {
  const router = await renderAccount(900);
  await userEvent.fill(nameInput, "Retained across compact change");
  const input = getInput("Name");
  if (!guard) {
    throw new Error("Expected actual shared guard");
  }
  const scope = guard;
  const entered = Promise.withResolvers<AbortSignal>();
  const release = Promise.withResolvers<boolean>();
  cleanups.push(
    scope.registerPolicy(async (_target, signal) => {
      entered.resolve(signal);
      return release.promise;
    }),
  );
  router.history.push("/account");
  const signal = await entered.promise;
  expect(page.getByRole("alertdialog").query()).toBeNull();
  expect(router.history.location.href).toBe("/account?section=profile");
  await page.viewport(390, 896);
  await expect.poll(() => signal.aborted).toBe(true);
  try {
    expect(signal.aborted).toBe(true);
  } finally {
    release.resolve(true);
  }
  await expect.poll(() => scope.isSealed()).toBe(false);
  expect(router.history.location.href).toBe("/account?section=profile");
  expect(router.state.resolvedLocation?.href).toBe("/account?section=profile");
  expect(nameInput.query()).toBe(input);
  expect(input.value).toBe("Retained across compact change");
  expect(scope.hasProtection()).toBe(true);
});

it("protects raw duplicate section search before route validation and preserves native edit-and-revert dirty semantics", async () => {
  const router = await renderAccount();
  await userEvent.fill(nameInput, "Temporary");
  await userEvent.fill(nameInput, "Before");
  const input = getInput("Name");
  router.history.push("/account?section=profile&section=security");
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Keep editing"));
  expect(router.history.location.href).toBe("/account?section=profile");
  expect(input.value).toBe("Before");
  expect(button("Save").getAttribute("aria-disabled")).not.toBe("true");
});

it("releases actual accepted Back and Forward transitions without reviving discarded Profile values", async () => {
  const router = await renderAccount(900, "/account?section=profile", [], true);
  await userEvent.fill(nameInput, "History draft");
  const scope = guard;
  router.history.back();
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Discard"));
  await expect.poll(() => router.state.resolvedLocation?.pathname).toBe("/");
  expect(scope?.isSealed()).toBe(false);
  router.history.forward();
  await expect.poll(() => nameInput.query()).not.toBeNull();
  expect(getInput("Name")?.value).toBe("Before");
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(scope?.isSealed()).toBe(false);
});

it("uses the phone section list and confirms Back before discarding Profile", async () => {
  const consoleError = vi.spyOn(console, "error");
  const router = await renderAccount(390);
  expect(consoleError.mock.calls.flat().join("\n")).not.toContain("expected a native <button>");
  await userEvent.fill(nameInput, "Phone draft");
  const back = page.getByRole("button", { name: "My account", exact: true }).element();
  if (!back) {
    throw new Error("Expected phone Back link");
  }
  await userEvent.click(back);
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Discard"));
  await expect.poll(() => router.state.location.search.section).toBeUndefined();
  const nav = page.getByRole("navigation", { name: "Account sections" }).query();
  expect(nav?.hasAttribute("hidden")).toBe(false);
  expect(consoleError.mock.calls.flat().join("\n")).not.toContain("expected a native <button>");
});

it("keeps a dirty draft on background account updates and canceled section navigation; save refreshes live presentation", async () => {
  const router = await renderAccount();
  // The relative last sign-in keeps the recorded date in its hover title, whatever today is.
  expect(
    document.querySelector('time[datetime="2026-10-14T00:00:00.000Z"]')?.getAttribute("title"),
  ).toMatch(/^Oct 14, 2026, /);
  await userEvent.fill(nameInput, "Local draft");
  const input = getInput("Name");
  expect(input.required).toBe(true);
  input.focus();
  setCachedAccount(router.options.context.queryClient, {
    ...ACCOUNT,
    preferences: { ...ACCOUNT.preferences, themeMode: "dark" },
  });
  expect(input.value).toBe("Local draft");
  expect(document.activeElement).toBe(input);
  const pending = router.navigate({ to: "/account", search: { section: "security" } });
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  const keep = page.getByRole("button", { name: "Keep editing", exact: true }).element();
  if (!keep) {
    throw new Error("Expected keep-editing action");
  }
  await userEvent.click(keep);
  void pending;
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(router.state.location.search).toMatchObject({ section: "profile" });
  expect(input.value).toBe("Local draft");
  await userEvent.fill(nameInput, "Confirmed");
  const save = page.getByRole("button", { name: "Save", exact: true }).element();
  if (!save) {
    throw new Error("Expected Save");
  }
  await userEvent.click(save);
  await expect
    .poll(() => getCachedAccount(router.options.context.queryClient)?.name)
    .toBe("Confirmed");
  await expect.element(page.getByText("Your profile was saved.", { exact: true })).toBeVisible();
  await router.navigate({ to: "/" });
  await expect.poll(() => document.body.textContent).toContain("Confirmed");
  const menu = page.getByRole("button", { name: "Account", exact: true }).element();
  if (!menu) {
    throw new Error("Expected actual header Account menu");
  }
  await userEvent.click(menu);
  await expect
    .element(page.getByRole("menuitem", { name: "My account", exact: true }))
    .toBeVisible();
  const entry = page.getByRole("menuitem", { name: "My account", exact: true }).element();
  if (!entry) {
    throw new Error("Expected My account header entry");
  }
  expect(page.getByRole("menu").query()?.textContent).toContain("Confirmed");
  await userEvent.click(entry);
  await expect.poll(() => nameInput.query()).not.toBeNull();
  expect(document.querySelectorAll('[data-page-tab^="/account"]')).toHaveLength(1);
});

// Native Auth requests carry an absolute URL; RPC requests use the relative proxy path.
