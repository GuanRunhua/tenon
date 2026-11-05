// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createMemoryHistory,
  createRoute,
  Outlet,
  redirect,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { createStore, useStore } from "zustand";

import { MessageViewport } from "#/components/layout/message-viewport/message-viewport.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { TabMenu } from "#/components/layout/tab-bar/tab-menu.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import {
  TENON_FORM_IDLE_STEP,
  TenonFormStepContext,
  useTenonFormScope,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { ContextMenu, ContextMenuTrigger } from "#/components/ui/context-menu.tsx";
import { usePageGuardOwner, usePageGuardScope } from "#/hooks/use-page-guard.ts";
import { usePageTabViews, usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { PageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { PageGuardOwner as GuardOwner } from "#/lib/types/page-guard.types.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  email: "guard@example.test",
  name: "Guard",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  preferences: preferencesSchema.parse({}),
  locale: "en",
  permissions: [],
};
const PATH = "/__editable-guards/a";
const OTHER = "/__editable-guards/b";
const INITIAL = `${PATH}?q=Original&page=2&foreign=kept#anchor`;
const DEFINITION = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true } },
  defaultSort: "name",
  defaultPageSize: 20,
});
type Input = z.output<typeof DEFINITION.offsetInput>;
type Page = z.output<typeof DEFINITION.offsetOutput>;
type Key = readonly ["guard-records", Input];
let holdListRead: (() => Promise<void>) | undefined;
// Only transport rows are fixtures; controller, normalization, cache and Router stay real.
function getListOptions(
  input: z.input<typeof DEFINITION.offsetInput>,
): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } {
  const normalized = DEFINITION.offsetInput.parse(input);
  return {
    queryKey: ["guard-records", normalized],
    staleTime: Infinity,
    queryFn: async () => {
      await holdListRead?.();
      return {
        items: [],
        pagination: {
          page: normalized.page,
          pageSize: normalized.pageSize,
          total: 100,
          pageCount: 5,
          hasNextPage: true,
          hasPreviousPage: normalized.page > 1,
        },
      };
    },
  };
}
const BINDING = defineTableConfig(DEFINITION, { queryOptions: getListOptions });
const cleanups: (() => void)[] = [];
let root: Root | undefined;

