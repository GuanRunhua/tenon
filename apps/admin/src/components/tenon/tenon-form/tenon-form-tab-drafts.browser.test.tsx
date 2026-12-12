import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { Fragment, useLayoutEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { TabBar } from "#/components/layout/tab-bar/tab-bar.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { TenonOverlayInteractionContext } from "#/components/tenon/tenon-overlay-form/hooks/use-tenon-overlay-interaction.ts";
import type { TenonOverlayInteraction } from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";
import { usePageGuardScope } from "#/hooks/use-page-guard.ts";
import { useActivePagePath, usePageTabs, usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import type { PageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "./tenon-form.tsx";
import type { TenonFormUnsavedChangesWarning } from "./tenon-form.tsx";
import type { TenonFormUploadAttachment } from "./types/tenon-form-upload.types.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000097",
  name: "Draft reviewer",
  email: "drafts@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
type Profile = { name: string; notes: string; budget: number | null; tags: string[] };
const INITIAL: Profile = {
  name: "Original",
  notes: "Old notes",
  budget: 7,
  tags: ["alpha", "beta"],
};
// The record each form starts from as it mounts: a newer server record when a test changes it.
let latest: Profile = INITIAL;
// The test page's own address, restored after a test drives the real browser history.
const testPageUrl = window.location.href;
let submission: PromiseWithResolvers<void> | undefined;
const cleanups: (() => void)[] = [];
const forms = new Map<string, ReturnType<typeof useRecordForm>>();
const session: { store?: PageTabsStore; scope?: PageGuardScope } = {};

beforeEach(async () => {
  // The old matchMedia stub answered every query false: a fine-pointer desktop.
  await page.viewport(1280, 800);
  latest = INITIAL;
  submission = undefined;
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  window.history.replaceState({}, "", testPageUrl);
  forms.clear();
  session.store = undefined;
  session.scope = undefined;
  vi.restoreAllMocks();
});

function useRecordForm() {
  const [defaults] = useState(() => latest);
  return useForm({
    defaultValues: defaults,
    onSubmit: async () => {
      await submission?.promise;
    },
  });
}

// A real protected page form; a keyed one is one of several on its page.
function RecordForm({
  label,
  draftKey,
  section,
}: {
  label: string;
  draftKey?: string;
  section?: boolean;
}) {
  const form = useRecordForm();
  const { TenonFormInput, TenonFormNumberInput, TenonFormTagInput } = useTenonFormFields(form);
  useLayoutEffect(() => {
    forms.set(label, form);
    return () => {
      forms.delete(label);
    };
  }, [form, label]);
  // Only another settings section unmounts a section form, as the settings template's General.
  const sectionWarning: TenonFormUnsavedChangesWarning = {
    affects: (target) =>
      target.kind !== "navigation" ||
      target.next.pathname !== target.current.pathname ||
      (target.next.search.section ?? "general") !== "general",
  };
  const keyedWarning: TenonFormUnsavedChangesWarning = draftKey === undefined ? true : { draftKey };
  const warning = section ? sectionWarning : keyedWarning;
  return (
    <TenonForm form={form} layout="vertical" aria-label={label} warnWhenUnsavedChanges={warning}>
      <TenonFormInput name="name" label={`${label} name`} />
      <TenonFormInput name="notes" label={`${label} notes`} />
      <TenonFormNumberInput name="budget" label={`${label} budget`} allowNegative />
      <TenonFormTagInput name="tags" label={`${label} tags`} />
      <button type="submit">Save {label}</button>
    </TenonForm>
  );
}

// A protected form whose uploads never finish, so an attempt stays in progress.
const UPLOAD_DEFAULTS: { name: string; files: TenonFormUploadAttachment[] } = {
  name: "Original",
  files: [],
};
function UploadForm() {
  const form = useForm({ defaultValues: UPLOAD_DEFAULTS, onSubmit: () => {} });
  const { TenonFormInput, TenonFormUpload } = useTenonFormFields(form);
  return (
    <TenonForm form={form} layout="vertical" warnWhenUnsavedChanges>
      <TenonFormInput name="name" label="Name" />
      <TenonFormUpload
        name="files"
        label="Files"
        multiple
        upload={() => new Promise<TenonFormUploadAttachment>(() => {})}
      />
    </TenonForm>
  );
}

// A real open Dialog form on the page, as the route-level opener provides one.
function OpenDialog() {
  const form = useTenonDialogForm({ defaultValues: { title: "Dialog" }, onSubmit: () => false });
  const { TenonFormInput } = useTenonFormFields(form);
  const interaction = useMemo<TenonOverlayInteraction>(
    () => ({
      open: true,
      acceptClose: () => undefined,
      exitComplete: () => undefined,
      isRetired: () => false,
    }),
    [],
  );
  return (
    <TenonOverlayInteractionContext.Provider value={interaction}>
      <TenonDialogForm form={form} title="Edit title">
        <TenonFormInput name="title" label="Dialog title" />
      </TenonDialogForm>
    </TenonOverlayInteractionContext.Provider>
  );
}

// One section shows at a time through ?section=, as the settings template's do.
function SettingsSections() {
  const section = useRouterState({
    select: (state) => new URLSearchParams(state.location.searchStr).get("section"),
  });
  return (section ?? "general") === "general" ? (
    <RecordForm label="general" section />
  ) : (
    <p>Security section</p>
  );
}

// Page tabs, their guard and the real tab bar as the signed-in layout mounts them; pages remount by
// path and Refresh.
function AppShell({ hasTabBar }: { hasTabBar: boolean }) {
  return (
    <PageTabsProvider>
      <Session hasTabBar={hasTabBar} />
    </PageTabsProvider>
  );
}
function Session({ hasTabBar }: { hasTabBar: boolean }) {
  const store = usePageTabsStore();
  const scope = usePageGuardScope();
  const path = useActivePagePath();
  const epoch = usePageTabs((state) => state.refreshEpoch);
  useLayoutEffect(() => {
    session.store = store;
    session.scope = scope;
  }, [store, scope]);
  return (
    <>
      {hasTabBar && <TabBar />}
      <Fragment key={`${path}:${epoch}`}>
        <Outlet />
      </Fragment>
    </>
  );
}

async function mount({ hasTabBar = true, browserHistory = false } = {}) {
  const i18n = createI18n();
  const queryClient = new QueryClient();
  setCachedAccount(queryClient, ACCOUNT);
  const base = createRootRouteWithContext<{
    queryClient: QueryClient;
    i18n: ReturnType<typeof createI18n>;
  }>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: ACCOUNT }),
    component: () => <AppShell hasTabBar={hasTabBar} />,
  });
  const pageRoute = (path: string, component: () => ReactNode) =>
    createRoute({
      getParentRoute: () => app,
      path,
      component,
      staticData: { title: "navigation.home" },
      errorComponent: ({ error }) => (
        <p role="alert">{error instanceof Error ? error.message : "Failed"}</p>
      ),
    });
  const routes = [
    pageRoute("other", () => <p>Other page</p>),
    pageRoute("profile", () => <RecordForm label="profile" />),
    pageRoute("pair", () => (
      <>
        <RecordForm label="first" draftKey="first" />
        <RecordForm label="second" draftKey="second" />
      </>
    )),
    pageRoute("duplicate", () => (
      <>
        <RecordForm label="first" />
        <RecordForm label="second" />
      </>
    )),
    pageRoute("upload", () => <UploadForm />),
    pageRoute("overlay", () => (
      <>
        <RecordForm label="profile" />
        <OpenDialog />
      </>
    )),
    pageRoute("settings", () => <SettingsSections />),
  ];
  if (browserHistory) {
    window.history.replaceState({}, "", "/other");
  }
  const history = browserHistory
    ? createBrowserHistory({ window })
    : createMemoryHistory({ initialEntries: ["/other"] });
  cleanups.push(() => history.destroy());
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren(routes)]),
    history,
    context: { queryClient, i18n },
  });
  await router.load();
  await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.poll(() => session.store).toBeDefined();
  const { store, scope } = session;
  if (!store || !scope) {
    throw new Error("Expected the real page tabs and guard");
  }
  return { router, store, scope, hasTabBar };
}
type Fixture = Awaited<ReturnType<typeof mount>>;

