// @vitest-environment jsdom
import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { act, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { createStore } from "zustand/vanilla";

import { PageGuardProvider } from "#/components/layout/page-guard-provider/page-guard-provider.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/constants/tenon-table.constants.ts";
import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import type { TenonTableSettings } from "#/components/tenon/tenon-table/types/tenon-table.types.ts";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  usePageGuardOwner,
  usePageGuardPolicy,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import { PageTabsContext } from "#/hooks/use-page-tabs.ts";
import {
  meQueryOptions,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type {
  PageGuardApproval,
  PageGuardScope,
} from "#/lib/factories/page-guard-scope.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { PageRefreshGuard } from "#/lib/types/page-guard.types.ts";
import type { PageTabsState } from "#/lib/types/tabs.types.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TenonCommunicationException, TenonRemoteException, TENON_ERRORS } from "@tenon/exceptions";

import { TenonEditableTable } from "./tenon-editable-table.tsx";

const CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    budget: z.number().nullable(),
    appointment: z.string(),
    enabled: z.boolean(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    budget: { valueType: VALUE_TYPES.NUMBER, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
  },
  defaultSort: "name",
});
type Row = z.output<typeof CONFIG.item>;
type Model = {
  name: string;
  budget: number | null;
  appointment: string;
  memo: string;
  localOnly: string;
};
type Page = z.output<typeof CONFIG.offsetOutput>;
type Input = z.output<typeof CONFIG.offsetInput>;
const A: Row = {
  id: "a",
  name: "Alpha",
  budget: 7,
  appointment: "2026-10-20T09:30",
  enabled: true,
};
const B: Row = { ...A, id: "b", name: "Bravo", budget: 9 };
const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  email: "editable@example.test",
  name: "Editor",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  preferences: preferencesSchema.parse({}),
  locale: "en",
  permissions: [],
};
const helper = createColumnHelper<typeof TENON_TABLE_FEATURES, Row>();
const COLUMNS = helper.columns([
  helper.accessor("name", { header: "Name" }),
  helper.accessor("budget", { header: "Budget" }),
  helper.accessor("appointment", { header: "Appointment" }),
  helper.display({ id: "memo", header: "Memo", cell: () => "Read only memo" }),
]);
let root: ReturnType<typeof createRoot> | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
let disposeRouter: (() => void) | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    window.setTimeout(() => {
      act(() => callback(performance.now()));
    }, 0),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  disposeRouter?.();
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function response(items: Row[] = [A, B], page = 1): Page {
  return {
    items,
    pagination: {
      page,
      pageSize: 20,
      total: 80,
      pageCount: 4,
      hasNextPage: page < 4,
      hasPreviousPage: page > 1,
    },
  };
}
// How long useDebouncedValue waits after typing stops before the keyword applies.
const KEYWORD_DEBOUNCE_MS = 300;
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
function button(text: string, parent: ParentNode = document) {
  const value = [...parent.querySelectorAll("button")].find(
    (element) => element.textContent === text || element.getAttribute("aria-label") === text,
  );
  if (!value) {
    throw new Error(`Missing button ${text}`);
  }
  return value;
}
function namedInput(name: string): HTMLInputElement {
  const label = [...document.querySelectorAll("label")].find((element) =>
    element.textContent?.trim().startsWith(name),
  );
  const element = label?.htmlFor ? document.getElementById(label.htmlFor) : undefined;
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype =
    element instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}
function editor() {
  const input = document.querySelector<HTMLInputElement>(
    '[data-slot="editable-table-field"] input',
  );
  if (!input) {
    throw new Error("Expected active row editor");
  }
  return input;
}
function editButton(id = "a", parent: ParentNode = document) {
  const value = [...parent.querySelectorAll<HTMLButtonElement>("[data-editable-row-id]")].find(
    (element) => element.dataset.editableRowId === id,
  );
  if (!value) {
    throw new Error(`Missing Edit for ${id}`);
  }
  return value;
}
function prompt() {
  return document.querySelector('[role="alertdialog"][data-open]');
}
async function decide(accept: boolean, phase = "shared confirmation") {
  await settle(() =>
    expect({ phase, isOpen: prompt() !== null }).toStrictEqual({ phase, isOpen: true }),
  );
  await act(async () => button(accept ? "Discard" : "Keep editing", prompt() ?? document).click());
}
type Mode = "confirm" | "complete" | "false" | "throw" | "report" | "unknown" | "post-ack";

