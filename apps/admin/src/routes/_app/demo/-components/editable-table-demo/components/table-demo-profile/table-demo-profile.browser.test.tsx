import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
let router: ReturnType<typeof getRouter> | undefined;

afterEach(() => {
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  router = undefined;
  vi.restoreAllMocks();
});

// The real ordinary owner reads the actual cache and native Form; no replacement owner is registered.

it("retires the actual ordinary Demo owner's dirty protection when the cached account is removed", async () => {
  router = getRouter();
  const { queryClient, i18n } = router.options.context;
  await i18n.loadNamespaces(["common", "demo"]);
  await i18n.changeLanguage("en");
  setCachedAccount(queryClient, ACCOUNT);
  const fixture = createTableDemoFixture();
  const scope = createPageGuardScope(async () => true);
  await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <PageGuardContext value={scope}>
          <TableDemoProfile fixture={fixture} />
        </PageGuardContext>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  const name = page.getByRole("textbox", { name: "Display name", exact: true }).element();
  if (!(name instanceof HTMLInputElement)) {
    throw new Error("Expected native Profile controls");
  }
  await userEvent.fill(name, "Unsaved Demo profile");
  expect(name.value).toBe("Unsaved Demo profile");
  expect(scope.hasProtection()).toBe(true);

  removeCachedAccount(queryClient);
  expect(getCachedAccount(queryClient)).toBeUndefined();
  expect(name.value).toBe("Unsaved Demo profile");
  await expect.poll(() => scope.hasProtection()).toBe(false);
});

it("retires the actual ordinary Demo owner's pending protection when the cached account is removed", async () => {
  router = getRouter();
  const { queryClient, i18n } = router.options.context;
  await i18n.loadNamespaces(["common", "demo"]);
  await i18n.changeLanguage("en");
  setCachedAccount(queryClient, ACCOUNT);
  const fixture = createTableDemoFixture();
  const scope = createPageGuardScope(async () => true);
  await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <PageGuardContext value={scope}>
          <TableDemoProfile fixture={fixture} />
        </PageGuardContext>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  const name = page.getByRole("textbox", { name: "Display name", exact: true }).element();
  const save = page.getByRole("button", { name: "Save profile", exact: true });
  if (!(name instanceof HTMLInputElement)) {
    throw new Error("Expected native Profile controls");
  }
  await userEvent.fill(name, "Unsaved Demo profile");
  expect(name.value).toBe("Unsaved Demo profile");
  expect(scope.hasProtection()).toBe(true);

  fixture.store.setState({ result: "delayed" });
  try {
    await userEvent.click(save);
    // The held write locks the form until it completes.
    await expect.poll(() => name.matches(":disabled")).toBe(true);
    expect(scope.hasProtection()).toBe(true);
    removeCachedAccount(queryClient);
    expect(getCachedAccount(queryClient)).toBeUndefined();
    // The write is still pending, yet the ended session no longer protects it.
    expect(name.matches(":disabled")).toBe(true);
    await expect.poll(() => scope.hasProtection()).toBe(false);
  } finally {
    fixture.completeWrites();
  }
});
