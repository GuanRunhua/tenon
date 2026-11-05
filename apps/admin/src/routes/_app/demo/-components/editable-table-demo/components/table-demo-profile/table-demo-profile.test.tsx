// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import {
  getCachedAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { createPageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { createTableDemoFixture } from "../../factories/table-demo-fixture.factory.ts";
import { TableDemoProfile } from "./table-demo-profile.tsx";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000099",
  name: "Demo reviewer",
  email: "demo@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
let root: ReturnType<typeof createRoot> | undefined;
let router: ReturnType<typeof getRouter> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  root = undefined;
  router = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// The real ordinary owner reads the actual cache and native Form; no replacement owner is registered.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  router = getRouter();
  const { queryClient, i18n } = router.options.context;
  await i18n.loadNamespaces(["common", "demo"]);
  await i18n.changeLanguage("en");
  setCachedAccount(queryClient, ACCOUNT);
  const fixture = createTableDemoFixture();
  const scope = createPageGuardScope(async () => true);
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <PageGuardContext value={scope}>
            <TableDemoProfile fixture={fixture} />
          </PageGuardContext>
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  const name = host.querySelector("input");
  const save = host.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!name || !save) {
    throw new Error("Expected native Profile controls");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      name,
      "Unsaved Demo profile",
    );
    name.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(name.value).toBe("Unsaved Demo profile");
  expect(scope.hasProtection()).toBe(true);
  return { fixture, scope, queryClient, name, save };
}

it("retires the actual ordinary Demo owner's dirty protection when the cached account is removed", async () => {
  const { scope, queryClient, name } = await mount();
  await act(async () => removeCachedAccount(queryClient));
  expect(getCachedAccount(queryClient)).toBeUndefined();
  expect(name.value).toBe("Unsaved Demo profile");
  expect(scope.hasProtection()).toBe(false);
});

it("retires the actual ordinary Demo owner's pending protection when the cached account is removed", async () => {
  const { fixture, scope, queryClient, name, save } = await mount();
  fixture.store.setState({ result: "delayed" });
  try {
    await act(async () => save.click());
    // The held write locks the form until it completes.
    await vi.waitFor(() => expect(name.matches(":disabled")).toBe(true));
    expect(scope.hasProtection()).toBe(true);
    await act(async () => removeCachedAccount(queryClient));
    expect(getCachedAccount(queryClient)).toBeUndefined();
    // The write is still pending, yet the ended session no longer protects it.
    expect(name.matches(":disabled")).toBe(true);
    expect(scope.hasProtection()).toBe(false);
  } finally {
    await act(async () => fixture.completeWrites());
  }
});