// Ambient PageTabs state is seeded without adding a test prop to the actual shared bridge.
function tabsFixture() {
  const guards = new Set<PageRefreshGuard>();
  return createStore<PageTabsState>(() => ({
    tabs: [],
    titles: {},
    refreshEpoch: 0,
    isBusy: false,
    notice: undefined,
    error: undefined,
    draftPaths: [],
    prompt: undefined,
    answerPrompt() {},
    isConfirming: () => false,
    registerTabBar: () => () => {},
    hasTabBar: () => false,
    registerDraftForm: () => undefined,
    hasDrafts: () => false,
    getShownDraftState: () => ({ revision: 0, hasStoredDraft: false }),
    dropShownDrafts() {},
    getDeparture: () => ({ canRetain: false, isDiscardAccepted: false }),
    confirmSignOut: async () => true,
    openTab() {},
    async activateTab() {},
    async closeTabs() {},
    async refreshTab() {},
    registerBeforeRefresh: () => () => {},
    registerRefreshGuard(guard) {
      guards.add(guard);
      return () => {
        guards.delete(guard);
      };
    },
    moveTab() {},
    reorderTabs() {},
    reportTitle() {},
  }));
}
async function mount({
  memory = false,
  second = false,
  ordinary = false,
  hidden = false,
  toolbar = true,
  strict = false,
  initial = "/records",
  loadingDelayMs,
}: {
  memory?: boolean;
  second?: boolean;
  ordinary?: boolean;
  hidden?: boolean;
  toolbar?: boolean;
  strict?: boolean;
  initial?: string;
  loadingDelayMs?: number;
} = {}) {
  let mode: Mode = "complete";
  let writeWait: Promise<void> | undefined;
  let validationWait: Promise<unknown> | undefined;
  let loaderWait: Promise<void> | undefined;
  let permitted = true;
  let deleted = false;
  let prevention = false;
  let nextResponse: Page | undefined;
  let readFailure: Error | undefined;
  const writes = vi.fn<(id: string, value: Model) => void>();
  const request = vi.fn<(input: Input) => Promise<Page>>(async (input) => {
    if (readFailure) {
      throw readFailure;
    }
    return nextResponse ?? response([A, B], input.page);
  });
  const settingsChanged = vi.fn<(value: TenonTableSettings | null) => void>();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  setCachedAccount(queryClient, ACCOUNT);
  const binding = defineTableConfig(CONFIG, {
    queryOptions: (input) => {
      const normalized = CONFIG.offsetInput.parse(input);
      return {
        queryKey: ["editable-product", normalized],
        queryFn: () => request(normalized),
        placeholderData: keepPreviousData,
        staleTime: Infinity,
        retry: false,
      };
    },
  });
  type Controller = TableSearchController<typeof binding>;
  const controllers = new Map<string, Controller>();
  let refresh: (() => void) | undefined;
  let visibility: ((visible: boolean) => void) | undefined;
  let scope: PageGuardScope | undefined;
  let policy: (() => Promise<boolean>) | undefined;
  const tabs = tabsFixture();
  function OrdinaryForm() {
    const form = useTenonForm({
      defaultValues: { note: "Original" },
      onSubmitMeta: undefined,
      onSubmit: () => {},
    });
    const { TenonFormInput } = useTenonFormFields(form);
    const page = usePageGuardScope();
    const [owner] = useState(() => {
      let previous = form.store.get().values;
      let revision = 0;
      return {
        name: "Ordinary",
        read: () => {
          const native = form.store.get();
          if (native.values !== previous) {
            previous = native.values;
            revision++;
          }
          return {
            session: form.store,
            revision,
            interactionRevision: 0,
            isDirty: !native.isDefaultValue,
            isPending: native.isSubmitting,
          };
        },
        discard: () => form.reset(),
        affects: () => true,
      };
    });
    usePageGuardOwner(owner);
    useEffect(() => {
      scope = page;
    }, [page]);
    return (
      <TenonForm form={form}>
        <TenonFormInput name="note" label="Ordinary note" />
      </TenonForm>
    );
  }
  function List({ name }: { name: string }) {
    const table = useTableSearch(binding, { syncToUrl: !memory });
    const [, render] = useState(0);
    const [visible, setVisible] = useState(true);
    const [confirmation, setConfirmation] = useState<{ resolve: (accepted: boolean) => void }>();
    function settleBusiness(accepted: boolean) {
      confirmation?.resolve(accepted);
      setConfirmation(undefined);
    }
    const page = usePageGuardScope();
    useEffect(() => {
      controllers.set(name, table);
      scope = page;
      refresh = () => render((value) => value + 1);
      visibility = setVisible;
    }, [table, name, page]);
    return (
      <section aria-label={name}>
        {visible && (
          <TenonEditableTable
            table={table}
            columns={COLUMNS}
            label={name}
            height="auto"
            loadingDelayMs={loadingDelayMs}
            toolbar={toolbar ? { tools: { refresh: true } } : false}
            settings={{ value: hidden ? { hidden: ["budget"] } : null, onChange: settingsChanged }}
            editable={{
              getFormOptions: (record: Row) => ({
                defaultValues: {
                  name: record.name,
                  budget: record.budget,
                  appointment: record.appointment,
                  memo: "",
                  localOnly: "complete native model",
                },
                onSubmitMeta: undefined,
                errorFields: { EMAIL_TAKEN: "name" },
                validators: { onSubmitAsync: async () => await validationWait },
                onSubmit: async ({ value, meta }) => {
                  if (
                    mode === "confirm" &&
                    !(await new Promise<boolean>((resolve) => setConfirmation({ resolve })))
                  ) {
                    return false;
                  }
                  writes(record.id, value);
                  await writeWait;
                  if (mode === "false") {
                    return false;
                  }
                  if (mode === "throw") {
                    throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
                  }
                  if (mode === "report") {
                    meta.reportFailure(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
                  }
                  if (mode === "unknown") {
                    throw new TenonCommunicationException("network");
                  }
                  if (mode === "post-ack") {
                    await table.query.refetch();
                  }
                  return undefined;
                },
              }),
              columns: ({ form, editor: field }, record) => [
                field({
                  columnId: "name",
                  name: "name",
                  render: (name) => <form.Input name={name} label={`${record.id} Name`} />,
                }),
                field({
                  columnId: "budget",
                  name: "budget",
                  render: (name) => <form.NumberInput name={name} label={`${record.id} Budget`} />,
                }),
                field({
                  columnId: "appointment",
                  name: "appointment",
                  render: (name) => (
                    <form.DatePicker
                      name={name}
                      label={`${record.id} Appointment`}
                      showTime
                      valueType="string"
                      format="yyyy-MM-dd"
                    />
                  ),
                }),
                field({
                  columnId: "memo",
                  name: "memo",
                  render: (name) => <form.Textarea name={name} label={`${record.id} Memo`} />,
                }),
              ],
              getEditState: () => ({
                canEdit: permitted,
                isDeleted: deleted,
                submitDisabled: prevention,
                reason: permitted ? undefined : "Permission changed",
              }),
            }}
          />
        )}
        <AlertDialog
          open={confirmation !== undefined}
          onOpenChange={(open) => {
            if (!open) {
              settleBusiness(false);
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Business approval</AlertDialogTitle>
              <AlertDialogDescription>Confirm the current business write.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <Button onClick={() => settleBusiness(false)}>Stop business write</Button>
              <Button onClick={() => settleBusiness(true)}>Proceed business write</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    );
  }
  function Layout() {
    const [registered] = useState(() => async () => (await policy?.()) ?? true);
    usePageGuardPolicy(registered);
    return (
      <>
        <List name="First" />
        {second && <List name="Second" />}
        {ordinary && <OrdinaryForm />}
        <Outlet />
      </>
    );
  }
  const base = createRootRoute({
    component: () => (
      <PageTabsContext value={tabs}>
        <PageGuardProvider>
          <Outlet />
        </PageGuardProvider>
      </PageTabsContext>
    ),
  });
  const route = createRoute({
    getParentRoute: () => base,
    path: "records",
    validateSearch: binding.searchSchema,
    component: Layout,
    shouldReload: true,
    loader: async () => {
      await loaderWait;
    },
  });
  const other = createRoute({
    getParentRoute: () => base,
    path: "other",
    component: () => <p>Other page</p>,
    loader: async () => {
      await loaderWait;
    },
  });
  const router = createRouter({
    routeTree: base.addChildren([route, other]),
    history: createMemoryHistory({ initialEntries: [initial] }),
    defaultPendingMs: 0,
  });
  disposeRouter = () => router.history.destroy();
  await router.load();
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const i18n = createI18n();
  await i18n.changeLanguage("en");
  const content = (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <MotionConfig reducedMotion="always">
          <LazyMotion features={domMax}>
            <RouterProvider router={router} />
          </LazyMotion>
        </MotionConfig>
      </I18nextProvider>
    </QueryClientProvider>
  );
  await act(async () => root?.render(strict ? <StrictMode>{content}</StrictMode> : content));
  await settle(() => {
    expect(controllers.size).toBe(second ? 2 : 1);
    expect(editButton().disabled).toBe(false);
  });
  function get(name = "First") {
    const controller = controllers.get(name);
    if (!controller) {
      throw new Error("Missing controller");
    }
    return controller;
  }
  return {
    router,
    get,
    writes,
    request,
    settingsChanged,
    queryClient,
    setMode: (next: Mode) => {
      mode = next;
    },
    waitWrite: (next: Promise<void> | undefined) => {
      writeWait = next;
    },
    waitValidation: (next: Promise<unknown> | undefined) => {
      validationWait = next;
    },
    holdLoader: (next: Promise<void> | undefined) => {
      loaderWait = next;
    },
    policy: (next: (() => Promise<boolean>) | undefined) => {
      policy = next;
    },
    guard: () => {
      if (!scope) {
        throw new Error("Missing page scope");
      }
      return scope;
    },
    render: async () => {
      await act(async () => refresh?.());
    },
    eligibility: async (next: boolean, isDeleted = false, locked = false) => {
      permitted = next;
      deleted = isDeleted;
      prevention = locked;
      await act(async () => refresh?.());
    },
    visible: async (next: boolean) => {
      await act(async () => visibility?.(next));
    },
    rows: async (rows: Row[]) => {
      nextResponse = response(rows, get().search.page ?? 1);
      await act(async () =>
        queryClient.setQueriesData({ queryKey: ["editable-product"] }, nextResponse),
      );
    },
    failRead: () => {
      readFailure = new Error("Read failed after ACK");
    },
    correction: async (page: number) => {
      nextResponse = response([A, B], page);
      await act(async () => {
        await get().query.refetch();
      });
    },
  };
}

it("uses the actual public entry with native baseline equality, complete projection and one completion", async () => {
  const app = await mount();
  const success = vi.spyOn(message, "success");
  await act(async () => editButton().click());
  expect(button("Save").disabled).toBe(true);
  await act(async () => type(editor(), "Changed"));
  expect(button("Save").disabled).toBe(false);
  await act(async () => type(editor(), "Alpha"));
  expect(button("Save").disabled).toBe(true);
  await act(async () =>
    editor().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(app.writes).not.toHaveBeenCalled();
  await act(async () => type(editor(), "Saved"));
  await act(async () => button("Save").click());
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
  );
  expect(app.writes).toHaveBeenCalledExactlyOnceWith("a", {
    name: "Saved",
    budget: 7,
    appointment: A.appointment,
    memo: "",
    localOnly: "complete native model",
  });
  expect(success).toHaveBeenCalledOnce();
});

it("retains native control identity/draft through same-ID reads, absence, settled empty, error and reappearance without count fabrication", async () => {
  const app = await mount({ loadingDelayMs: 125 });
  await act(async () => editButton().click());
  const name = editor();
  const budget = namedInput("a Budget");
  await act(async () => type(budget, "-"));
  expect(button("Save").disabled).toBe(false);
  const pending = Promise.withResolvers<Page>();
  app.request.mockReturnValueOnce(pending.promise);
  await act(async () => {
    void app.get().query.refetch();
  });
  await settle(() => expect(app.get().query.isFetching).toBe(true));
  expect(namedInput("a Budget")).toBe(budget);
  expect(budget.value).toBe("-");
  expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(
    document
      .querySelector<HTMLElement>('[data-slot="table-progress"] .animate-loading-reveal')
      ?.style.getPropertyValue("--loading-delay"),
  ).toBe("125ms");
  await act(async () => pending.resolve(response([A, B])));
  await settle(() => expect(app.get().query.isFetching).toBe(false));
  expect(document.querySelector('[data-slot="table-progress"]')).toBeNull();
  await app.rows([{ ...A, name: "Remote" }, B]);
  await settle(() => expect(app.get().query.data?.items[0]?.name).toBe("Remote"));
  expect(editor()).toBe(name);
  expect(name.value).toBe("Alpha");
  expect(namedInput("a Budget")).toBe(budget);
  expect(budget.value).toBe("-");
  await app.rows([B]);
  await settle(() => {
    expect(app.get().query.data?.items.map((row) => row.id)).toStrictEqual(["b"]);
    expect(
      [...document.querySelectorAll('[data-slot="editable-table-field"]')].filter((field) =>
        field
          .querySelector("p:not([hidden])")
          ?.textContent?.includes("outside the current results"),
      ).length,
    ).toBe(1);
  });
  expect(editor()).toBe(name);
  expect(document.body.textContent).toContain("80");
  await app.rows([]);
  await settle(() => expect(app.get().query.data?.items).toStrictEqual([]));
  expect(editor()).toBe(name);
  app.failRead();
  await act(async () => {
    await app.get().query.refetch();
  });
  expect(editor()).toBe(name);
  await app.rows([A, B]);
  await settle(() => expect(app.get().query.data?.items).toStrictEqual([A, B]));
  expect(editor()).toBe(name);
  expect(document.querySelectorAll("[data-editable-cancel]").length).toBe(1);
  expect(button("Save").disabled).toBe(false);
  await act(async () => button("Save").click());
  expect(app.writes).not.toHaveBeenCalled();
});

for (const mode of ["false", "throw", "report", "unknown"] as const) {
  it(`keeps the actual native editor after ${mode} business outcome`, async () => {
    const app = await mount();
    app.setMode(mode);
    await act(async () => editButton().click());
    const input = editor();
    await act(async () => type(input, "Draft"));
    await act(async () => button("Save").click());
    await settle(() => expect(button("Save").getAttribute("aria-busy")).toBe("false"));
    expect(editor()).toBe(input);
    expect(input.value).toBe("Draft");
    expect(app.writes).toHaveBeenCalledOnce();
    expect(document.body.textContent?.includes("Refresh to check before submitting again")).toBe(
      mode === "unknown",
    );
    await act(async () => button("Cancel").click());
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull();
  });
}

it("blocks Save/Cancel/Enter/query/stale input synchronously through validation and write pending while business portals remain usable", async () => {
  const app = await mount();
  const validation = Promise.withResolvers<unknown>();
  const write = Promise.withResolvers<void>();
  app.waitValidation(validation.promise);
  app.waitWrite(write.promise);
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Pending"));
  await act(async () => {
    button("Save").click();
    button("Save").click();
    editor().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    button("Cancel").click();
    void app.get().setSearch({ q: "blocked" });
  });
  expect(app.writes).not.toHaveBeenCalled();
  expect(app.router.state.location.href).toBe("/records");
  expect(button("Cancel").disabled).toBe(true);
  const before = new InputEvent("beforeinput", {
    bubbles: true,
    cancelable: true,
    data: "x",
    inputType: "insertText",
  });
  await act(async () => editor().dispatchEvent(before));
  expect(before.defaultPrevented).toBe(true);
  await act(async () => validation.resolve(undefined));
  await settle(() => expect(app.writes).toHaveBeenCalledOnce());
  await act(async () => {
    void app.router.navigate({ href: "/other" });
  });
  expect(app.router.state.location.pathname).toBe("/records");
  await act(async () => write.resolve());
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
  );
});

it("retains unfinished number and staged DateTime draft through live permission revoke/restore and explicit deletion", async () => {
  const app = await mount();
  await act(async () => editButton().click());
  const number = namedInput("a Budget");
  await act(async () => type(number, "-"));
  await app.eligibility(false);
  expect(namedInput("a Budget")).toBe(number);
  expect(number.value).toBe("-");
  expect(number.readOnly).toBe(true);
  expect(button("Cancel").disabled).toBe(false);
  await app.eligibility(true);
  expect(namedInput("a Budget")).toBe(number);
  expect(number.value).toBe("-");
  expect(number.readOnly).toBe(false);
  expect(button("Save").disabled).toBe(false);
  await act(async () => button("Cancel").click());
  await act(async () => editButton().click());
  const date = namedInput("a Appointment");
  await act(async () => date.focus());
  await settle(() => expect(button("Hour 10").disabled).toBe(false));
  await act(async () => button("Hour 10").click());
  const staged = date.value;
  expect(staged).toContain("10:30");
  await app.eligibility(false);
  expect(namedInput("a Appointment")).toBe(date);
  expect(date.value).toBe(staged);
  expect(date.readOnly).toBe(true);
  expect(button("Cancel").disabled).toBe(false);
  await app.eligibility(true);
  expect(namedInput("a Appointment")).toBe(date);
  expect(date.value).toBe(staged);
  expect(date.readOnly).toBe(false);
  expect(button("Save").disabled).toBe(false);
  await app.eligibility(true, true);
  expect(button("Save").disabled).toBe(true);
  expect(document.body.textContent).toContain("confirmed deleted");
  expect(button("Cancel").disabled).toBe(false);
});

it("keeps settings owner and temporary editable reveal without writing caller preferences", async () => {
  const app = await mount({ hidden: true });
  expect(document.querySelector("thead")?.textContent).not.toContain("Budget");
  await act(async () => editButton().click());
  expect(namedInput("a Budget").value).toBe("7");
  await app.rows([{ ...A, name: "New read" }, B]);
  expect(namedInput("a Budget").value).toBe("7");
  await act(async () => button("Cancel").click());
  expect(document.querySelector("thead")?.textContent).not.toContain("Budget");
  expect(app.settingsChanged).not.toHaveBeenCalled();
});

for (const memory of [true, false]) {
  for (const method of [
    "setSearch",
    "replaceSearch",
    "clearFilters",
    "setFilter",
    "setFilterValues",
  ] as const) {
    it(`guards original ${memory ? "memory" : "URL"} ${method} with decline, acceptance and no duplicate transition`, async () => {
      const app = await mount({
        memory,
        initial: memory ? "/records" : "/records?q=Original&foreign=kept#anchor",
      });
      if (memory) {
        await act(async () => {
          await app.get().setSearch({ q: "Original" });
        });
      }
      await act(async () => editButton().click());
      await act(async () => type(editor(), "Kept draft"));
      const original = app.get().search;
      const href = app.router.state.location.href;
      const historyLength = app.router.history.length;
      function change() {
        const table = app.get();
        if (method === "setSearch") {
          return table.setSearch({ q: "Next" });
        }
        if (method === "replaceSearch") {
          return table.replaceSearch({ q: "Next" });
        }
        if (method === "clearFilters") {
          return table.clearFilters();
        }
        if (method === "setFilter") {
          return table.setFilter({
            combinator: "and",
            rules: [{ field: "name", operator: "=", value: "Next" }],
          });
        }
        return table.setFilterValues({ name: "Next" });
      }
      await act(async () => {
        void change();
      });
      await decide(
        false,
        `${memory ? "memory" : "URL"} ${method} FIRST href=${app.router.state.location.href} dirty=${app.guard().hasProtection()} sealed=${app.guard().isSealed()}`,
      );
      await settle(() => expect(prompt()).toBeNull());
      expect(app.get().search).toStrictEqual(original);
      expect(app.router.state.location.href).toBe(href);
      expect(app.router.history.length).toBe(historyLength);
      expect(editor().value).toBe("Kept draft");
      await act(async () => {
        void change();
      });
      await decide(
        true,
        `${memory ? "memory" : "URL"} ${method} SECOND href=${app.router.state.location.href} dirty=${app.guard().hasProtection()} sealed=${app.guard().isSealed()}`,
      );
      await settle(() =>
        expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
      );
      expect(app.get().search).not.toStrictEqual(original);
    });
  }
}

it("does not prompt for normalized no-op and retires clean accepted sessions", async () => {
  const app = await mount({ memory: true });
  await act(async () => editButton().click());
  await act(async () => {
    await app.get().setSearch({ q: undefined });
  });
  expect(prompt()).toBeNull();
  expect(editor().value).toBe("Alpha");
  await act(async () => {
    await app.get().setSearch({ q: "Next" });
  });
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
  );
  expect(prompt()).toBeNull();
});

it("declines dirty row switching, allows explicit Cancel and clean switches without another prompt", async () => {
  await mount();
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Draft"));
  await act(async () => editButton("b").click());
  await decide(false);
  expect(editor().value).toBe("Draft");
  await act(async () => editButton("b").click());
  await decide(true);
  await settle(() => expect(namedInput("b Name").value).toBe("Bravo"));
  await act(async () => button("Cancel").click());
  expect(prompt()).toBeNull();
});

it("honors ordinary Form cohabitation, two table guards, async policy rejection and session-end cache priority", async () => {
  const app = await mount({ second: true, ordinary: true });
  const first = document.querySelector('section[aria-label="First"]');
  const second = document.querySelector('section[aria-label="Second"]');
  if (!first || !second) {
    throw new Error("Missing tables");
  }
  await act(async () => editButton("a", first).click());
  await act(async () => type(editor(), "First draft"));
  await act(async () => editButton("b", second).click());
  await act(async () => type(namedInput("b Name"), "Second draft"));
  await act(async () => type(namedInput("Ordinary note"), "Ordinary draft"));
  app.policy(async () => false);
  await act(async () => {
    void app.router.navigate({ href: "/other" });
  });
  await decide(true);
  await settle(() => expect(prompt()).toBeNull());
  expect(app.router.state.location.pathname).toBe("/records");
  expect(namedInput("a Name").value).toBe("First draft");
  expect(namedInput("b Name").value).toBe("Second draft");
  expect(namedInput("Ordinary note").value).toBe("Ordinary draft");
  await act(async () => removeCachedAccount(app.queryClient));
  expect(app.queryClient.getQueryData(meQueryOptions.queryKey)).toBeUndefined();
  // The ordinary owner intentionally still protects its own form; table owners retire cached-session priority.
  expect(app.guard().hasProtection()).toBe(true);
});

it("does not save on multiline/IME/popup-owned Enter or Escape, and returns to a usable fallback after Cancel", async () => {
  await mount({ toolbar: false });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Draft"));
  const memo = document.querySelector("textarea");
  if (!memo) {
    throw new Error("Missing memo");
  }
  await act(async () => {
    memo.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    editor().dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
        isComposing: true,
      }),
    );
    editor().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });
  expect(button("Save").disabled).toBe(false);
  expect(editor().value).toBe("Draft");
  await act(async () => button("Cancel").click());
  await settle(() => expect(document.activeElement).toBe(editButton()));
});