// Opens a page through the router, as a link does, and waits for the page and, with a tab bar,
// its tab in the strip.
async function open(fixture: Fixture, href: string) {
  await fixture.router.navigate({ href });
  const { pathname } = new URL(href, "http://localhost");
  await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe(pathname);
  await expect
    .poll(() => document.querySelector(`[data-page-tab="${pathname}"]`) !== null)
    .toBe(fixture.hasTabBar);
}
// The tabs whose strip entry carries the draft dot, in strip order. The dot is a decorative
// marker without a role, which the tab item itself reads.
function draftTabs() {
  return [...document.querySelectorAll("[data-page-tab]")]
    .filter((tab) => tab.querySelector("[data-tab-draft]"))
    .map((tab) => tab.getAttribute("data-page-tab"));
}
function field(form: string, name: "name" | "notes" | "budget") {
  return page.getByRole("form", { name: form }).getByRole("textbox", { name: `${form} ${name}` });
}
// Replaces a NumberInput's text with keystrokes, keeping focus in the field.
async function typeNumber(input: Locator, text: string) {
  await userEvent.tripleClick(input);
  await userEvent.keyboard(text);
}
function nativeForm(label: string) {
  const form = forms.get(label);
  if (!form) {
    throw new Error(`Form ${label} missing`);
  }
  return form;
}
const sharedPrompt = page.getByRole("alertdialog");
async function answer(label: "Keep editing" | "Discard") {
  await userEvent.click(sharedPrompt.getByRole("button", { name: label }));
}
const otherPage = page.getByText("Other page");

