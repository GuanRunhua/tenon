import { QueryObserver } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { routeTree } from "#/route-tree.gen.ts";
import {
  getInput,
  ACCOUNT,
  cleanups,
  tabs,
  guard,
  renderAccount,
  resetAccount,
  getAccountTabPath,
  getRequestPath,
} from "#test/account.tsx";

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

it("refuses duplicate semantic submits while the actual Profile write is pending", async () => {
  await renderAccount();
  await userEvent.fill(nameInput, "Pending draft");
  const answer = Promise.withResolvers<Response>();
  const original = vi.mocked(fetch).getMockImplementation();
  if (!original) {
    throw new Error("Expected account transport");
  }
  let writes = 0;
  vi.mocked(fetch).mockImplementation((url, options) => {
    if (getRequestPath(url) === "/api/rpc/account/updateProfile") {
      writes++;
      return answer.promise;
    }
    return original(url, options);
  });
  await userEvent.click(button("Save"), { force: true });
  await expect.poll(() => writes).toBe(1);
  const form = nameInput.query()?.closest("form");
  if (!form) {
    throw new Error("Expected actual Profile form");
  }
  form.requestSubmit();
  expect(writes).toBe(1);
  answer.resolve(Response.json({ json: { ...ACCOUNT, name: "Pending draft" } }));
  await expect.poll(() => document.body.textContent).toContain("Your profile was saved.");
  expect(writes).toBe(1);
});

it("keeps actual Profile semantic entries sealed while an accepted destination loader is held", async () => {
  const app = Object.values(routeTree.children ?? {}).find((route) => route.options.id === "/_app");
  const children = app?.children;
  if (!app || !children) {
    throw new Error("Expected application routes");
  }
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const destination = createRoute({
    getParentRoute: () => app,
    path: "__profile-held",
    staticData: { title: "navigation.home" },
    loader: async () => {
      entered.resolve();
      await release.promise;
    },
    component: () => <p>Held destination</p>,
  });
  app.addChildren([...Object.values(children), destination]);
  cleanups.push(() => app.addChildren(children));
  const router = await renderAccount();
  await userEvent.fill(nameInput, "Leaving draft");
  if (!guard) {
    throw new Error("Expected actual guard");
  }
  const scope = guard;
  const requests = vi.mocked(fetch);
  const input = getInput("Name");
  const form = input?.closest("form");
  const save = button("Save");
  if (!input || !form) {
    throw new Error("Expected actual Profile semantic entries");
  }
  const navigation = router.navigate({ href: "/__profile-held" });
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Discard"), { force: true });
  await entered.promise;
  try {
    expect(scope.isSealed()).toBe(true);
    expect(input.matches(":disabled")).toBe(true);
    const writesBefore = requests.mock.calls.filter(
      ([url]) => getRequestPath(url) === "/api/rpc/account/updateProfile",
    ).length;
    await userEvent.click(save, { force: true });
    await userEvent.keyboard("{Enter}");
    form.requestSubmit();
    setCachedAccount(router.options.context.queryClient, {
      ...ACCOUNT,
      preferences: { ...ACCOUNT.preferences, themeMode: "dark" },
    });
    expect(
      requests.mock.calls.filter(
        ([url]) => getRequestPath(url) === "/api/rpc/account/updateProfile",
      ),
    ).toHaveLength(writesBefore);
    await expect.poll(() => input.value).toBe("Before");
  } finally {
    release.resolve();
    await navigation;
  }
  await expect.poll(() => scope.isSealed()).toBe(false);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => getRequestPath(url) === "/api/rpc/account/updateProfile"),
  ).toHaveLength(0);
});

it("holds actual refreshed Profile through epoch remount and active Query refetch", async () => {
  const router = await renderAccount();
  await userEvent.fill(nameInput, "Refresh draft");
  if (!tabs || !guard) {
    throw new Error("Expected actual protection owners");
  }
  const store = tabs;
  const scope = guard;
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<string>();
  const observer = new QueryObserver(router.options.context.queryClient, {
    queryKey: ["held-profile-refresh"],
    initialData: "Before refresh",
    staleTime: Infinity,
    queryFn: () => {
      entered.resolve();
      return release.promise;
    },
  });
  const unsubscribe = observer.subscribe(() => {});
  cleanups.push(unsubscribe);
  const oldInput = nameInput.query();
  const refreshing = store.getState().refreshTab(getAccountTabPath());
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Discard"), { force: true });
  await entered.promise;
  try {
    const input = getInput("Name");
    const form = input?.closest("form");
    if (!input || !form) {
      throw new Error("Expected remounted Profile form");
    }
    expect(input).not.toBe(oldInput);
    expect(scope.isSealed()).toBe(true);
    expect(input.matches(":disabled")).toBe(true);
    const unregister = scope.registerPolicy(async () => true);
    unregister();
    expect(scope.isSealed()).toBe(true);
    const before = vi
      .mocked(fetch)
      .mock.calls.filter(
        ([url]) => getRequestPath(url) === "/api/rpc/account/updateProfile",
      ).length;
    form.requestSubmit();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => getRequestPath(url) === "/api/rpc/account/updateProfile"),
    ).toHaveLength(before);
  } finally {
    release.resolve("After refresh");
    await refreshing;
  }
  await expect.poll(() => scope.isSealed()).toBe(false);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => getRequestPath(url) === "/api/rpc/account/updateProfile"),
  ).toHaveLength(0);
});