beforeEach(() => {
  holdListRead = undefined;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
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
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// Read and operate the production provider's actual native confirmation.
function openPrompts() {
  return [...document.querySelectorAll('[role="alertdialog"][data-open]')];
}
function promptButton(accepted: boolean) {
  const dialog = openPrompts()[0];
  const button = [...(dialog?.querySelectorAll("button") ?? [])].find(
    (element) => element.textContent === (accepted ? "Discard" : "Keep editing"),
  );
  if (!button) {
    throw new Error("Expected shared discard confirmation");
  }
  return button;
}
// Records each message the provider shows through the application's message viewport as it
// appears, so a message that has since timed out still counts.
const GENERIC_ERROR = "Something went wrong. Please try again.";
function recordMessages() {
  const shown: (string | null)[] = [];
  const observer = new MutationObserver((records) => {
    for (const node of records.flatMap((record) => [...record.addedNodes])) {
      if (node instanceof Element && node.matches('[data-slot="message"]')) {
        shown.push(node.textContent);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  cleanups.push(() => observer.disconnect());
  return shown;
}

// Use the actual application Router and its cached account; add only eligible fixture leaves.
async function createTabs(browserHistory = false) {
  const app = Object.values(routeTree.children ?? {}).find((route) => route.options.id === "/_app");
  const children = app?.children;
  if (!app || !children) {
    throw new Error("Expected signed-in app route");
  }
  const routeLoad = { run: async () => {} };
  const page = createRoute({
    getParentRoute: () => app,
    path: "__editable-guards/$",
    staticData: { title: "navigation.systemGroup" },
    validateSearch: BINDING.searchSchema,
    shouldReload: true,
    loader: () => routeLoad.run(),
  });
  const originalAppComponent = app.options.component;
  const originalHead = routeTree.options.head;
  const captured: { scope?: PageGuardScope; store?: PageTabsStore } = {};
  function CaptureSession() {
    const scope = usePageGuardScope();
    const store = usePageTabsStore();
    useEffect(() => {
      captured.scope = scope;
      captured.store = store;
    }, [scope, store]);
    return <Outlet />;
  }
  app.update({
    component: () => (
      <PageTabsProvider>
        <CaptureSession />
      </PageTabsProvider>
    ),
  });
  // The document shell needs a valid fixture asset URL when Vite's CSS pipeline is absent.
  routeTree.update({ head: () => ({ links: [{ rel: "stylesheet", href: "/src/styles.css" }] }) });
  app.addChildren([...Object.values(children), page]);
  cleanups.push(() => {
    app.addChildren(children);
    app.update({ component: originalAppComponent });
    routeTree.update({ head: originalHead });
  });
  const router = getRouter();
  const { queryClient, i18n } = router.options.context;
  router.history.destroy();
  if (browserHistory) {
    window.history.replaceState({}, "", INITIAL);
  }
  const history = browserHistory
    ? createBrowserHistory({ window })
    : createMemoryHistory({ initialEntries: [INITIAL] });
  cleanups.push(() => history.destroy());
  router.update({
    context: router.options.context,
    history,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
    Wrap: ({ children: content }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          {content}
          <MessageViewport />
        </I18nextProvider>
      </QueryClientProvider>
    ),
  });
  setCachedAccount(queryClient, ACCOUNT);
  await router.load();
  cleanups.push(() => queryClient.clear());
  return { router, queryClient, page, routeLoad, captured };
}

// Real business Forms give the registry native dirty/pending state and actual reset ownership.
function useDraftForm(name: string, write: () => Promise<void>) {
  const defaultValues: { name: string; amount: number | null } = { name, amount: 9 };
  return useTenonForm({ defaultValues, onSubmit: async () => write() });
}
type DraftForm = ReturnType<typeof useDraftForm>;
type CapturedOwner = { form: DraftForm; owner: GuardOwner; hasAnyDraft: () => boolean };
function RegisterOwner({
  name,
  form,
  capture,
  interactionRevision,
}: {
  name: string;
  form: DraftForm;
  capture: Map<string, CapturedOwner>;
  interactionRevision: { current: number };
}) {
  const formScope = useTenonFormScope(form.store);
  const [session] = useState(() => ({}));
  const nativeRevision = useRef(0);
  useEffect(() => {
    let previous = form.state.values;
    const subscription = form.store.subscribe((state) => {
      if (state.values !== previous) {
        previous = state.values;
        nativeRevision.current++;
      }
    });
    return () => subscription.unsubscribe();
  }, [form]);
  const [owner] = useState<GuardOwner>(() => ({
    name,
    read: () => ({
      session,
      revision: nativeRevision.current,
      interactionRevision: interactionRevision.current,
      isDirty: !form.state.isDefaultValue || formScope.hasAnyDraft(),
      isPending: form.state.isSubmitting,
    }),
    discard: () => formScope.reset(),
  }));
  usePageGuardOwner(owner);
  useEffect(() => {
    capture.set(name, { form, owner, hasAnyDraft: formScope.hasAnyDraft });
    return () => {
      capture.delete(name);
    };
  }, [owner, name, form, capture, formScope]);
  return null;
}
function DraftOwner({
  name,
  scope,
  capture,
  write,
}: {
  name: string;
  scope: PageGuardScope;
  capture: Map<string, CapturedOwner>;
  write: () => Promise<void>;
}) {
  const form = useDraftForm(name, write);
  const { TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
  const interactionRevision = useRef(0);
  const sealed = useStore(scope.store, (state) => state.isSealed);
  // The existing workflow context disables controls; capture rejects stale semantic DOM events.
  const interaction = {
    ...TENON_FORM_IDLE_STEP,
    isLocked: sealed,
    canInteract: () => !scope.isSealed(),
  };
  return (
    <TenonFormStepContext value={interaction}>
      <TenonForm
        form={form}
        data-owner={name}
        onInputCapture={(event) => {
          if (scope.isSealed()) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          interactionRevision.current++;
        }}
        onSubmitCapture={(event) => {
          if (scope.isSealed()) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <fieldset disabled={sealed}>
          <TenonFormInput name="name" label={name} />
          {name === "table-a" && (
            <TenonFormNumberInput name="amount" label="Amount" allowNegative />
          )}
          <SemanticSave name={name} form={form} scope={scope} />
        </fieldset>
        <RegisterOwner
          name={name}
          form={form}
          capture={capture}
          interactionRevision={interactionRevision}
        />
      </TenonForm>
    </TenonFormStepContext>
  );
}
// The intended workflow Save entry invokes the real Form scope, never raw handleSubmit.
function SemanticSave({
  name,
  form,
  scope,
}: {
  name: string;
  form: DraftForm;
  scope: PageGuardScope;
}) {
  const nativeScope = useTenonFormScope(form.store);
  return (
    <button
      type="button"
      data-save={name}
      onClick={() => {
        if (!scope.isSealed()) {
          void nativeScope.submit();
        }
      }}
    >
      Save
    </button>
  );
}

async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}

// The actual tab menu keeps its native dismissal and return-focus owner beside the shared prompt.
function FixtureTabMenu({ onClosed }: { onClosed: () => void }) {
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  const tab = usePageTabViews().find((entry) => entry.path === PATH);
  if (!tab) {
    throw new Error("Expected real registered fixture tab");
  }
  return (
    <ContextMenu
      onOpenChangeComplete={(open) => {
        if (!open) {
          onClosed();
        }
      }}
    >
      <ContextMenuTrigger render={<div data-page-tab={PATH} data-present="true" />}>
        <button type="button" ref={setOpener} data-tab-activate="" className="page-tab-activate">
          Fixture tab
        </button>
      </ContextMenuTrigger>
      <TabMenu tab={tab} anchor={opener ?? undefined} opener={opener ?? undefined} />
    </ContextMenu>
  );
}

// A real matched fixture leaf supplies the route ownership required by useTableSearch.
async function mountOwners(browserHistory = false, withTabMenu = false) {
  const tabs = await createTabs(browserHistory);
  const captured = new Map<string, CapturedOwner>();
  const writes = new Map<string, PromiseWithResolvers<void>>();
  const tables = new Map<
    string,
    ReturnType<typeof useTableSearch<typeof BINDING.searchConfig, typeof BINDING.pagination, Key>>
  >();
  const visibility = createStore(() => ({ hasSecond: true }));
  const menuClosed = Promise.withResolvers<void>();
  // A refresh remounts the page, as the layout's keyed outlet does; count the page's mounts.
  let pageMounts = 0;
  function PageMount() {
    useLayoutEffect(() => {
      pageMounts++;
    }, []);
    return null;
  }
  function SearchOwner({ name, memory }: { name: string; memory: boolean }) {
    const table = useTableSearch(BINDING, { syncToUrl: !memory });
    useEffect(() => {
      tables.set(name, table);
    }, [name, table]);
    return null;
  }
  function Content() {
    const scope = usePageGuardScope();
    const store = usePageTabsStore();
    const hasSecond = useStore(visibility, (state) => state.hasSecond);
    const epoch = useStore(store, (state) => state.refreshEpoch);
    return (
      <>
        {withTabMenu && <FixtureTabMenu onClosed={() => menuClosed.resolve()} />}
        <div key={epoch}>
          <PageMount />
          <DraftOwner
            name="table-a"
            scope={scope}
            capture={captured}
            write={() => {
              const deferred = Promise.withResolvers<void>();
              writes.set("table-a", deferred);
              return deferred.promise;
            }}
          />
          {hasSecond && (
            <DraftOwner name="table-b" scope={scope} capture={captured} write={async () => {}} />
          )}
          <DraftOwner
            name="ordinary-form"
            scope={scope}
            capture={captured}
            write={async () => {}}
          />
          <SearchOwner name="url" memory={false} />
          <SearchOwner name="memory" memory />
        </div>
      </>
    );
  }
  // The real root route owns its document shell, as it does in the account-route regressions.
  root = createRoot(document);
  tabs.page.update({ component: Content });
  await act(async () => {
    root?.render(<RouterProvider router={tabs.router} />);
  });
  await settle(() => expect(captured.size).toBe(3));
  const { scope, store } = tabs.captured;
  if (!scope || !store) {
    throw new Error("Expected real page protection and tabs provider");
  }
  function owner(name: string) {
    const result = captured.get(name);
    if (!result) {
      throw new Error(`Missing ${name}`);
    }
    return result;
  }
  function table(name: string) {
    const result = tables.get(name);
    if (!result) {
      throw new Error(`Missing table ${name}`);
    }
    return result;
  }
  async function edit(name: string) {
    await act(async () => owner(name).form.setFieldValue("name", `${name} draft`));
  }
  async function decide(accepted: boolean) {
    await settle(() => expect(openPrompts()).toHaveLength(1));
    await act(async () => promptButton(accepted).click());
  }
  return {
    ...tabs,
    store,
    scope,
    captured,
    writes,
    owner,
    table,
    edit,
    decide,
    menuClosed: menuClosed.promise,
    pageMounts: () => pageMounts,
    async removeSecond() {
      await act(async () => visibility.setState({ hasSecond: false }));
    },
    async addSecond() {
      await act(async () => visibility.setState({ hasSecond: true }));
    },
  };
}

it("keeps all three native drafts and the applied URL when the aggregate Router decision declines", async () => {
  const fixture = await mountOwners();
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    await fixture.edit(name);
  }
  void fixture.table("url").setSearch({ q: "Changed" });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await settle(() => expect(document.activeElement).toBe(promptButton(false)));
  await fixture.decide(false);
  await settle(() => expect(fixture.router.history.location.href).toBe(INITIAL));
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    expect(fixture.owner(name).form.state.values.name).toBe(`${name} draft`);
  }
});

it("focuses Keep editing before the native shared prompt hides its focused outside opener", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const opener = document.querySelector('button[data-save="table-a"]');
  if (!(opener instanceof HTMLButtonElement)) {
    throw new Error("Expected the actual outside workflow opener");
  }
  await act(async () => opener.focus());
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
    await act(async () => {
      refreshing = fixture.store.getState().refreshTab(PATH);
    });
    await settle(() => expect(openPrompts()).toHaveLength(1));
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
  const fixture = await mountOwners(false, true);
  await fixture.edit("table-a");
  const opener = document.querySelector("[data-tab-activate]");
  if (!(opener instanceof HTMLButtonElement)) {
    throw new Error("Expected actual native menu opener");
  }
  await act(async () => {
    opener.focus();
    opener.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: 5,
        clientY: 5,
      }),
    );
  });
  await settle(() => expect(document.querySelector('[role="menu"][data-open]')).not.toBeNull());
  const refresh = [...document.querySelectorAll('[role="menuitem"]')].find(
    (element) => element.textContent === "Refresh",
  );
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
    await act(async () => {
      refresh.focus();
      refresh.click();
    });
    await fixture.menuClosed;
    await settle(() => expect(document.querySelector('[role="menu"]')).toBeNull());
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
  const fixture = await mountOwners(false, true);
  // A live draft on the shown tab, as a retainable protected form reports one under the tab bar
  // that holds the actual menu.
  const unregisterTabBar = fixture.store.getState().registerTabBar();
  const seeded = fixture.store.getState().registerDraftForm("seeded");
  await act(async () => seeded?.setLive(true));
  const opener = document.querySelector("[data-tab-activate]");
  if (!(opener instanceof HTMLButtonElement)) {
    throw new Error("Expected actual native menu opener");
  }
  await act(async () => {
    opener.focus();
    opener.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }),
    );
  });
  await settle(() => expect(document.querySelector('[role="menu"][data-open]')).not.toBeNull());
  const close = [...document.querySelectorAll('[role="menuitem"]')].find(
    (element) => element.textContent === "Close",
  );
  if (!(close instanceof HTMLElement)) {
    throw new Error("Expected native tab Close item");
  }
  const stolenWhilePromptOpen: Element[] = [];
  function recordFocus(event: FocusEvent) {
    if (event.target instanceof Element && event.target === opener && openPrompts().length > 0) {
      stolenWhilePromptOpen.push(event.target);
    }
  }
  function cancel() {
    return [...(openPrompts()[0]?.querySelectorAll("button") ?? [])].find(
      (element) => element.textContent === "Cancel",
    );
  }
  document.addEventListener("focusin", recordFocus);
  try {
    await act(async () => {
      close.focus();
      close.click();
    });
    await fixture.menuClosed;
    await settle(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    expect(openPrompts()).toHaveLength(1);
    expect(openPrompts()[0]?.querySelector("h2")?.textContent).toBe("Close “System”?");
    expect(stolenWhilePromptOpen).toStrictEqual([]);
    expect(document.activeElement).toBe(cancel());
  } finally {
    document.removeEventListener("focusin", recordFocus);
    await act(async () => cancel()?.click());
    seeded?.unregister();
    unregisterTabBar();
  }
  // Cancel keeps the tab: the page stays shown at its URL with its tab's menu opener.
  expect(fixture.router.history.location.href).toBe(INITIAL);
  expect(opener.isConnected).toBe(true);
});

