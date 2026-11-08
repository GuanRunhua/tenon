import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode, useEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";
import { createStore } from "zustand/vanilla";

import { PageGuardProvider } from "#/components/layout/page-guard-provider/page-guard-provider.tsx";
import { TenonEditableTable } from "#/components/tenon/tenon-editable-table/tenon-editable-table.tsx";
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
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { PageRefreshGuard } from "#/lib/types/page-guard.types.ts";
import type { PageTabsState } from "#/lib/types/tabs.types.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TenonCommunicationException, TenonRemoteException, TENON_ERRORS } from "@tenon/exceptions";

// The shared harness of the split TenonEditableTable tests: one or two editable product tables
// under a real Router, page guard and Query cache, with an optional ordinary Form beside them.
// `mount` returns controls for the business outcome, reads, eligibility and the page policy.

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
export type Row = z.output<typeof CONFIG.item>;
type Model = {
  name: string;
  budget: number | null;
  appointment: string;
  memo: string;
  localOnly: string;
};
export type Page = z.output<typeof CONFIG.offsetOutput>;
type Input = z.output<typeof CONFIG.offsetInput>;
export const A: Row = {
  id: "a",
  name: "Alpha",
  budget: 7,
  appointment: "2026-10-20T09:30",
  enabled: true,
};
export const B: Row = { ...A, id: "b", name: "Bravo", budget: 9 };
export const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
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

export function response(items: Row[] = [A, B], page = 1): Page {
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
export const KEYWORD_DEBOUNCE_MS = 300;

export type Mode = "confirm" | "complete" | "false" | "throw" | "report" | "unknown" | "post-ack";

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
export async function mount({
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
  mounted.cache = queryClient;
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
  mounted.disposeRouter = () => router.history.destroy();
  await router.load();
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
  const screen = await render(strict ? <StrictMode>{content}</StrictMode> : content);
  await expect.poll(() => controllers.size).toBe(second ? 2 : 1);
  await expect
    .poll(() => document.querySelector('[data-editable-row-id="a"]:enabled') !== null)
    .toBe(true);
  function get(name = "First") {
    const controller = controllers.get(name);
    if (!controller) {
      throw new Error("Missing controller");
    }
    return controller;
  }
  return {
    screen,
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
    render: () => {
      refresh?.();
    },
    eligibility: (next: boolean, isDeleted = false, locked = false) => {
      permitted = next;
      deleted = isDeleted;
      prevention = locked;
      refresh?.();
    },
    visible: (next: boolean) => {
      visibility?.(next);
    },
    rows: (rows: Row[]) => {
      nextResponse = response(rows, get().search.page ?? 1);
      queryClient.setQueriesData({ queryKey: ["editable-product"] }, nextResponse);
    },
    failRead: () => {
      readFailure = new Error("Read failed after ACK");
    },
    correction: async (page: number) => {
      nextResponse = response([A, B], page);
      await get().query.refetch();
    },
  };
}

const mounted: {
  cache?: ReturnType<typeof createQueryClient>;
  disposeRouter?: () => void;
} = {};

// Each test runs on a desktop page, so the table's desktop media queries match.
export async function setUpEditableTable() {
  await page.viewport(1280, 800);
}
// Render cleanup unmounts the tree; the router history and Query cache are released here.
export function tearDownEditableTable() {
  mounted.disposeRouter?.();
  mounted.disposeRouter = undefined;
  mounted.cache?.clear();
  mounted.cache = undefined;
}

// A button by its accessible name, inside a region when one is given.
export function button(name: string, parent: Pick<Locator, "getByRole"> = page) {
  return parent.getByRole("button", { name, exact: true });
}
// The two lists are named sections.
export function region(name: "First" | "Second") {
  // The list's own table group carries the same name, so select the section itself.
  const section = document.querySelector(`section[aria-label="${name}"]`);
  if (!section) {
    throw new Error(`Missing ${name} list`);
  }
  return page.elementLocator(section);
}
// A row's Edit button carries the row id that focus restoration reads.
export function editButton(id = "a", parent?: Locator) {
  const value = [
    ...(parent?.element() ?? document).querySelectorAll<HTMLButtonElement>(
      "[data-editable-row-id]",
    ),
  ].find((element) => element.dataset.editableRowId === id);
  if (!value) {
    throw new Error(`Missing Edit for ${id}`);
  }
  return page.elementLocator(value);
}
// The native input a visible label names, such as "a Budget". The label text starts with the name;
// the textbox role skips the DatePicker's input group, which carries the same label.
export function namedInput(name: string): HTMLInputElement {
  const element = page
    .getByLabelText(new RegExp(`^${name}`))
    .and(page.getByRole("textbox"))
    .element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
export function named(name: string) {
  return page.elementLocator(namedInput(name));
}
// The active row's first editor, its Name input.
export function editor() {
  const input = document.querySelector<HTMLInputElement>(
    '[data-slot="editable-table-field"] input',
  );
  if (!input) {
    throw new Error("Expected active row editor");
  }
  return input;
}
// Whether any row editor is open.
export function isEditing(parent: ParentNode = document) {
  return parent.querySelector('[data-slot="editable-table-field"]') !== null;
}
// The shared leave confirmation; the business approval dialog is a separate alertdialog.
export const prompt = page.getByRole("alertdialog").filter({ hasNotText: "Business approval" });
export async function decide(accept: boolean, phase = "shared confirmation") {
  await expect
    .poll(() => ({ phase, isOpen: prompt.query() !== null }))
    .toStrictEqual({ phase, isOpen: true });
  await userEvent.click(button(accept ? "Discard" : "Keep editing", prompt));
}
// Replace a text field's whole value, as typing it would.
export async function type(target: HTMLInputElement, value: string) {
  await userEvent.fill(page.elementLocator(target), value);
}
// Replace a NumberInput's text with one inserted edit after select-all, which react-number-format
// handles reliably where `fill` does not.
export async function typeNumber(target: HTMLInputElement, value: string) {
  if (document.activeElement !== target) {
    await userEvent.click(page.elementLocator(target));
  }
  target.select();
  await cdp().send("Input.insertText", { text: value });
}
// Press a button while focus stays in the draft field. A pointer press elsewhere blurs a
// NumberInput, which settles its unfinished text; this keeps the draft the guard is about.
export async function pressKeepingFocus(target: Locator) {
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  document.addEventListener("mousedown", keepFocus, { capture: true });
  try {
    await userEvent.click(target);
  } finally {
    document.removeEventListener("mousedown", keepFocus, { capture: true });
  }
}