it("scrolls the restored Edit target into view after the remounted data region exits", async () => {
  // jsdom has no layout scrolling; record the native call the browser would perform.
  const scrolled: Element[] = [];
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value(this: Element) {
      scrolled.push(this);
    },
  });
  try {
    await mount({ toolbar: false });
    await act(async () => editButton().click());
    await act(async () => button("Cancel").click());
    await settle(() => expect(document.activeElement).toBe(editButton()));
    expect(scrolled.at(-1)).toBe(editButton());
  } finally {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  }
});

it("consumes one declined keyword draft through metadata renders and retires an older outcome before newer text", async () => {
  const app = await mount({ memory: true });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Row draft"));
  await act(async () => button("Show search").click());
  const keyword = document.querySelector('input[type="search"]');
  if (!(keyword instanceof HTMLInputElement)) {
    throw new Error("Missing keyword");
  }
  await act(async () => type(keyword, "First keyword"));
  // The debounced keyword asks once typing pauses; decide waits for that confirmation.
  await decide(false);
  // A metadata render must not ask again, even after a whole debounce.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await app.render();
  await act(async () => vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS));
  vi.useRealTimers();
  expect(prompt()).toBeNull();
  expect(keyword.value).toBe("First keyword");
  expect(editor().value).toBe("Row draft");
  await act(async () => type(keyword, "Second keyword"));
  await settle(() => expect(prompt()).not.toBeNull());
  await act(async () => type(keyword, "Newest keyword"));
  await decide(true);
  await settle(() => expect(app.get().search.q).toBeUndefined());
  expect(editor().value).toBe("Row draft");
  expect(keyword.value).toBe("Newest keyword");
  await decide(false);
});

