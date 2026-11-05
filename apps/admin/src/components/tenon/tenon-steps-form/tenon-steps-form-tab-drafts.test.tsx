// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, createRef, Fragment, StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { TabBar } from "#/components/layout/tab-bar/tab-bar.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useActivePagePath, usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { PageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonStepsFormHandle } from "./tenon-steps-form.tsx";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000094",
  name: "Wizard draft reviewer",
  email: "wizard-drafts@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const DEFAULTS: { name: string; budget: number | null } = { name: "", budget: 100 };
const steps = createRef<TenonStepsFormHandle>();
let root: ReturnType<typeof createRoot> | undefined;
let tabs: PageTabsStore | undefined;
let validations = 0;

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
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  validations = 0;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  tabs = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// A protected three-step wizard; its name check counts every step validation.
function Wizard() {
  const form = useForm({ defaultValues: DEFAULTS, onSubmit: async () => {} });
  const { TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
  return (
    <TenonStepsForm
      form={form}
      ref={steps}
      warnWhenUnsavedChanges
      steps={[
        {
          id: "basics",
          title: "Basics",
          fields: ["name"],
          render: () => (
            <TenonFormInput
              name="name"
              label="Name"
              validators={{
                onSubmit: ({ value }) => {
                  validations += 1;
                  return value ? undefined : "Required";
                },
              }}
            />
          ),
        },
        {
          id: "budget",
          title: "Budget",
          fields: ["budget"],
          render: () => <TenonFormNumberInput name="budget" label="Budget" />,
        },
        { id: "confirm", title: "Confirm", render: ({ values }) => <output>{values.name}</output> },
      ]}
    />
  );
}

// The page tabs and guard of the signed-in layout, with the real tab bar shown.
function Session() {
  const store = usePageTabsStore();
  const path = useActivePagePath();
  useLayoutEffect(() => {
    tabs = store;
  }, [store]);
  return (
    <>
      <TabBar />
      <Fragment key={path}>
        <Outlet />
      </Fragment>
    </>
  );
}

async function mount() {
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
    component: () => (
      <PageTabsProvider>
        <Session />
      </PageTabsProvider>
    ),
  });
  const routes = [
    createRoute({
      getParentRoute: () => app,
      path: "other",
      component: () => <p>Other page</p>,
      staticData: { title: "navigation.home" },
    }),
    createRoute({
      getParentRoute: () => app,
      path: "wizard",
      component: Wizard,
      staticData: { title: "navigation.home" },
    }),
  ];
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren(routes)]),
    history: createMemoryHistory({ initialEntries: ["/other"] }),
    context: { queryClient, i18n },
  });
  await router.load();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root?.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <I18nextProvider i18n={i18n}>
            <RouterProvider router={router} />
          </I18nextProvider>
        </QueryClientProvider>
      </StrictMode>,
    ),
  );
  await act(async () => router.navigate({ href: "/wizard" }));
  await vi.waitFor(() =>
    expect(document.querySelector('[data-page-tab="/wizard"]')).not.toBeNull(),
  );
  const store = tabs;
  if (!store) {
    throw new Error("Expected the real page tabs");
  }
  return store;
}

function heading() {
  return document.querySelector(".tenon-steps-heading")?.textContent;
}

it("returns a retained wizard to its step with its input, without checking the steps again", async () => {
  const store = await mount();
  const name = document.querySelector<HTMLInputElement>('input[name="name"]');
  await act(async () => {
    if (name) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        name,
        "Atlas",
      );
      name.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await act(async () => steps.current?.next());
  expect(heading()).toBe("Budget");
  expect(validations).toBe(1);

  await act(async () => store.getState().activateTab("/other"));
  await vi.waitFor(() => expect(document.body.textContent).toContain("Other page"));
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  // The wizard's tab keeps its input, marked by the strip's draft dot.
  expect(document.querySelector('[data-page-tab="/wizard"] [data-tab-draft]')).not.toBeNull();

  await act(async () => store.getState().activateTab("/wizard"));
  await vi.waitFor(() => expect(heading()).toBe("Budget"));
  expect(document.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe("Atlas");
  expect(validations).toBe(1);
  expect(document.activeElement).toBe(document.body);
  const current = document.querySelector('.tenon-steps-nav [aria-current="step"]');
  expect(current?.textContent).toContain("Budget");
  // Next from the returned step checks only that step, which has no name field.
  await act(async () => steps.current?.next());
  expect(heading()).toBe("Confirm");
  expect(validations).toBe(1);
});