it("commits all three native resets only after Router accepts, once, while retaining foreign query/hash", async () => {
  const fixture = await mountOwners();
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    await fixture.edit(name);
  }
  void fixture.table("url").setSearch({ q: "Changed" });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  await fixture.decide(true);
  await settle(() => expect(fixture.router.state.location.search.q).toBe("Changed"));
  expect(
    new URL(fixture.router.history.location.href, "http://localhost").searchParams.get("foreign"),
  ).toBe("kept");
  expect(fixture.router.state.location.hash).toBe("anchor");
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    expect(fixture.owner(name).form.state.values.name).toBe(name);
  }
});

it("protects a callback-owned local transition and only discards the chosen native table", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  await fixture.edit("table-b");
  let applications = 0;
  const seals: boolean[] = [];
  const apply = () => {
    applications++;
    seals.push(fixture.scope.isSealed());
  };
  let local: Promise<boolean> | undefined;
  await act(async () => {
    local = fixture.scope.runLocal(fixture.owner("table-a").owner, apply);
  });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(false);
  expect(await local).toBe(false);
  expect(applications).toBe(0);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  expect(fixture.owner("table-b").form.state.values.name).toBe("table-b draft");
  expect(fixture.table("memory").search.q).toBeUndefined();
  let next: Promise<boolean> | undefined;
  await act(async () => {
    next = fixture.scope.runLocal(fixture.owner("table-a").owner, apply);
  });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  expect(await next).toBe(true);
  expect(applications).toBe(1);
  expect(seals).toStrictEqual([true]);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a");
  expect(fixture.owner("table-b").form.state.values.name).toBe("table-b draft");
  expect(fixture.router.history.location.href).toBe(INITIAL);
});

