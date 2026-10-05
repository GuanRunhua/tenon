import { createMemoryHistory, RouterContextProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/list-users.api.ts";
import { getRouter } from "#/router.tsx";
import { Route as UserRoute } from "#/routes/_app/users/index.tsx";
import { userListDefinition } from "@tenon/contracts";
import { appearanceSchema } from "@tenon/contracts/schemas";

import { createListSearchSchema } from "./list-search.util.ts";

it("drops invalid URL entries independently and drops the entire broken tree", () => {
  const schema = createListSearchSchema(userListDefinition);
  expect(
    schema.parse({
      page: 2,
      pageSize: 999,
      sort: "password",
      q: "Ada",
      status: "active",
      filter: {
        combinator: "and",
        rules: [
          { field: "name", operator: "contains", value: "Ada" },
          { field: "hidden", operator: "=", value: "x" },
        ],
      },
    }),
  ).toStrictEqual({ page: 2, q: "Ada", status: "active" });
  expect(
    schema.parse({ page: "abc", pageSize: 50, q: "x".repeat(101), status: "gone" }),
  ).toStrictEqual({ pageSize: 50 });
});

it("preserves calendar trees and explicit sorting while omitting empty and pagination defaults", () => {
  const schema = createListSearchSchema(userListDefinition);
  const filter = {
    combinator: "and",
    rules: [{ field: "createdAt", operator: "between", value: ["2026-10-04", "2026-10-04"] }],
  };
  expect(
    schema.parse({ page: 1, pageSize: 20, sort: "-createdAt", q: "   ", filter }),
  ).toStrictEqual({ sort: "-createdAt", filter });
  expect(schema.parse({ filter: "{broken", extra: "ignored" })).toStrictEqual({});
});
afterEach(() => vi.unstubAllGlobals());

it("renders the real user page safely when Router inherits a corrupt raw filter from its parent match", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({
      initialEntries: ["/users?pageSize=50&q=Fixture&filter=%7Bbroken"],
    }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    email: "admin@example.test",
    name: "Admin",
    isPasswordSetupRequired: false,
    locale: "en",
    appearance: appearanceSchema.parse({}),
    permissions: ["user.read"],
  });
  const options = getUserListQueryOptions({
    page: 1,
    pageSize: 50,
    sort: "-createdAt",
    q: "Fixture",
  });
  router.options.context.queryClient.setQueryData(options.queryKey, {
    items: [],
    pagination: {
      page: 1,
      pageSize: 50,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });
  await router.load();
  const match = router.state.matches.at(-1);
  expect(match?.status).toBe("success");
  // Installed Router merges parent raw search with the child's validated keys.
  expect(match?.search).toMatchObject({ filter: "{broken" });
  const Page = UserRoute.options.component;
  if (!Page) {
    throw new Error("Expected the public route page component");
  }
  const markup = renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <Page />
    </RouterContextProvider>,
  );
  expect(markup).toContain("No matching results");
  expect(markup).toContain('value="Fixture"');

  router.options.context.queryClient.clear();
});