it("retires a keyword confirmation after actual automatic memory source correction", async () => {
  const app = await mount({ memory: true });
  await act(async () => {
    await app.get().setSearch({ page: 2 });
  });
  await settle(() => expect(app.get().search.page).toBe(2));
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Keep correction draft"));
  await act(async () => button("Show search").click());
  const keyword = document.querySelector('input[type="search"]');
  if (!(keyword instanceof HTMLInputElement)) {
    throw new Error("Missing keyword");
  }
  await act(async () => type(keyword, "Retired keyword"));
  await settle(() => expect(prompt()).not.toBeNull());
  await app.correction(1);
  await settle(() => expect(app.get().search.page).toBeUndefined());
  await decide(true);
  await settle(() => expect(prompt()).toBeNull());
  expect(app.get().search.q).toBeUndefined();
  expect(editor().value).toBe("Keep correction draft");
});

it("retires queued deliberate intents when the public editable child leaves a still-mounted controller", async () => {
  const app = await mount({ memory: true });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Lifetime draft"));
  await act(async () => {
    void app.get().setSearch({ q: "First queued" });
    void app.get().setSearch({ sort: "-name" });
  });
  await settle(() => expect(prompt()).not.toBeNull());
  await app.visible(false);
  await settle(() => expect(prompt()).toBeNull());
  expect(app.get().search.q).toBeUndefined();
  expect(app.get().search.sort).toBeUndefined();
  await app.visible(true);
  expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull();
});