it("blocks application navigation and PageTabs refresh while an actual native submit is pending", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  let submitting: Promise<void> | undefined;
  await act(async () => {
    submitting = fixture.owner("table-a").form.handleSubmit();
  });
  await settle(() => expect(fixture.owner("table-a").form.state.isSubmitting).toBe(true));
  void fixture.router.navigate({ href: OTHER });
  await act(async () => fixture.store.getState().refreshTab(PATH));
  expect(openPrompts()).toHaveLength(0);
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.router.history.location.href).toBe(INITIAL);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected pending write");
  }
  await act(async () => {
    write.resolve();
    await submitting;
  });
  expect(fixture.owner("table-a").form.state.isSubmitting).toBe(false);
});

it("runs aggregate PageTabs preflight before the legacy prepare slot and remounts only after acceptance", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  await fixture.edit("ordinary-form");
  const legacy = vi.fn<() => Promise<boolean>>(async () => true);
  const unregister = fixture.store.getState().registerBeforeRefresh(legacy);
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(false);
  await refreshing;
  expect(legacy).not.toHaveBeenCalled();
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  const accepted = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await act(async () => accepted);
  expect(legacy).toHaveBeenCalledOnce();
  expect(fixture.pageMounts()).toBe(2);
  await settle(() => expect(fixture.owner("table-a").form.state.values.name).toBe("table-a"));
  unregister();
});

