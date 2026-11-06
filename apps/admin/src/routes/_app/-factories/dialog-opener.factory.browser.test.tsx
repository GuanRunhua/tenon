import NiceModal from "@ebay/nice-modal-react";
import type { NiceModalHandler } from "@ebay/nice-modal-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { StrictMode, useEffect, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { TenonDrawerForm } from "#/components/tenon/tenon-drawer-form/tenon-drawer-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";

import { createDialogOpener } from "./dialog-opener.factory.tsx";
import type { DialogOpenerProps, DialogOpeningOutcome } from "./dialog-opener.factory.tsx";

let screen: Awaited<ReturnType<typeof render>> | undefined;
// The business wrapper's latest setResult and NiceModal handler, and which interactions mounted it.
let editor: { setResult: (result: string) => void; modal: NiceModalHandler } | undefined;
const mountedEditors = new Set<string>();
const exitObservers: MutationObserver[] = [];
const autoOpenings: Promise<DialogOpeningOutcome<string> | null>[] = [];

// A business wrapper: one field and an awaited save that completes.
function EditDialog({ name, setResult }: { name: string } & DialogOpenerProps<string>) {
  const modal = NiceModal.useModal();
  const form = useTenonDialogForm({ defaultValues: { name }, onSubmit: () => undefined });
  useEffect(() => {
    editor = { setResult, modal };
  });
  useLayoutEffect(() => {
    mountedEditors.add(name);
  }, [name]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title={`Edit ${name}`}>
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  );
}
// Another dialog type, presented as a drawer.
function NoteDrawer({ label }: { label: string } & DialogOpenerProps<number>) {
  const form = useTenonDrawerForm({ defaultValues: { label }, onSubmit: () => undefined });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDrawerForm form={form} title={`Note ${label}`}>
      <TenonFormInput name="label" label="Label" />
    </TenonDrawerForm>
  );
}
// A wrapper whose render fails.
function BrokenDialog(): ReactNode {
  throw new Error("Broken wrapper");
}
const openEdit = createDialogOpener(EditDialog);
const openNote = createDialogOpener(NoteDrawer);
const openBroken = createDialogOpener(BrokenDialog);

// Layout code reacting to a page change in the same commit that retires the old page's dialogs:
// it moves focus to the new page's start, or opens a dialog for the new page.
function PageStart() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const start = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (pathname === "/second") {
      start.current?.focus();
    }
    if (pathname === "/auto") {
      autoOpenings.push(openEdit({ name: "Auto" }));
    }
  }, [pathname]);
  return (
    <p ref={start} tabIndex={-1}>
      Page start
    </p>
  );
}
function Layout() {
  return (
    <DialogProvider>
      <button type="button">Layout trigger</button>
      <PageStart />
      <Outlet />
    </DialogProvider>
  );
}

afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  editor = undefined;
  mountedEditors.clear();
  autoOpenings.length = 0;
  exitObservers.splice(0).forEach((observer) => observer.disconnect());
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderApp() {
  const layout = createRootRoute({ component: Layout });
  const router = createRouter({
    routeTree: layout.addChildren([
      createRoute({ getParentRoute: () => layout, path: "/", component: () => <h1>First</h1> }),
      createRoute({
        getParentRoute: () => layout,
        path: "/second",
        component: () => <h1>Second</h1>,
      }),
      createRoute({ getParentRoute: () => layout, path: "/auto", component: () => <h1>Auto</h1> }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  screen = await render(
    <StrictMode>
      <I18nextProvider i18n={createI18n()}>
        <QueryClientProvider client={new QueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>
    </StrictMode>,
  );
  return router;
}
// Records how a promise settled without awaiting it.
function track<T>(promise: Promise<T>) {
  const tracked: { settled?: { value: T } | { error: unknown } } = {};
  void promise.then(
    (value) => {
      tracked.settled = { value };
    },
    (error: unknown) => {
      tracked.settled = { error };
    },
  );
  return tracked;
}
function currentEditor() {
  if (!editor) {
    throw new Error("Expected a mounted editor");
  }
  return editor;
}
function titles() {
  return page
    .getByRole("dialog", { includeHidden: true })
    .elements()
    .map(
      (popup) =>
        page.elementLocator(popup).getByRole("heading", { includeHidden: true }).element()
          .textContent,
    );
}

function button(label: string) {
  return page.getByRole("button", { name: label, exact: true }).element();
}

// Pause the browser's real exit animations before Base UI waits for their completion.
async function holdExits() {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  const animations: Animation[] = [];
  const observer = new MutationObserver(() => {
    page
      .getByRole("dialog", { includeHidden: true })
      .elements()
      .filter((popup) => popup.hasAttribute("data-ending-style"))
      .forEach((popup) => {
        popup.getAnimations().forEach((animation) => {
          if (!animations.includes(animation)) {
            animation.pause();
            animations.push(animation);
          }
        });
      });
  });
  observer.observe(document.body, { attributes: true, childList: true, subtree: true });
  exitObservers.push(observer);
  return {
    animations,
    finish: () => {
      observer.disconnect();
      animations.forEach((animation) => animation.finish());
    },
  };
}

it("takes the wrapper's own props and resolves the result type its setResult records", () => {
  // setResult comes from the opener, not the caller.
  expectTypeOf(openEdit).parameter(0).toEqualTypeOf<{ name: string }>();
  expectTypeOf(openEdit).returns.resolves.toEqualTypeOf<DialogOpeningOutcome<string> | null>();
  expectTypeOf(openNote).returns.resolves.toEqualTypeOf<DialogOpeningOutcome<number> | null>();
  expectTypeOf(openBroken).returns.resolves.toEqualTypeOf<DialogOpeningOutcome<undefined> | null>();
});

it("resolves null for a busy dialog type without queueing or replacing its arguments", async () => {
  await renderApp();
  const first = track(openEdit({ name: "First" }));
  const second = openEdit({ name: "Second" });
  expect(await second).toBeNull();
  await expect.poll(titles).toStrictEqual(["Edit First"]);
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit First", exact: true })
      .getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect
    .poll(() => first?.settled)
    .toStrictEqual({ value: { reason: "closed", result: undefined } });
  await expect.poll(titles).toStrictEqual([]);
  expect([...mountedEditors]).toStrictEqual(["First"]);
});

it("holds the opening through StrictMode's effect rehearsal", async () => {
  await renderApp();
  const opening = track(openEdit({ name: "Strict" }));
  await expect
    .element(page.getByRole("dialog", { name: "Edit Strict", exact: true }))
    .toBeVisible();
  expect(opening?.settled).toBeUndefined();
  expect(await openEdit({ name: "Other" })).toBeNull();
  await expect.poll(titles).toStrictEqual(["Edit Strict"]);
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit Strict", exact: true })
      .getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect
    .poll(() => opening?.settled)
    .toStrictEqual({ value: { reason: "closed", result: undefined } });
});

it("settles only after disposal, with the first ending and the last result set before it", async () => {
  const exit = await holdExits();
  await renderApp();
  let atSettle: { popups: number; editor: boolean } | undefined;
  const outcome = openEdit({ name: "First" });
  const opening = track(outcome);
  void outcome.then(() => {
    atSettle = {
      popups: page.getByRole("dialog", { includeHidden: true }).elements().length,
      editor:
        page.getByRole("textbox", { name: "Name", includeHidden: true }).elements().length !== 0,
    };
  });
  await expect.element(page.getByRole("dialog", { name: "Edit First", exact: true })).toBeVisible();
  currentEditor().setResult("one");
  currentEditor().setResult("two");
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit First", exact: true })
      .getByRole("button", { name: "Save", exact: true }),
  );
  await expect.poll(() => exit.animations.length).toBeGreaterThan(0);
  // Closed by the completed save; its exit is still running, so the type stays busy.
  expect(opening?.settled).toBeUndefined();
  currentEditor().setResult("late");
  expect(await openEdit({ name: "Again" })).toBeNull();
  exit.finish();
  await expect
    .poll(() => opening?.settled)
    .toStrictEqual({ value: { reason: "closed", result: "two" } });
  expect(atSettle).toStrictEqual({ popups: 0, editor: false });
});

it("keeps a closed ending when a page change cuts its exit short", async () => {
  const exit = await holdExits();
  const router = await renderApp();
  const opening = track(openEdit({ name: "First" }));
  await expect.element(page.getByRole("dialog", { name: "Edit First", exact: true })).toBeVisible();
  currentEditor().setResult("saved");
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit First", exact: true })
      .getByRole("button", { name: "Save", exact: true }),
  );
  await expect.poll(() => exit.animations.length).toBeGreaterThan(0);
  expect(opening?.settled).toBeUndefined();
  await router.navigate({ href: "/second" });
  await expect
    .poll(() => opening?.settled)
    .toStrictEqual({ value: { reason: "closed", result: "saved" } });
  exit.finish();
});

it("ends an opening a page change drops before mount as interrupted, but keeps one opened for the new page", async () => {
  const router = await renderApp();
  const dropped = track(openEdit({ name: "Dropped" }));
  await router.navigate({ href: "/second" });
  await expect
    .poll(() => dropped?.settled)
    .toStrictEqual({ value: { reason: "interrupted", result: undefined } });
  expect([...mountedEditors]).toStrictEqual([]);
  await expect.poll(titles).toStrictEqual([]);
  // The type is free again; an opening made for the next page in the reset's own commit stays open.
  await router.navigate({ href: "/auto" });
  await expect.poll(() => autoOpenings).toHaveLength(1);
  const [auto] = autoOpenings;
  await expect.poll(titles).toStrictEqual(["Edit Auto"]);
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit Auto", exact: true })
      .getByRole("button", { name: "Cancel", exact: true }),
  );
  expect(await auto).toStrictEqual({ reason: "closed", result: undefined });
});

it("retires pending and mounted openings when the provider unmounts", async () => {
  await renderApp();
  const mounted = track(openEdit({ name: "Mounted" }));
  await expect
    .element(page.getByRole("dialog", { name: "Edit Mounted", exact: true }))
    .toBeVisible();
  await expect.poll(titles).toStrictEqual(["Edit Mounted"]);
  const pending = track(openNote({ label: "Pending" }));
  await screen?.unmount();
  screen = undefined;
  await expect
    .poll(() => [mounted?.settled, pending?.settled])
    .toStrictEqual([
      { value: { reason: "interrupted", result: undefined } },
      { value: { reason: "interrupted", result: undefined } },
    ]);
  // Both types are free: without a provider, the next open fails instead of resolving null, and
  // that failure frees the type again.
  await expect(openEdit({ name: "Again" })).rejects.toThrow("mounted DialogProvider");
  await expect(openNote({ label: "Again" })).rejects.toThrow("mounted DialogProvider");
  await expect(openEdit({ name: "Once more" })).rejects.toThrow("mounted DialogProvider");
});

it("rejects a wrapper render failure after cleanup and frees its type", async () => {
  const reported = vi.spyOn(console, "error").mockImplementation(() => {});
  await renderApp();
  let failure: unknown;
  let retried: ReturnType<typeof track<DialogOpeningOutcome<undefined> | null>> | undefined;
  openBroken({}).catch((error: unknown) => {
    failure = error;
    // Opened as the rejection arrives: the type must already be free.
    retried = track(openBroken({}));
  });
  await expect.poll(() => failure).toBeInstanceOf(Error);
  expect(failure).toHaveProperty("message", "Broken wrapper");
  await expect.poll(() => retried?.settled).toHaveProperty("error.message", "Broken wrapper");
  expect(reported).toHaveBeenCalled();
  await expect.poll(titles).toStrictEqual([]);
});

it("keeps NiceModal ids and callbacks of one interaction away from every other", async () => {
  await renderApp();
  const first = track(openEdit({ name: "First" }));
  await expect.element(page.getByRole("dialog", { name: "Edit First", exact: true })).toBeVisible();
  const stale = currentEditor().modal;
  // Another type open at the same time closes on its own.
  const note = track(openNote({ label: "Other" }));
  await expect.poll(titles).toStrictEqual(["Edit First", "Note Other"]);
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Note Other", exact: true })
      .getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect
    .poll(() => note?.settled)
    .toStrictEqual({ value: { reason: "closed", result: undefined } });
  expect(first?.settled).toBeUndefined();
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit First", exact: true })
      .getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect
    .poll(() => first?.settled)
    .toStrictEqual({ value: { reason: "closed", result: undefined } });
  // The next interaction of the same type has its own id; the first one's late callbacks miss it.
  const second = track(openEdit({ name: "Second" }));
  await expect
    .element(page.getByRole("dialog", { name: "Edit Second", exact: true }))
    .toBeVisible();
  expect(currentEditor().modal.id).not.toBe(stale.id);
  stale.resolve("stale");
  void stale.hide();
  stale.remove();
  await expect.poll(titles).toStrictEqual(["Edit Second"]);
  expect(second?.settled).toBeUndefined();
  currentEditor().setResult("second");
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit Second", exact: true })
      .getByRole("button", { name: "Save", exact: true }),
  );
  await expect
    .poll(() => second?.settled)
    .toStrictEqual({ value: { reason: "closed", result: "second" } });
});

it("returns focus after a normal close but never reclaims it after a page change", async () => {
  const router = await renderApp();
  const trigger = button("Layout trigger");
  trigger.focus();
  const closed = track(openEdit({ name: "Focus" }));
  await expect.element(page.getByRole("dialog", { name: "Edit Focus", exact: true })).toBeVisible();
  await expect
    .poll(() => page.getByRole("dialog").element().contains(document.activeElement))
    .toBe(true);
  await userEvent.click(
    page
      .getByRole("dialog", { name: "Edit Focus", exact: true })
      .getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect.poll(() => closed?.settled).toBeDefined();
  await expect
    .element(page.getByRole("button", { name: "Layout trigger", exact: true }))
    .toHaveFocus();

  const interrupted = track(openEdit({ name: "Leaving" }));
  await expect
    .element(page.getByRole("dialog", { name: "Edit Leaving", exact: true }))
    .toBeVisible();
  await expect
    .poll(() => page.getByRole("dialog").element().contains(document.activeElement))
    .toBe(true);
  await router.navigate({ href: "/second" });
  await expect
    .poll(() => interrupted?.settled)
    .toStrictEqual({
      value: { reason: "interrupted", result: undefined },
    });
  // Base UI's final focus runs once the popup unmounts; check focus only after that.
  await expect.poll(titles).toStrictEqual([]);
  await expect.element(page.getByText("Page start", { exact: true })).toHaveFocus();
});