it("waits for accepted scalar popup Apply and treats discard cancellation separately from rule validation", async () => {
  const app = await mount({ memory: true });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Popup draft"));
  const filter = [...document.querySelectorAll("button")].find((element) =>
    element.getAttribute("aria-label")?.includes("Filter Budget"),
  );
  if (!filter) {
    throw new Error("Missing Budget quick filter");
  }
  await act(async () => filter.click());
  const popup = document.querySelector('[data-slot="popover-content"][data-open]');
  if (!popup) {
    throw new Error("Missing quick popup");
  }
  const input = popup.querySelector("input");
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Missing filter draft");
  }
  await act(async () => type(input, "8"));
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(app.writes).not.toHaveBeenCalled();
  await act(async () => button("Apply", popup).click());
  await decide(false);
  expect(popup.isConnected).toBe(true);
  expect(input.value).toBe("8");
  expect(popup.textContent).not.toContain("conditions allowed");
  expect(app.get().search.budget).toBeUndefined();
  await act(async () => button("Apply", popup).click());
  await decide(true);
  await settle(() => expect(app.get().search.budget).toBe(8));
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
  );
});

it("preserves both URL table drafts during exact issued automatic correction while saving, but raw navigation stays protected", async () => {
  const app = await mount({ second: true, initial: "/records?page=2&foreign=kept#anchor" });
  const first = document.querySelector('section[aria-label="First"]');
  const second = document.querySelector('section[aria-label="Second"]');
  if (!first || !second) {
    throw new Error("Missing two tables");
  }
  await act(async () => editButton("a", first).click());
  await act(async () => type(namedInput("a Name"), "First retained"));
  await act(async () => editButton("b", second).click());
  await act(async () => type(namedInput("b Name"), "Second retained"));
  const hold = Promise.withResolvers<void>();
  app.waitWrite(hold.promise);
  await act(async () => button("Save", first).click());
  await settle(() => expect(app.writes).toHaveBeenCalledOnce());
  await app.correction(1);
  await settle(() => expect(app.router.state.location.search).not.toHaveProperty("page"));
  expect(prompt()).toBeNull();
  expect(namedInput("a Name").value).toBe("First retained");
  expect(namedInput("b Name").value).toBe("Second retained");
  expect(app.router.state.location.href).toContain("foreign=kept");
  expect(app.router.state.location.hash).toBe("anchor");
  await act(async () => {
    void app.router.navigate({ href: `/records${defaultStringifySearch({ q: "Raw change" })}` });
  });
  expect(app.router.state.location.search).not.toHaveProperty("q");
  await act(async () => hold.resolve());
  await settle(() => expect(document.querySelectorAll("[data-editable-cancel]").length).toBe(1));
  await act(async () => {
    void app.router.navigate({ href: `/records${defaultStringifySearch({ q: "Raw change" })}` });
  });
  await decide(false);
  expect(namedInput("b Name").value).toBe("Second retained");
});

