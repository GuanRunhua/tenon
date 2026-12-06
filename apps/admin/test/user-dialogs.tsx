import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { CreateUserDialog } from "#/routes/_app/system/users/-components/create-user-dialog/create-user-dialog.tsx";
import { ResetUserPasswordDialog } from "#/routes/_app/system/users/-components/reset-user-password-dialog/reset-user-password-dialog.tsx";

export const openCreateDialog = createDialogOpener(CreateUserDialog);
export const openResetDialog = createDialogOpener(ResetUserPasswordDialog);

const rootAttributes = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
const actor = { isSuperAdmin: false };
export const userDialogs: {
  screen: Awaited<ReturnType<typeof render>> | undefined;
  cache: QueryClient | undefined;
} = { screen: undefined, cache: undefined };
export async function cleanupUserDialogs() {
  await userDialogs.screen?.unmount();
  userDialogs.cache?.clear();
  applyAccountAppearance(null);
  localStorage.clear();
  sessionStorage.clear();
  for (const name of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(name);
  }
  for (const attribute of rootAttributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  userDialogs.screen = undefined;
  userDialogs.cache = undefined;
}
// Real API hooks cross the mocked HTTP boundary; fields and credential rendering stay real.
// Dialogs render inside the signed-in layout route, as the application's dialog provider does, and
// under the provider that hands personal Form preferences to Tenon fields, as the router does.
export async function renderDialogs(isSuperAdmin = false) {
  await page.viewport(1280, 900);
  actor.isSuperAdmin = isSuperAdmin;
  const i18n = createI18n();
  await i18n.loadNamespaces(["user", "role"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  userDialogs.cache = queryClient;
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({ me: actor }),
    component: () => <DialogProvider>{null}</DialogProvider>,
  });
  const users = createRoute({ getParentRoute: () => app, path: "system/users" });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([users])]),
    history: createMemoryHistory({ initialEntries: ["/system/users"] }),
  });
  await router.load();
  userDialogs.screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <PreferenceConfigProvider>
          <RouterProvider router={router} />
        </PreferenceConfigProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    Response.json({
      json:
        url === "/api/rpc/account/getSignInOptions"
          ? { canResetPassword: true, canUseEmailCode: true }
          : { userId: "019a17e4-3c4b-7000-8000-000000000002" },
    }),
  );
  return { i18n };
}
export const button = (name: string) => page.getByRole("button", { name, exact: true });
export const nameInput = page.getByRole("textbox", { name: "Name", exact: true });
export const emailInput = page.getByRole("textbox", { name: "Email", exact: true });
export const passwordInput = page.getByLabelText("Initial password", { exact: true });
export const emailChoice = page.getByRole("checkbox", { name: /^Send a welcome email/ });