it("retires only the removed owner's waiting request and ignores its late confirmation", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  await fixture.edit("table-b");
  await fixture.edit("ordinary-form");
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.removeSecond();
  await refreshing;
  expect(openPrompts()).toHaveLength(0);
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  const next = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(false);
  await next;
  expect(fixture.owner("ordinary-form").form.state.values.name).toBe("ordinary-form draft");
});

it("rejects an approval after a native owner starts saving while the confirmation is open", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  let submitting: Promise<void> | undefined;
  await act(async () => {
    submitting = fixture.owner("table-a").form.handleSubmit();
  });
  await settle(() => expect(fixture.owner("table-a").form.state.isSubmitting).toBe(true));
  await fixture.decide(true);
  await refreshing;
  expect(fixture.pageMounts()).toBe(1);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected pending write");
  }
  await act(async () => {
    write.resolve();
    await submitting;
  });
});

it("keeps every draft if a cooperative async policy declines after shared approval", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  await fixture.edit("ordinary-form");
  const unregister = fixture.scope.registerPolicy(async () => false);
  cleanups.push(unregister);
  void fixture.table("url").setSearch({ q: "Later-blocked" });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await settle(() => expect(fixture.router.history.location.href).toBe(INITIAL));
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  expect(fixture.owner("ordinary-form").form.state.values.name).toBe("ordinary-form draft");
  await act(async () => fixture.router.invalidate({ sync: true }));
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  expect(fixture.owner("ordinary-form").form.state.values.name).toBe("ordinary-form draft");
});

it("uses the installed native browser-history unload handler only for live dirty or pending owners", async () => {
  const fixture = await mountOwners(true);
  function isUnloadPrevented() {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  expect(isUnloadPrevented()).toBe(false);
  await fixture.edit("table-a");
  expect(isUnloadPrevented()).toBe(true);
  await act(async () => fixture.owner("table-a").form.setFieldValue("name", "table-a"));
  expect(isUnloadPrevented()).toBe(false);
  let submitting: Promise<void> | undefined;
  await act(async () => {
    submitting = fixture.owner("table-a").form.handleSubmit();
  });
  await settle(() => expect(fixture.owner("table-a").form.state.isSubmitting).toBe(true));
  expect(isUnloadPrevented()).toBe(true);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected native write");
  }
  await act(async () => {
    write.resolve();
    await submitting;
  });
  expect(isUnloadPrevented()).toBe(false);
  await fixture.edit("ordinary-form");
  expect(isUnloadPrevented()).toBe(true);
  await act(async () => root?.unmount());
  root = undefined;
  expect(fixture.scope.hasProtection()).toBe(false);
  expect(isUnloadPrevented()).toBe(false);
});