it("does not let an old business attempt close a new session after cache-priority departure", async () => {
  const app = await mount();
  const hold = Promise.withResolvers<void>();
  app.waitWrite(hold.promise);
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Old write"));
  await act(async () => button("Save").click());
  await settle(() => expect(app.writes).toHaveBeenCalledOnce());
  await act(async () => {
    removeCachedAccount(app.queryClient);
    await app.router.navigate({ href: "/other" });
  });
  setCachedAccount(app.queryClient, ACCOUNT);
  await act(async () => {
    await app.router.navigate({ href: "/records" });
  });
  app.waitWrite(undefined);
  await act(async () => editButton("b").click());
  await act(async () => type(editor(), "New session"));
  await act(async () => hold.resolve());
  expect(editor().value).toBe("New session");
  expect(app.writes).toHaveBeenCalledOnce();
});

it("ends acknowledged retention despite a failed post-ACK read and never repeats the write", async () => {
  const app = await mount();
  app.setMode("post-ack");
  await act(async () => editButton().click());
  await act(async () => type(editor(), "ACK"));
  await app.rows([]);
  app.failRead();
  await act(async () => button("Save").click());
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
  );
  expect(app.writes).toHaveBeenCalledOnce();
  expect(app.get().query.isError).toBe(true);
  expect(app.get().query.error?.message).toBe("Read failed after ACK");
  expect(document.body.textContent).toContain("This information could not be refreshed");
});

