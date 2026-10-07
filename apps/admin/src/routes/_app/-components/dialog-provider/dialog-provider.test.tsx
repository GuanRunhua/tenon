// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";

import { DialogProvider } from "./dialog-provider.tsx";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("retains search-only dialogs and removes them on pathname change and sign-out without StrictMode leaks", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const Example = NiceModal.create(() => (
    <ConfirmDialog
      title="Example dialog"
      tone="neutral"
      confirmLabel="Confirm"
      onConfirm={async () => {}}
    >
      <div data-example-dialog>Example dialog</div>
    </ConfirmDialog>
  ));
  let automaticallyShown: Promise<unknown> | undefined;
  const automaticallyClosed = vi.fn<(value: unknown) => void>();
  function AutomaticPage() {
    useEffect(() => {
      automaticallyShown = NiceModal.show(Example);
      void automaticallyShown.then(automaticallyClosed);
    }, []);
    return <div>Automatic</div>;
  }
  const base = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => base,
    id: "app",
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const first = createRoute({
    getParentRoute: () => app,
    path: "/",
    component: () => <div>Home</div>,
  });
  const second = createRoute({
    getParentRoute: () => app,
    path: "users",
    component: () => <div>Users</div>,
  });
  const guest = createRoute({
    getParentRoute: () => base,
    path: "sign-in",
    component: () => <div>Sign in</div>,
  });
  const automatic = createRoute({
    getParentRoute: () => app,
    path: "automatic",
    component: AutomaticPage,
  });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([first, second, automatic]), guest]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={createI18n()}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </StrictMode>,
    ),
  );
  const retired = vi.fn<(value: unknown) => void>();
  let firstShown: Promise<unknown> | undefined;
  await act(async () => {
    firstShown = NiceModal.show(Example);
    void firstShown.then(retired);
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  expect(retired).not.toHaveBeenCalled();
  await act(async () => {
    await router.navigate({ to: "/", search: { marker: "kept" } });
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  expect(retired).not.toHaveBeenCalled();
  await act(async () => {
    await router.navigate({ to: "/users" });
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(0);
  expect(retired).toHaveBeenCalledWith(undefined);
  const signedOut = vi.fn<(value: unknown) => void>();
  let secondShown: Promise<unknown> | undefined;
  await act(async () => {
    secondShown = NiceModal.show(Example);
    void secondShown.then(signedOut);
  });
  expect(secondShown).not.toBe(firstShown);
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  expect(signedOut).not.toHaveBeenCalled();
  await act(async () => {
    await router.navigate({ href: "/automatic" });
  });
  expect(signedOut).toHaveBeenCalledWith(undefined);
  expect(automaticallyShown).not.toBe(secondShown);
  expect(automaticallyClosed).not.toHaveBeenCalled();
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  await act(async () => {
    await router.navigate({ to: "/sign-in" });
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(0);
  expect(signedOut).toHaveBeenCalledWith(undefined);
  expect(automaticallyClosed).toHaveBeenCalledWith(undefined);
});