it("keeps a dirty form with its tab on a tab switch, without asking, and restores it on return", async () => {
  const fixture = await mount();
  await open(fixture, "/profile");
  await userEvent.fill(field("profile", "name"), "Draft name");
  await expect.poll(draftTabs).toStrictEqual(["/profile"]);

  await fixture.store.getState().activateTab("/other");
  await expect.element(otherPage).toBeVisible();
  await expect.element(sharedPrompt).not.toBeInTheDocument();
  expect(draftTabs()).toStrictEqual(["/profile"]);
  expect(fixture.scope.isSealed()).toBe(false);

  await fixture.store.getState().activateTab("/profile");
  await expect.element(field("profile", "name")).toHaveValue("Draft name");
  await expect.element(sharedPrompt).not.toBeInTheDocument();
  expect(nativeForm("profile").state.isDirty).toBe(true);
  // The restored form is live again, so its tab keeps the mark until the input is saved or reset.
  expect(draftTabs()).toStrictEqual(["/profile"]);
  nativeForm("profile").reset();
  await expect.poll(draftTabs).toStrictEqual([]);
});

it("keeps a dirty form through browser history Back and restores it on Forward", async () => {
  const fixture = await mount({ browserHistory: true });
  await open(fixture, "/profile");
  await userEvent.fill(field("profile", "notes"), "Notes draft");
  fixture.router.history.back();
  await expect.element(otherPage).toBeVisible();
  await expect.element(sharedPrompt).not.toBeInTheDocument();
  fixture.router.history.forward();
  await expect.element(field("profile", "notes")).toHaveValue("Notes draft");
  await expect.element(sharedPrompt).not.toBeInTheDocument();
});

it("keeps a settings section's draft when another section unmounts it, and restores it", async () => {
  const fixture = await mount();
  await open(fixture, "/settings");
  await userEvent.fill(field("general", "name"), "Eastern branch");
  await fixture.router.navigate({ href: "/settings?section=security" });
  await expect.element(page.getByText("Security section")).toBeVisible();
  await expect.element(sharedPrompt).not.toBeInTheDocument();
  expect(draftTabs()).toStrictEqual(["/settings"]);
  await fixture.router.navigate({ href: "/settings" });
  await expect.element(field("general", "name")).toHaveValue("Eastern branch");
});

it("replays only changed fields over a newer record and replaces a changed array whole", async () => {
  const fixture = await mount();
  await open(fixture, "/profile");
  await userEvent.fill(field("profile", "name"), "Draft name");
  nativeForm("profile").setFieldValue("tags", ["alpha"]);
  await fixture.store.getState().activateTab("/other");
  await expect.element(otherPage).toBeVisible();

  latest = {
    name: "Server name",
    notes: "Server notes",
    budget: 9,
    tags: ["alpha", "beta", "gamma"],
  };
  await fixture.store.getState().activateTab("/profile");
  await expect.element(field("profile", "name")).toHaveValue("Draft name");
  expect(nativeForm("profile").state.values).toStrictEqual({
    name: "Draft name",
    notes: "Server notes",
    budget: 9,
    tags: ["alpha"],
  });
});