it("uses the actual named table group when the row Edit and every toolbar fallback are unavailable", async () => {
  const app = await mount({ toolbar: false });
  await act(async () => editButton().click());
  await app.eligibility(false);
  await act(async () => button("Cancel").click());
  await settle(() =>
    expect(document.activeElement).toBe(
      document.querySelector('[role="group"][aria-label="First"]'),
    ),
  );
});

it("keeps the actual original memory-controller boundary registered through StrictMode effect replay", async () => {
  const app = await mount({ memory: true, strict: true });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Strict retained draft"));
  await act(async () => {
    void app.get().setSearch({ q: "Protected" });
  });
  await decide(false);
  expect(app.get().search.q).toBeUndefined();
  expect(editor().value).toBe("Strict retained draft");
});

it("keeps foreign ordinary Form policies in exact automatic correction while excluding only row predicates", async () => {
  const app = await mount({ ordinary: true, initial: "/records?page=2" });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Read retained"));
  await act(async () => type(namedInput("Ordinary note"), "Foreign draft"));
  await app.correction(1);
  await decide(false);
  expect(app.router.state.location.search).toHaveProperty("page", 2);
  expect(editor().value).toBe("Read retained");
  expect(namedInput("Ordinary note").value).toBe("Foreign draft");
});

it("revalidates native edits during an async policy and preserves the accepted seal through actual Router resolution", async () => {
  const app = await mount();
  const policy = Promise.withResolvers<boolean>();
  app.policy(() => policy.promise);
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Before policy"));
  await act(async () => {
    void app.get().setSearch({ q: "Declined stale" });
  });
  await decide(true);
  await act(async () => type(editor(), "During policy"));
  await act(async () => policy.resolve(true));
  await settle(() => expect(prompt()).toBeNull());
  expect(app.get().search.q).toBeUndefined();
  expect(editor().value).toBe("During policy");
  app.policy(undefined);
  const loader = Promise.withResolvers<void>();
  app.holdLoader(loader.promise);
  await act(async () => {
    void app.router.navigate({ href: "/other" });
  });
  await decide(true);
  await settle(() => expect(app.guard().isSealed()).toBe(true));
  const reads = app.request.mock.calls.length;
  const refresh = [...document.querySelectorAll("button")].find(
    (element) => element.getAttribute("aria-label") === "Refresh list",
  );
  await act(async () => {
    refresh?.click();
    void app.get().setSearch({ q: "Sealed" });
  });
  expect(app.request.mock.calls.length).toBe(reads);
  await act(async () => loader.resolve());
  await settle(() => expect(app.router.state.location.pathname).toBe("/other"));
  expect(app.guard().isSealed()).toBe(false);
});

it("preserves queued functional composition after one accepted row transition within the same table binding", async () => {
  const app = await mount({ memory: true });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Queued draft"));
  await act(async () => {
    void app.get().setSearch({ q: "Combined" });
    void app.get().setSearch({ sort: "-name" });
  });
  await decide(true);
  await settle(() => {
    expect(app.get().search.q).toBe("Combined");
    expect(app.get().search.sort).toBe("-name");
  });
  expect(prompt()).toBeNull();
  expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull();
});

it("submits an ordinary enabled single-line Enter through the exact business completion path", async () => {
  const app = await mount();
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Enter writes"));
  await act(async () =>
    editor().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
  );
  expect(app.writes).toHaveBeenCalledExactlyOnceWith("a", {
    name: "Enter writes",
    budget: 7,
    appointment: A.appointment,
    memo: "",
    localOnly: "complete native model",
  });
});

it("keeps the actual awaited business confirmation portal operable while the native row is pending", async () => {
  const app = await mount();
  app.setMode("confirm");
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Confirmed write"));
  await act(async () => button("Save").click());
  await settle(() => expect(button("Proceed business write").disabled).toBe(false));
  expect(button("Save").disabled).toBe(true);
  expect(button("Cancel").disabled).toBe(true);
  expect(editor().readOnly).toBe(true);
  expect(app.writes).not.toHaveBeenCalled();
  await act(async () => button("Proceed business write").click());
  await settle(() =>
    expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull(),
  );
  expect(app.writes).toHaveBeenCalledOnce();
});

