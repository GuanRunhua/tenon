// @vitest-environment jsdom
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
import { act, StrictMode, useEffect, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { TenonDrawerForm } from "#/components/tenon/tenon-drawer-form/tenon-drawer-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";

import { createDialogOpener } from "./dialog-opener.factory.tsx";
import type { DialogOpenerProps, DialogOpeningOutcome } from "./dialog-opener.factory.tsx";

let root: ReturnType<typeof createRoot> | undefined;
// The business wrapper's latest setResult and NiceModal handler, and which interactions mounted it.
let editor: { setResult: (result: string) => void; modal: NiceModalHandler } | undefined;
const mountedEditors = new Set<string>();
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

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  editor = undefined;
  mountedEditors.clear();
  autoOpenings.length = 0;
  Reflect.deleteProperty(Element.prototype, "getAnimations");
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mountApp() {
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={createI18n()}>
          <QueryClientProvider client={new QueryClient()}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </I18nextProvider>
      </StrictMode>,
    ),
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
  return [...document.querySelectorAll("[role=dialog]")].map(
    (popup) => popup.querySelector("h2")?.textContent,
  );
}
async function click(title: string, label: string) {
  const popup = [...document.querySelectorAll("[role=dialog]")].find(
    (element) => element.querySelector("h2")?.textContent === title,
  );
  const target = [...(popup?.querySelectorAll("button") ?? [])].find(
    (item) => item.textContent === label,
  );
  if (!target) {
    throw new Error(`Missing ${label} in ${title}`);
  }
  await act(async () => target.click());
}
function button(label: string) {
  const target = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label,
  );
  if (!target) {
    throw new Error(`Missing button ${label}`);
  }
  return target;
}
async function frames() {
  await act(
    async () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}
// Holds every popup's exit animation until the returned exit resolves.
function holdExits() {
  const exit = Promise.withResolvers<void>();
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [{ finished: exit.promise }],
  });
  return exit;
}

it("takes the wrapper's own props and resolves the result type its setResult records", () => {
  // setResult comes from the opener, not the caller.
  expectTypeOf(openEdit).parameter(0).toEqualTypeOf<{ name: string }>();
  expectTypeOf(openEdit).returns.resolves.toEqualTypeOf<DialogOpeningOutcome<string> | null>();
  expectTypeOf(openNote).returns.resolves.toEqualTypeOf<DialogOpeningOutcome<number> | null>();
  expectTypeOf(openBroken).returns.resolves.toEqualTypeOf<DialogOpeningOutcome<undefined> | null>();
});

it("resolves null for a busy dialog type without queueing or replacing its arguments", async () => {
  await mountApp();
  let first: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  let second: Promise<DialogOpeningOutcome<string> | null> | undefined;
  await act(async () => {
    first = track(openEdit({ name: "First" }));
    second = openEdit({ name: "Second" });
  });
  expect(await second).toBeNull();
  expect(titles()).toStrictEqual(["Edit First"]);
  await click("Edit First", "Cancel");
  await vi.waitFor(() =>
    expect(first?.settled).toStrictEqual({ value: { reason: "closed", result: undefined } }),
  );
  await frames();
  expect(titles()).toStrictEqual([]);
  expect([...mountedEditors]).toStrictEqual(["First"]);
});

it("holds the opening through StrictMode's effect rehearsal", async () => {
  await mountApp();
  let opening: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  await act(async () => {
    opening = track(openEdit({ name: "Strict" }));
  });
  await frames();
  expect(opening?.settled).toBeUndefined();
  expect(await openEdit({ name: "Other" })).toBeNull();
  expect(titles()).toStrictEqual(["Edit Strict"]);
  await click("Edit Strict", "Cancel");
  await vi.waitFor(() =>
    expect(opening?.settled).toStrictEqual({ value: { reason: "closed", result: undefined } }),
  );
});

it("settles only after disposal, with the first ending and the last result set before it", async () => {
  const exit = holdExits();
  await mountApp();
  let atSettle: { popups: number; editor: boolean } | undefined;
  let opening: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  await act(async () => {
    const outcome = openEdit({ name: "First" });
    opening = track(outcome);
    void outcome.then(() => {
      atSettle = {
        popups: document.querySelectorAll("[role=dialog]").length,
        editor: document.querySelector('input[name="name"]') !== null,
      };
    });
  });
  currentEditor().setResult("one");
  currentEditor().setResult("two");
  await click("Edit First", "Save");
  await frames();
  // Closed by the completed save; its exit is still running, so the type stays busy.
  expect(opening?.settled).toBeUndefined();
  currentEditor().setResult("late");
  expect(await openEdit({ name: "Again" })).toBeNull();
  await act(async () => {
    exit.resolve();
  });
  await frames();
  await vi.waitFor(() =>
    expect(opening?.settled).toStrictEqual({ value: { reason: "closed", result: "two" } }),
  );
  expect(atSettle).toStrictEqual({ popups: 0, editor: false });
});

it("keeps a closed ending when a page change cuts its exit short", async () => {
  const exit = holdExits();
  const router = await mountApp();
  let opening: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  await act(async () => {
    opening = track(openEdit({ name: "First" }));
  });
  currentEditor().setResult("saved");
  await click("Edit First", "Save");
  await frames();
  expect(opening?.settled).toBeUndefined();
  await act(async () => {
    await router.navigate({ href: "/second" });
  });
  await vi.waitFor(() =>
    expect(opening?.settled).toStrictEqual({ value: { reason: "closed", result: "saved" } }),
  );
  exit.resolve();
});