it("retires a waiting real Router approval when only an actual NumberInput raw draft changes", async () => {
  const fixture = await mountOwners();
  const amount = document.querySelector('input[name="amount"]');
  if (!(amount instanceof HTMLInputElement)) {
    throw new Error("Expected actual mounted NumberInput");
  }
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Native input value setter missing");
  }
  // This is the same real-input path used by the NumberInput component's own regression tests.
  async function typeRaw(value: string) {
    await act(async () => {
      if (!(amount instanceof HTMLInputElement)) {
        throw new Error("NumberInput disappeared");
      }
      amount.focus();
      descriptor?.set?.call(amount, value);
      amount.setSelectionRange(value.length, value.length);
      amount.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  const owner = fixture.owner("table-a");
  // A real dirty name keeps the owner's dirty predicate true across raw-only number changes.
  await fixture.edit("table-a");
  const entered = Promise.withResolvers<void>();
  const decision = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.scope.registerPolicy(async () => {
      entered.resolve();
      return decision.promise;
    }),
  );
  await act(async () => {
    void fixture.table("url").setSearch({ q: "Must-not-commit" });
  });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await entered.promise;
  expect(openPrompts()).toHaveLength(0);
  const policyEntry = owner.owner.read();
  const canonical = owner.form.state.values;
  try {
    // Start unfinished input after confirmation: native NumberInput blur clears a prior draft.
    await typeRaw("-");
    const first = owner.owner.read();
    expect(amount.value).toBe("-");
    expect(canonical.amount).toBe(9);
    expect(owner.form.state.values).toBe(canonical);
    expect(first.revision).toBe(policyEntry.revision);
    expect(first.isDirty).toBe(policyEntry.isDirty);
    expect(first.interactionRevision).toBeGreaterThan(policyEntry.interactionRevision);
    await typeRaw("-.");
    const second = owner.owner.read();
    expect(amount.value).toBe("-.");
    expect(owner.form.state.values).toBe(canonical);
    expect(owner.form.state.values.amount).toBe(9);
    // Counterfactual: neither native model revision nor the dirty flag distinguishes these inputs.
    expect(second.revision).toBe(policyEntry.revision);
    expect(second.revision).toBe(first.revision);
    expect(second.isDirty).toBe(policyEntry.isDirty);
    expect(second.isDirty).toBe(first.isDirty);
    expect(second.interactionRevision).toBeGreaterThan(first.interactionRevision);
  } finally {
    await act(async () => decision.resolve(true));
  }
  await settle(() => expect(fixture.router.history.location.href).toBe(INITIAL));
  expect(fixture.scope.isSealed()).toBe(false);
  expect(amount.value).toBe("-.");
  expect(owner.form.state.values).toBe(canonical);
  expect(fixture.pageMounts()).toBe(1);
});

it.each(["legacy preparation", "route invalidation"])(
  "rechecks every refresh approval after asynchronous %s before remount",
  async (stage) => {
    const fixture = await mountOwners();
    await fixture.edit("table-a");
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const delay = async () => {
      entered.resolve();
      await release.promise;
    };
    const invalidate = vi.spyOn(fixture.router, "invalidate");
    if (stage === "legacy preparation") {
      cleanups.push(
        fixture.store.getState().registerBeforeRefresh(async () => {
          await delay();
          return true;
        }),
      );
    } else {
      fixture.routeLoad.run = delay;
    }
    const refreshing = fixture.store.getState().refreshTab(PATH);
    await settle(() => expect(openPrompts()).toHaveLength(1));
    await fixture.decide(true);
    await entered.promise;
    await act(async () =>
      fixture.owner("ordinary-form").form.setFieldValue("name", "Newer ordinary draft"),
    );
    await act(async () => {
      release.resolve();
      await refreshing;
    });
    expect(fixture.pageMounts()).toBe(1);
    expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
    expect(fixture.owner("ordinary-form").form.state.values.name).toBe("Newer ordinary draft");
    expect(invalidate).toHaveBeenCalledTimes(stage === "legacy preparation" ? 0 : 1);
  },
);

it("cooperative async policy revalidates changed and pending owners before its sole blocker accepts", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const laterEntered = Promise.withResolvers<void>();
  const laterDecision = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.scope.registerPolicy(async () => {
      laterEntered.resolve();
      return laterDecision.promise;
    }),
  );
  void fixture.table("url").setSearch({ q: "Must-remain-original" });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await laterEntered.promise;
  await act(async () =>
    fixture.owner("table-a").form.setFieldValue("name", "Draft after shared approval"),
  );
  const semanticSave = document.querySelector('button[data-save="table-a"]');
  if (!(semanticSave instanceof HTMLButtonElement)) {
    throw new Error("Expected actual semantic Save entry");
  }
  await act(async () => semanticSave.click());
  await settle(() => expect(fixture.owner("table-a").form.state.isSubmitting).toBe(true));
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected actual pending native submit");
  }
  try {
    await act(async () => {
      laterDecision.resolve(true);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    // Require the agreed protection; this remains a normal failing test if history already commits.
    expect(fixture.router.history.location.href).toBe(INITIAL);
    expect(fixture.owner("table-a").form.state.values.name).toBe("Draft after shared approval");
  } finally {
    await act(async () => write.resolve());
    await settle(() => expect(fixture.owner("table-a").form.state.isSubmitting).toBe(false));
  }
});