it("keeps actual picker portal Enter and selection under their own owner while the row is otherwise saveable", async () => {
  const app = await mount();
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Picker retained"));
  await act(async () => namedInput("a Appointment").focus());
  await settle(() => expect(button("Hour 10").disabled).toBe(false));
  await act(async () =>
    button("Hour 10").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(app.writes).not.toHaveBeenCalled();
  expect(editor().value).toBe("Picker retained");
  await act(async () => button("Hour 10").click());
  expect(namedInput("a Appointment").value).toContain("10:30");
  expect(app.writes).not.toHaveBeenCalled();
});

it("reconciles the latest fresh automatic URL correction after the matching shared seal releases without discarding the draft", async () => {
  const app = await mount({ initial: "/records?page=2" });
  await act(async () => editButton().click());
  await act(async () => type(editor(), "Held read draft"));
  const input = editor();
  const scope = app.guard();
  let approved: PageGuardApproval | undefined;
  await act(async () => {
    void scope.prepare(undefined, { kind: "refresh" }).then((approval) => {
      if (!approval || !scope.accept(approval)) {
        throw new Error("Expected accepted native refresh phase");
      }
      approved = approval;
    });
  });
  await decide(true);
  await settle(() => expect(scope.isSealed()).toBe(true));
  await app.correction(1);
  await settle(() => expect(app.get().query.data?.pagination.page).toBe(1));
  expect(app.router.state.location.search).toHaveProperty("page", 2);
  expect(editor()).toBe(input);
  expect(input.value).toBe("Held read draft");
  if (!approved) {
    throw new Error("Missing owned refresh approval");
  }
  const accepted = approved;
  await act(async () => scope.finish(accepted));
  await settle(() => expect(app.router.state.location.search).not.toHaveProperty("page"));
  expect(prompt()).toBeNull();
  expect(editor()).toBe(input);
  expect(input.value).toBe("Held read draft");
  expect(app.writes).not.toHaveBeenCalled();
});

it("uses the latest fresh response at seal release instead of replaying an obsolete page correction", async () => {
  const app = await mount({ initial: "/records?page=2" });
  const scope = app.guard();
  let approved: PageGuardApproval | undefined;
  await act(async () => {
    const approval = await scope.prepare(undefined, { kind: "refresh" });
    if (!approval || !scope.accept(approval)) {
      throw new Error("Expected refresh acceptance");
    }
    approved = approval;
  });
  await app.correction(1);
  await settle(() => expect(app.get().query.data?.pagination.page).toBe(1));
  await app.correction(2);
  await settle(() => expect(app.get().query.data?.pagination.page).toBe(2));
  if (!approved) {
    throw new Error("Missing refresh token");
  }
  const accepted = approved;
  await act(async () => scope.finish(accepted));
  await settle(() => expect(app.router.state.location.search).toHaveProperty("page", 2));
  expect(prompt()).toBeNull();
  expect(app.writes).not.toHaveBeenCalled();
});

it("does not replay a read correction after its original controller unmounts before seal release", async () => {
  const app = await mount({ initial: "/records?page=2" });
  const scope = app.guard();
  let approved: PageGuardApproval | undefined;
  await act(async () => {
    const approval = await scope.prepare(undefined, { kind: "refresh" });
    if (!approval || !scope.accept(approval)) {
      throw new Error("Expected refresh acceptance");
    }
    approved = approval;
  });
  await app.correction(1);
  await settle(() => expect(app.get().query.data?.pagination.page).toBe(1));
  await act(async () => {
    root?.unmount();
    root = undefined;
  });
  if (!approved) {
    throw new Error("Missing refresh token");
  }
  const accepted = approved;
  await act(async () => scope.finish(accepted));
  await settle(() => expect(app.router.history.location.href).toBe("/records?page=2"));
  expect(app.writes).not.toHaveBeenCalled();
});

it("protects an original memory-controller query while preserving the other table's query and native editor", async () => {
  const app = await mount({ memory: true, second: true });
  const first = document.querySelector('section[aria-label="First"]');
  const second = document.querySelector('section[aria-label="Second"]');
  if (!first || !second) {
    throw new Error("Missing memory tables");
  }
  await act(async () => editButton("a", first).click());
  await act(async () => type(namedInput("a Name"), "First memory draft"));
  await act(async () => editButton("b", second).click());
  await act(async () => type(namedInput("b Name"), "Second memory draft"));
  const firstInput = namedInput("a Name");
  const secondInput = namedInput("b Name");
  const href = app.router.history.location.href;
  const secondSearch = app.get("Second").search;
  const secondQuery = app.get("Second").query.data;
  await act(async () => {
    void app.get("First").setSearch({ q: "Local" });
  });
  await decide(false);
  expect(app.get("First").search.q).toBeUndefined();
  expect(namedInput("a Name")).toBe(firstInput);
  expect(firstInput.value).toBe("First memory draft");
  expect(namedInput("b Name")).toBe(secondInput);
  expect(secondInput.value).toBe("Second memory draft");
  expect(app.get("Second").search).toBe(secondSearch);
  expect(app.get("Second").query.data).toBe(secondQuery);
  await act(async () => {
    void app.get("First").setSearch({ q: "Local" });
  });
  await decide(true);
  await settle(() => {
    expect(app.get("First").search.q).toBe("Local");
    expect(first.querySelector('[data-slot="editable-table-field"]')).toBeNull();
  });
  expect(app.get("First").input.q).toBe("Local");
  expect(app.get("Second").input.q).toBeUndefined();
  expect(app.get("Second").search).toBe(secondSearch);
  expect(app.get("Second").query.data).toBe(secondQuery);
  expect(namedInput("b Name")).toBe(secondInput);
  expect(secondInput.value).toBe("Second memory draft");
  expect(app.router.history.location.href).toBe(href);
  expect(app.writes).not.toHaveBeenCalled();
});
