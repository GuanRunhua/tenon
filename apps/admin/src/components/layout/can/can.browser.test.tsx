import { createMemoryHistory, RouterContextProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getRouter } from "#/router.tsx";
import { AUTHORIZATION, PERMISSION, PERMISSIONS } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { Can } from "./can.tsx";
import { CAN_MODE } from "./constants/can-mode.constants.ts";

const routers: ReturnType<typeof getRouter>[] = [];
afterEach(() => {
  for (const router of routers.splice(0)) {
    router.history.destroy();
    router.options.context.queryClient.clear();
  }
  vi.unstubAllGlobals();
});

// Authorization reads actual app context built from the existing account cache.
async function createActorRouter(isSuperAdmin = false) {
  const router = getRouter();
  routers.push(router);
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
    Wrap: undefined,
  });
  setCachedAccount(router.options.context.queryClient, {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    name: "Actor",
    email: "actor@example.test",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin,
    permissions: isSuperAdmin ? [...PERMISSIONS] : [PERMISSION.USER.READ],
    preferences: preferencesSchema.parse({}),
  });
  await router.load();
  return router;
}

it("renders boolean conditions and fallbacks without any router or authentication", () => {
  expect(renderToStaticMarkup(<Can condition>Yes</Can>)).toBe("Yes");
  expect(renderToStaticMarkup(<Can condition={false}>Yes</Can>)).toBe("");
  expect(
    renderToStaticMarkup(
      <Can condition={false} fallback="No">
        Yes
      </Can>,
    ),
  ).toBe("No");
  for (const mode of Object.values(CAN_MODE)) {
    expect(
      renderToStaticMarkup(
        <Can condition={false} mode={mode} fallback="No">
          Yes
        </Can>,
      ),
    ).toBe("No");
  }
  // @ts-expect-error -- At least one judgment is required even when a fallback is supplied.
  expect(renderToStaticMarkup(<Can fallback="No">Yes</Can>)).toBe("");
  // @ts-expect-error -- Conditions are booleans, not callbacks.
  const invalid = <Can condition={() => true}>Yes</Can>;
  expect(invalid).toBeDefined();
});

it("evaluates only supplied checks, including false, explicit NONE and flag-only authorization", async () => {
  const router = await createActorRouter();
  const cases = [
    { authorization: PERMISSION.USER.READ, expected: "Yes" },
    { authorization: PERMISSION.USER.CREATE, expected: "No" },
    { authorization: AUTHORIZATION.SUPER_ADMIN, expected: "No" },
    { authorization: AUTHORIZATION.NONE, expected: "Yes" },
    { authorization: PERMISSION.USER.READ, condition: false, expected: "No" },
    { authorization: PERMISSION.USER.READ, condition: true, expected: "Yes" },
    { authorization: PERMISSION.USER.CREATE, condition: true, expected: "No" },
    { authorization: PERMISSION.USER.CREATE, condition: true, mode: CAN_MODE.OR, expected: "Yes" },
    { authorization: PERMISSION.USER.READ, condition: false, mode: CAN_MODE.OR, expected: "Yes" },
    { authorization: PERMISSION.USER.CREATE, condition: false, mode: CAN_MODE.OR, expected: "No" },
    { authorization: AUTHORIZATION.NONE, condition: false, mode: CAN_MODE.OR, expected: "Yes" },
    { authorization: AUTHORIZATION.NONE, condition: false, mode: CAN_MODE.AND, expected: "No" },
  ] as const;
  expect(cases).toHaveLength(12);
  for (const { expected, ...props } of cases) {
    expect(
      renderToStaticMarkup(
        <RouterContextProvider router={router}>
          <Can {...props} fallback="No">
            Yes
          </Can>
        </RouterContextProvider>,
      ),
    ).toBe(expected);
  }
  const superRouter = await createActorRouter(true);
  expect(
    renderToStaticMarkup(
      <RouterContextProvider router={superRouter}>
        <Can authorization={AUTHORIZATION.SUPER_ADMIN}>Yes</Can>
      </RouterContextProvider>,
    ),
  ).toBe("Yes");
});

it("fails authorization safely outside app context", async () => {
  expect(
    renderToStaticMarkup(
      <Can authorization={AUTHORIZATION.NONE} fallback="No">
        Yes
      </Can>,
    ),
  ).toBe("No");
  expect(
    renderToStaticMarkup(
      <Can authorization={PERMISSION.USER.READ} condition mode={CAN_MODE.OR} fallback="No">
        Yes
      </Can>,
    ),
  ).toBe("No");
  const router = await createActorRouter();
  // Resolve a real guest layout with no active _app match.
  router.options.context.queryClient.clear();
  vi.stubGlobal("fetch", async () =>
    Response.json(
      {
        json: {
          defined: true,
          code: "UNAUTHORIZED",
          message: "Unauthorized",
          data: { tenon: TENON_ERRORS.UNAUTHORIZED },
        },
      },
      { status: 401 },
    ),
  );
  await router.navigate({ to: "/sign-in" });
  expect(
    renderToStaticMarkup(
      <RouterContextProvider router={router}>
        <Can authorization={PERMISSION.USER.READ} condition mode={CAN_MODE.OR} fallback="No">
          Yes
        </Can>
      </RouterContextProvider>,
    ),
  ).toBe("No");
});

it("can switch between boolean and authorization modes without changing hook order", async () => {
  const router = await createActorRouter();
  const screen = await render(
    <RouterContextProvider router={router}>
      <Can condition>Yes</Can>
    </RouterContextProvider>,
  );
  await expect.element(screen.container).toHaveTextContent("Yes");
  await screen.rerender(
    <RouterContextProvider router={router}>
      <Can authorization={PERMISSION.USER.CREATE} fallback="No">
        Yes
      </Can>
    </RouterContextProvider>,
  );
  await expect.element(screen.container).toHaveTextContent("No");
  await screen.rerender(
    <RouterContextProvider router={router}>
      <Can condition>Yes</Can>
    </RouterContextProvider>,
  );
  await expect.element(screen.container).toHaveTextContent("Yes");
});