it("seals real controls and both native submit and semantic Save entries until accepted Router resolution", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const release = Promise.withResolvers<void>();
  let isLoaderEntered = false;
  fixture.routeLoad.run = async () => {
    isLoaderEntered = true;
    await release.promise;
  };
  let navigation: Promise<void> | undefined;
  await act(async () => {
    navigation = fixture.router.navigate({ href: OTHER });
  });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  // Do not await an async act scope while its accepted Router loader is deliberately suspended.
  act(() => promptButton(true).click());
  await settle(() => expect(isLoaderEntered).toBe(true));
  expect(fixture.scope.isSealed()).toBe(true);
  const formElement = document.querySelector('form[data-owner="table-a"]');
  const button = document.querySelector('button[data-save="table-a"]');
  const input = document.querySelector('form[data-owner="table-a"] input[name="name"]');
  if (
    !(formElement instanceof HTMLFormElement) ||
    !(button instanceof HTMLButtonElement) ||
    !(input instanceof HTMLInputElement)
  ) {
    throw new Error("Missing real sealed Form entries");
  }
  expect(input.matches(":disabled")).toBe(true);
  const before = fixture.owner("table-a").form.state.values;
  await act(async () => {
    button.click();
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    formElement.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    descriptor?.set?.call(input, "Stale sealed event");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(fixture.writes.has("table-a")).toBe(false);
  expect(fixture.owner("table-a").form.state.values).toBe(before);
  await act(async () => {
    release.resolve();
    await navigation;
  });
  await settle(() => expect(fixture.scope.isSealed()).toBe(false));
  const releasedSave = document.querySelector('button[data-save="table-a"]');
  if (!(releasedSave instanceof HTMLButtonElement)) {
    throw new Error("Missing remounted semantic Save");
  }
  await act(async () => releasedSave.click());
  await settle(() => expect(fixture.writes.has("table-a")).toBe(true));
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected semantic Form submission after release");
  }
  await act(async () => write.resolve());
  await settle(() => expect(fixture.owner("table-a").form.state.isSubmitting).toBe(false));
});

it("releases an accepted navigation seal when the actual Router follows a loader redirect", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const redirected = "/__editable-guards/c";
  let redirects = 1;
  // Router follows the redirect without blockers and resolves only under the redirected href.
  fixture.routeLoad.run = async () => {
    if (redirects > 0) {
      redirects--;
      throw redirect({ href: redirected });
    }
  };
  void fixture.router.navigate({ href: OTHER });
  await fixture.decide(true);
  await settle(() => expect(fixture.router.state.location.pathname).toBe(redirected));
  await settle(() => expect(fixture.scope.isSealed()).toBe(false));
  await act(async () => fixture.router.navigate({ href: PATH }));
  expect(fixture.router.state.location.pathname).toBe(PATH);
});

it("releases a refresh seal on actual legacy preparation cancellation without clearing native drafts", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.store.getState().registerBeforeRefresh(async () => {
      entered.resolve();
      return release.promise;
    }),
  );
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await entered.promise;
  expect(fixture.scope.isSealed()).toBe(true);
  await act(async () => {
    release.resolve(false);
    await refreshing;
  });
  expect(fixture.scope.isSealed()).toBe(false);
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
});

it("retires cooperative policies on owner cleanup and ignores their late acceptance", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-b");
  const entered = Promise.withResolvers<AbortSignal>();
  const decision = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.scope.registerPolicy(async (_target, signal) => {
      entered.resolve(signal);
      return decision.promise;
    }),
  );
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  const signal = await entered.promise;
  await fixture.removeSecond();
  await refreshing;
  expect(signal.aborted).toBe(true);
  expect(fixture.scope.isSealed()).toBe(false);
  await act(async () => decision.resolve(true));
  expect(fixture.pageMounts()).toBe(1);
});

it("reports a rejected async policy explicitly while preserving URL and drafts and retiring the decision", async () => {
  const fixture = await mountOwners();
  const messages = recordMessages();
  await fixture.edit("table-a");
  const failure = new Error("Policy unavailable");
  const unregister = fixture.scope.registerPolicy(async () => {
    throw failure;
  });
  cleanups.push(unregister);
  void fixture.table("url").setSearch({ q: "Rejected policy" });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await settle(() => expect(messages).toStrictEqual([GENERIC_ERROR]));
  expect(fixture.scope.isSealed()).toBe(false);
  expect(fixture.router.history.location.href).toBe(INITIAL);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  // The next decision retires the reported failure, so the same failure is reported again.
  void fixture.table("url").setSearch({ q: "Rejected again" });
  await fixture.decide(true);
  await settle(() => expect(messages).toStrictEqual([GENERIC_ERROR, GENERIC_ERROR]));
  unregister();
  const next = fixture.table("url").setSearch({ q: "Recovered" });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await next;
  expect(fixture.router.state.location.search.q).toBe("Recovered");
  expect(messages).toHaveLength(2);
});

