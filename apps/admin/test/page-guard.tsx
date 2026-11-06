import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createMemoryHistory,
  createRoute,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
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
import type { PageGuardOwner } from "#/lib/types/page-guard.types.ts";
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
export const PATH = "/__editable-guards/a";
export const OTHER = "/__editable-guards/b";
export const INITIAL = `${PATH}?q=Original&page=2&foreign=kept#anchor`;
const DEFINITION = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true } },
  defaultSort: "name",
  defaultPageSize: 20,
});
type Input = z.output<typeof DEFINITION.offsetInput>;
type Page = z.output<typeof DEFINITION.offsetOutput>;
type Key = readonly ["guard-records", Input];
export const listRead: { hold: (() => Promise<void>) | undefined } = { hold: undefined };
// Only transport rows are fixtures; controller, normalization, cache and Router stay real.
function getListOptions(
  input: z.input<typeof DEFINITION.offsetInput>,
): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } {
  const normalized = DEFINITION.offsetInput.parse(input);
  return {
    queryKey: ["guard-records", normalized],
    staleTime: Infinity,
    queryFn: async () => {
      await listRead.hold?.();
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
export const cleanups: (() => void)[] = [];
let mounted: Awaited<ReturnType<typeof render>> | undefined;
const testPageUrl = window.location.href;

// Disposes the provider before history and restores the actual Browser Mode page address.
export async function resetHarness() {
  await mounted?.unmount();
  mounted = undefined;
  listRead.hold = undefined;
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  window.history.replaceState({}, "", testPageUrl);
  localStorage.clear();
  sessionStorage.clear();
}

// Read and operate the production provider's actual native confirmation.
export function openPrompts() {
  return [...document.querySelectorAll('[role="alertdialog"][data-open]')];
}
export function promptButton(accepted: boolean) {
  return page
    .getByRole("alertdialog")
    .getByRole("button", { name: accepted ? "Discard" : "Keep editing", exact: true })
    .element();
}
// Records each message the provider shows through the application's message viewport as it
// appears, so a message that has since timed out still counts.
export const GENERIC_ERROR = "Something went wrong. Please try again.";
export function recordMessages() {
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
  const fixtureRoute = createRoute({
    getParentRoute: () => app,
    path: "__editable-guards/$",
    staticData: { title: "navigation.systemGroup" },
    validateSearch: BINDING.searchSchema,
    shouldReload: true,
    loader: () => routeLoad.run(),
  });
  const originalAppComponent = app.options.component;
  const originalHead = routeTree.options.head;
  const originalShell = Object.getOwnPropertyDescriptor(routeTree.options, "shellComponent");
  Reflect.deleteProperty(routeTree.options, "shellComponent");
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
  app.addChildren([...Object.values(children), fixtureRoute]);
  cleanups.push(() => {
    app.addChildren(children);
    app.update({ component: originalAppComponent });
    routeTree.update({ head: originalHead });
    if (originalShell) {
      Object.defineProperty(routeTree.options, "shellComponent", originalShell);
    }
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
  return { router, queryClient, page: fixtureRoute, routeLoad, captured };
}

// Real business Forms give the registry native dirty/pending state and actual reset ownership.
function useDraftForm(name: string, write: () => Promise<void>) {
  const defaultValues: { name: string; amount: number | null } = { name, amount: 9 };
  return useTenonForm({ defaultValues, onSubmit: async () => write() });
}
type DraftForm = ReturnType<typeof useDraftForm>;
type CapturedOwner = { form: DraftForm; owner: PageGuardOwner; hasAnyDraft: () => boolean };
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
  const [owner] = useState<PageGuardOwner>(() => ({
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
        aria-label={name}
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
export async function renderOwners(browserHistory = false, withTabMenu = false) {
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
  // Render inside the Browser Mode page; the production document shell is disabled above.
  tabs.page.update({ component: Content });

  mounted = await render(<RouterProvider router={tabs.router} />);

  await expect.poll(() => captured.size).toBe(3);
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
    await userEvent.fill(page.getByRole("textbox", { name, exact: true }), `${name} draft`);
  }
  async function decide(accepted: boolean) {
    await expect.poll(() => openPrompts()).toHaveLength(1);
    await userEvent.click(
      page
        .getByRole("alertdialog")
        .getByRole("button", { name: accepted ? "Discard" : "Keep editing", exact: true }),
    );
    await expect.poll(() => openPrompts()).toHaveLength(0);
  }
  return {
    ...tabs,
    unmount: () => mounted?.unmount(),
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
      visibility.setState({ hasSecond: false });
    },
    async addSecond() {
      visibility.setState({ hasSecond: true });
    },
  };
}