it("ends an opening a page change drops before mount as interrupted, but keeps one opened for the new page", async () => {
  const router = await mountApp();
  let dropped: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  await act(async () => {
    dropped = track(openEdit({ name: "Dropped" }));
    await router.navigate({ href: "/second" });
  });
  await vi.waitFor(() =>
    expect(dropped?.settled).toStrictEqual({ value: { reason: "interrupted", result: undefined } }),
  );
  expect([...mountedEditors]).toStrictEqual([]);
  expect(titles()).toStrictEqual([]);
  // The type is free again; an opening made for the next page in the reset's own commit stays open.
  await act(async () => {
    await router.navigate({ href: "/auto" });
  });
  await frames();
  expect(autoOpenings).toHaveLength(1);
  const [auto] = autoOpenings;
  expect(titles()).toStrictEqual(["Edit Auto"]);
  await click("Edit Auto", "Cancel");
  expect(await auto).toStrictEqual({ reason: "closed", result: undefined });
});

it("retires pending and mounted openings when the provider unmounts", async () => {
  await mountApp();
  let mounted: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  let pending: ReturnType<typeof track<DialogOpeningOutcome<number> | null>> | undefined;
  await act(async () => {
    mounted = track(openEdit({ name: "Mounted" }));
  });
  expect(titles()).toStrictEqual(["Edit Mounted"]);
  await act(async () => {
    pending = track(openNote({ label: "Pending" }));
    root?.unmount();
  });
  root = undefined;
  await vi.waitFor(() => {
    expect(mounted?.settled).toStrictEqual({ value: { reason: "interrupted", result: undefined } });
    expect(pending?.settled).toStrictEqual({
      value: { reason: "interrupted", result: undefined },
    });
  });
  // Both types are free: without a provider, the next open fails instead of resolving null, and
  // that failure frees the type again.
  await expect(openEdit({ name: "Again" })).rejects.toThrow("mounted DialogProvider");
  await expect(openNote({ label: "Again" })).rejects.toThrow("mounted DialogProvider");
  await expect(openEdit({ name: "Once more" })).rejects.toThrow("mounted DialogProvider");
});

it("rejects a wrapper render failure after cleanup and frees its type", async () => {
  const reported = vi.spyOn(console, "error").mockImplementation(() => {});
  await mountApp();
  let failure: unknown;
  let retried: ReturnType<typeof track<DialogOpeningOutcome<undefined> | null>> | undefined;
  await act(async () => {
    openBroken({}).catch((error: unknown) => {
      failure = error;
      // Opened as the rejection arrives: the type must already be free.
      retried = track(openBroken({}));
    });
  });
  await vi.waitFor(() => expect(failure).toBeInstanceOf(Error));
  expect(failure).toHaveProperty("message", "Broken wrapper");
  await vi.waitFor(() =>
    expect(retried?.settled).toHaveProperty("error.message", "Broken wrapper"),
  );
  expect(reported).toHaveBeenCalled();
  expect(titles()).toStrictEqual([]);
});

it("keeps NiceModal ids and callbacks of one interaction away from every other", async () => {
  await mountApp();
  let first: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  let note: ReturnType<typeof track<DialogOpeningOutcome<number> | null>> | undefined;
  await act(async () => {
    first = track(openEdit({ name: "First" }));
  });
  const stale = currentEditor().modal;
  // Another type open at the same time closes on its own.
  await act(async () => {
    note = track(openNote({ label: "Other" }));
  });
  expect(titles()).toStrictEqual(["Edit First", "Note Other"]);
  await click("Note Other", "Cancel");
  await vi.waitFor(() =>
    expect(note?.settled).toStrictEqual({ value: { reason: "closed", result: undefined } }),
  );
  expect(first?.settled).toBeUndefined();
  await click("Edit First", "Cancel");
  await vi.waitFor(() =>
    expect(first?.settled).toStrictEqual({ value: { reason: "closed", result: undefined } }),
  );
  // The next interaction of the same type has its own id; the first one's late callbacks miss it.
  let second: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  await act(async () => {
    second = track(openEdit({ name: "Second" }));
  });
  expect(currentEditor().modal.id).not.toBe(stale.id);
  await act(async () => {
    stale.resolve("stale");
    void stale.hide();
    stale.remove();
  });
  await frames();
  expect(titles()).toStrictEqual(["Edit Second"]);
  expect(second?.settled).toBeUndefined();
  currentEditor().setResult("second");
  await click("Edit Second", "Save");
  await vi.waitFor(() =>
    expect(second?.settled).toStrictEqual({ value: { reason: "closed", result: "second" } }),
  );
});

it("returns focus after a normal close but never reclaims it after a page change", async () => {
  const router = await mountApp();
  const trigger = button("Layout trigger");
  trigger.focus();
  let closed: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  await act(async () => {
    closed = track(openEdit({ name: "Focus" }));
  });
  await vi.waitFor(() =>
    expect(document.querySelector("[role=dialog]")?.contains(document.activeElement)).toBe(true),
  );
  await click("Edit Focus", "Cancel");
  await vi.waitFor(() => expect(closed?.settled).toBeDefined());
  await frames();
  expect(document.activeElement).toBe(trigger);

  let interrupted: ReturnType<typeof track<DialogOpeningOutcome<string> | null>> | undefined;
  await act(async () => {
    interrupted = track(openEdit({ name: "Leaving" }));
  });
  await vi.waitFor(() =>
    expect(document.querySelector("[role=dialog]")?.contains(document.activeElement)).toBe(true),
  );
  await act(async () => {
    await router.navigate({ href: "/second" });
  });
  await vi.waitFor(() =>
    expect(interrupted?.settled).toStrictEqual({
      value: { reason: "interrupted", result: undefined },
    }),
  );
  await frames();
  expect(document.activeElement?.textContent).toBe("Page start");
});
