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
import { createRef, Fragment, StrictMode, useLayoutEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
let tabs: PageTabsStore | undefined;
let validations = 0;
const cleanups: (() => void)[] = [];

beforeEach(async () => {
  // The old matchMedia stub answered every query false: a fine-pointer desktop.
  await page.viewport(1280, 800);
  validations = 0;
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  tabs = undefined;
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
  const history = createMemoryHistory({ initialEntries: ["/other"] });
  cleanups.push(() => history.destroy());
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren(routes)]),
    history,
    context: { queryClient, i18n },
  });
  await router.load();
  await render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  await router.navigate({ href: "/wizard" });
  await expect.poll(() => document.querySelector('[data-page-tab="/wizard"]')).not.toBeNull();
  const store = tabs;
  if (!store) {
    throw new Error("Expected the real page tabs");
  }
  return store;
}

const heading = page.getByRole("heading", { level: 2 });
const name = page.getByRole("textbox", { name: "Name" });
// The strip's draft dot is a decorative marker without a role, which the tab item itself reads.
function hasDraftDot(path: string) {
  return document.querySelector(`[data-page-tab="${path}"] [data-tab-draft]`) !== null;
}

it("returns a retained wizard to its step with its input, without checking the steps again", async () => {
  const store = await mount();
  await userEvent.fill(name, "Atlas");
  expect(await steps.current?.next()).toBe(true);
  await expect.element(heading).toHaveTextContent("Budget");
  expect(validations).toBe(1);

  await store.getState().activateTab("/other");
  await expect.element(page.getByText("Other page", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  // The wizard's tab keeps its input, marked by the strip's draft dot.
  expect(hasDraftDot("/wizard")).toBe(true);

  await store.getState().activateTab("/wizard");
  await expect.element(heading).toHaveTextContent("Budget");
  expect(document.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe("Atlas");
  expect(validations).toBe(1);
  expect(document.activeElement).toBe(document.body);
  await expect
    .element(
      page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: /Budget/ }),
    )
    .toHaveAttribute("aria-current", "step");
  // Next from the returned step checks only that step, which has no name field.
  expect(await steps.current?.next()).toBe(true);
  await expect.element(heading).toHaveTextContent("Confirm");
  expect(validations).toBe(1);
});