it("still asks for a control draft or an open overlay, and refuses a pending form", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const fixture = await mount();
  await open(fixture, "/profile");
  // An unfinished control draft cannot outlive its control.
  await typeNumber(field("profile", "budget"), "-");
  await expect.element(field("profile", "budget")).toHaveValue("-");
  expect(draftTabs()).toStrictEqual([]);
  void fixture.store.getState().activateTab("/other");
  await answer("Keep editing");
  // The prompt's focus blurs the draft away, as the NumberInput does for any outside focus.
  await expect.element(sharedPrompt).not.toBeInTheDocument();
  expect(fixture.router.state.location.pathname).toBe("/profile");
  await typeNumber(field("profile", "budget"), "12");

  // A form still saving refuses the departure without asking or storing anything.
  submission = Promise.withResolvers();
  void nativeForm("profile").handleSubmit();
  await expect.poll(() => nativeForm("profile").state.isSubmitting).toBe(true);
  void fixture.store.getState().activateTab("/other");
  await expect.poll(() => warn).toHaveBeenCalledOnce();
  expect(fixture.router.state.location.pathname).toBe("/profile");
  await expect.element(sharedPrompt).not.toBeInTheDocument();
  submission.resolve();
  await expect.poll(() => nativeForm("profile").state.isSubmitting).toBe(false);

  // An overlay always asks; the page form beneath it still stays with its tab.
  await open(fixture, "/overlay");
  // The open modal Dialog takes the pointer and hides the page form, so its draft comes from code.
  nativeForm("profile").setFieldValue("name", "Page draft");
  await userEvent.fill(page.getByRole("textbox", { name: "Dialog title" }), "Dialog draft");
  void fixture.store.getState().activateTab("/other");
  await answer("Discard");
  await expect.element(otherPage).toBeVisible();
  expect(draftTabs()).toStrictEqual(["/profile", "/overlay"]);
});

it("asks for every departure without a tab bar, as before retention", async () => {
  const fixture = await mount({ hasTabBar: false, browserHistory: true });
  await open(fixture, "/profile");
  await userEvent.fill(field("profile", "name"), "Draft name");
  void fixture.store.getState().activateTab("/other");
  await answer("Discard");
  await expect.element(otherPage).toBeVisible();
  // Nothing stayed with the tab, so leaving the app raises no native leave prompt. A real unload
  // would end the test page, so the event is dispatched.
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(false);
  await fixture.store.getState().activateTab("/profile");
  await expect.element(field("profile", "name")).toHaveValue("Original");
});

it("retains each keyed form of a page independently", async () => {
  const fixture = await mount();
  await open(fixture, "/pair");
  await userEvent.fill(field("first", "name"), "First draft");
  await fixture.store.getState().activateTab("/other");
  await expect.element(otherPage).toBeVisible();
  await fixture.store.getState().activateTab("/pair");
  await expect.element(field("first", "name")).toHaveValue("First draft");
  await expect.element(field("second", "name")).toHaveValue("Original");
  await userEvent.fill(field("second", "notes"), "Second draft");
  await fixture.store.getState().activateTab("/other");
  await expect.element(otherPage).toBeVisible();
  await fixture.store.getState().activateTab("/pair");
  await expect.element(field("second", "notes")).toHaveValue("Second draft");
  await expect.element(field("first", "name")).toHaveValue("First draft");
  await expect.element(field("first", "notes")).toHaveValue("Old notes");
});

it("fails in development when two protected forms on one page share the default key", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fixture = await mount();
  await fixture.router.navigate({ href: "/duplicate" });
  await expect
    .element(page.getByRole("alert"))
    .toMatchTextContent('Two mounted protected forms on /duplicate share the draft key "form"');
});

it("asks instead of retaining while an upload is still in progress", async () => {
  const fixture = await mount();
  await open(fixture, "/upload");
  await userEvent.fill(page.getByRole("textbox", { name: "Name" }), "Draft name");
  await expect.poll(draftTabs).toStrictEqual(["/upload"]);
  await expect.poll(() => document.querySelector("[data-tenon-form-loading]")).toBeNull();
  // The picker is a hidden native file input, which no role or label locator reaches.
  const picker = document.querySelector('input[type="file"]');
  if (!(picker instanceof HTMLInputElement)) {
    throw new Error("Expected the upload picker");
  }
  await userEvent.upload(page.elementLocator(picker), new File(["x"], "report.pdf"));
  await expect
    .element(page.getByRole("progressbar", { name: "Upload progress for report.pdf" }))
    .toBeVisible();
  // The attempt exists only in the mounted control, so the tab no longer shows a draft it can keep.
  await expect.poll(draftTabs).toStrictEqual([]);
  void fixture.store.getState().activateTab("/other");
  await answer("Keep editing");
  await expect.element(sharedPrompt).not.toBeInTheDocument();
  expect(fixture.router.state.location.pathname).toBe("/upload");
  await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveValue("Draft name");
});