it.each(["owner unregister", "owner register", "policy register", "policy unregister"])(
  "Q34 accepted seal survives %s through actual Router resolution",
  async (mutation) => {
    const fixture = await mountOwners();
    if (mutation === "owner register") {
      await fixture.removeSecond();
    }
    const unregisterPolicy =
      mutation === "policy unregister" ? fixture.scope.registerPolicy(async () => true) : undefined;
    await fixture.edit("table-a");
    const release = Promise.withResolvers<void>();
    let entered = false;
    fixture.routeLoad.run = async () => {
      entered = true;
      await release.promise;
    };
    let navigation: Promise<void> | undefined;
    await act(async () => {
      navigation = fixture.router.navigate({ href: OTHER });
    });
    await settle(() => expect(openPrompts()).toHaveLength(1));
    act(() => promptButton(true).click());
    await settle(() => expect(entered).toBe(true));
    try {
      expect(fixture.scope.isSealed()).toBe(true);
      if (mutation === "owner unregister") {
        await fixture.removeSecond();
      }
      if (mutation === "owner register") {
        await fixture.addSecond();
      }
      if (mutation === "policy register") {
        await act(async () => {
          cleanups.push(fixture.scope.registerPolicy(async () => true));
        });
      }
      if (mutation === "policy unregister") {
        await act(async () => unregisterPolicy?.());
      }
      expect(fixture.scope.isSealed()).toBe(true);
      const formElement = document.querySelector('form[data-owner="table-a"]');
      const input = document.querySelector('form[data-owner="table-a"] input[name="name"]');
      const save = document.querySelector('button[data-save="table-a"]');
      if (
        !(formElement instanceof HTMLFormElement) ||
        !(input instanceof HTMLInputElement) ||
        !(save instanceof HTMLButtonElement)
      ) {
        throw new Error("Missing surviving native Form");
      }
      expect(input.matches(":disabled")).toBe(true);
      const before = fixture.owner("table-a").form.state.values;
      await act(async () => {
        save.click();
        save.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        formElement.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        descriptor?.set?.call(input, "Forbidden pending edit");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(fixture.owner("table-a").form.state.values).toBe(before);
      expect(fixture.writes.has("table-a")).toBe(false);
    } finally {
      await act(async () => {
        release.resolve();
        await navigation;
      });
    }
    await settle(() => expect(fixture.scope.isSealed()).toBe(false));
  },
);

it("Q34 stale finish cannot release a newer accepted seal owned by actual native Forms", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const firstRequest = fixture.scope.prepare(fixture.owner("table-a").owner, { kind: "local" });
  await fixture.decide(true);
  const first = await firstRequest;
  if (!first) {
    throw new Error("Missing first native approval");
  }
  expect(fixture.scope.commit(first)).toBe(true);
  fixture.scope.finish(first);
  await fixture.edit("table-a");
  const secondRequest = fixture.scope.prepare(fixture.owner("table-a").owner, { kind: "local" });
  await fixture.decide(true);
  const second = await secondRequest;
  if (!second) {
    throw new Error("Missing newer native approval");
  }
  expect(fixture.scope.commit(second)).toBe(true);
  fixture.scope.finish(first);
  expect(fixture.scope.isSealed()).toBe(true);
  fixture.scope.retire();
  expect(fixture.scope.isSealed()).toBe(true);
  fixture.scope.finish(second);
  expect(fixture.scope.isSealed()).toBe(false);
});

it("Q34 actual page disposal releases only its accepted transition and late loader completion is harmless", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const release = Promise.withResolvers<void>();
  let entered = false;
  let completed = false;
  fixture.routeLoad.run = async () => {
    entered = true;
    await release.promise;
    completed = true;
  };
  void fixture.router.navigate({ href: OTHER });
  await settle(() => expect(openPrompts()).toHaveLength(1));
  act(() => promptButton(true).click());
  await settle(() => expect(entered).toBe(true));
  expect(fixture.scope.isSealed()).toBe(true);
  await act(async () => root?.unmount());
  root = undefined;
  expect(fixture.scope.isSealed()).toBe(false);
  expect(fixture.scope.hasProtection()).toBe(false);
  // No mounted Provider remains to acknowledge UI resolution; observe the real loader instead.
  await act(async () => release.resolve());
  await settle(() => expect(completed).toBe(true));
  expect(fixture.scope.isSealed()).toBe(false);
});

it("Q34 accepted refresh keeps its seal through remount owner cleanup until actual refetch finally releases", async () => {
  const fixture = await mountOwners();
  await fixture.edit("table-a");
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  holdListRead = async () => {
    entered.resolve();
    await release.promise;
  };
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await settle(() => expect(openPrompts()).toHaveLength(1));
  await fixture.decide(true);
  await entered.promise;
  try {
    expect(fixture.pageMounts()).toBe(2);
    expect(fixture.scope.isSealed()).toBe(true);
    await fixture.removeSecond();
    const unregister = fixture.scope.registerPolicy(async () => true);
    unregister();
    expect(fixture.scope.isSealed()).toBe(true);
  } finally {
    await act(async () => {
      release.resolve();
      await refreshing;
    });
    holdListRead = undefined;
  }
  expect(fixture.scope.isSealed()).toBe(false);
});
