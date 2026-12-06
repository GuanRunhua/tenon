import type { InferRouterContractOutputs } from "@orpc/contract";
import { expectTypeOf, it } from "vite-plus/test";

import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import type {
  EmailMessage,
  Preferences,
  UpdatePreferencesInput,
  Locale,
  orpcContract,
  User,
  UserStatus,
} from "@tenon/contracts";
import type { Permission } from "@tenon/contracts/permissions";

import { orpcClient } from "./orpc.instance.ts";

it("infers account.me output from the public contract", () => {
  type Me = InferRouterContractOutputs<typeof orpcContract>["account"]["me"];

  expectTypeOf(orpcClient.account.me).returns.resolves.toEqualTypeOf<Me>();
  expectTypeOf(orpcClient.account.me).returns.resolves.not.toBeAny();
  expectTypeOf<Me["preferences"]>().toEqualTypeOf<Preferences>();
  expectTypeOf<Me["permissions"]>().toEqualTypeOf<Permission[]>();
  expectTypeOf<Me["isSuperAdmin"]>().toEqualTypeOf<boolean>();
  expectTypeOf(orpcClient.account.updatePreferences)
    .parameter(0)
    .toEqualTypeOf<UpdatePreferencesInput>();
  expectTypeOf(orpcClient.account.updatePreferences).returns.resolves.toEqualTypeOf<Me>();
  expectTypeOf(orpcClient.account.updatePreferences).returns.resolves.not.toBeAny();
  expectTypeOf<Me["locale"]>().toEqualTypeOf<Locale>();
  expectTypeOf(orpcClient.account.updateLocale).parameter(0).toEqualTypeOf<{ locale: Locale }>();
  expectTypeOf(orpcClient.account.updateLocale).returns.resolves.toEqualTypeOf<Me>();
  expectTypeOf(orpcClient.account.updateLocale).returns.resolves.not.toBeAny();
});

it("preserves Query/Mutation select, cache and error inference through client normalization", async () => {
  const { QueryClient, QueryObserver, MutationObserver } = await import("@tanstack/react-query");
  const { orpcQuery } = await import("./orpc.instance.ts");
  const queryClient = new QueryClient();
  const observer = new QueryObserver(
    queryClient,
    orpcQuery.account.me.queryOptions({ select: (account) => account.locale }),
  );
  const result = observer.getCurrentResult();
  expectTypeOf(result.data).toEqualTypeOf<Locale | undefined>();
  expectTypeOf(result.error).toEqualTypeOf<TenonClientError | null>();
  expectTypeOf(result.error).not.toBeAny();
  expectTypeOf<Error>().toExtend<NonNullable<typeof result.error>>();
  const mutation = new MutationObserver(
    queryClient,
    orpcQuery.account.updateLocale.mutationOptions(),
  );
  expectTypeOf<Parameters<typeof mutation.mutate>[0]>().toEqualTypeOf<{ locale: Locale }>();
  expectTypeOf(mutation.getCurrentResult().error).toEqualTypeOf<TenonClientError | null>();
  expectTypeOf(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toEqualTypeOf<
    InferRouterContractOutputs<typeof orpcContract>["account"]["me"] | undefined
  >();
  queryClient.clear();
});

it("preserves the user list public contract output and query cache types", async () => {
  const { orpcQuery } = await import("./orpc.instance.ts");
  const { QueryClient } = await import("@tanstack/react-query");
  type List = InferRouterContractOutputs<typeof orpcContract>["user"]["list"];
  expectTypeOf(orpcClient.user.list).returns.resolves.toEqualTypeOf<List>();
  expectTypeOf(orpcClient.user.list).returns.resolves.not.toBeAny();
  // Raw RPC keeps both page modes; identical row union members preserve compatibility in both directions.
  expectTypeOf<List["items"][number]>().toExtend<User>();
  expectTypeOf<User>().toExtend<List["items"][number]>();
  expectTypeOf<keyof List["items"][number]>().toEqualTypeOf<keyof User>();
  expectTypeOf<List["items"][number]["status"]>().toEqualTypeOf<UserStatus>();
  expectTypeOf<List["items"][number]["roles"]>().toEqualTypeOf<
    { id: string; key: string; name: { en: string; "zh-CN"?: string } }[]
  >();
  expectTypeOf<Parameters<typeof orpcClient.user.list>[0]>()
    .toHaveProperty("roleId")
    .toEqualTypeOf<string | undefined>();
  type CursorInput = Extract<Parameters<typeof orpcClient.user.list>[0], { pagination: "cursor" }>;
  expectTypeOf<CursorInput["pagination"]>().toEqualTypeOf<"cursor">();
  type CursorPage = Extract<List, { pagination: { endCursor: string | null } }>;
  expectTypeOf<CursorPage["pagination"]["endCursor"]>().toEqualTypeOf<string | null>();
  expectTypeOf<CursorPage["pagination"]>().not.toHaveProperty("total");

  const cache = new QueryClient();
  expectTypeOf(
    cache.getQueryData(orpcQuery.user.list.queryKey({ input: { page: 2 } })),
  ).toEqualTypeOf<List | undefined>();
  cache.clear();
});

it("infers the email delivery log's cursor-only input and page from the public contract", () => {
  type List = InferRouterContractOutputs<typeof orpcContract>["email"]["listMessages"];
  expectTypeOf(orpcClient.email.listMessages).returns.resolves.toEqualTypeOf<List>();
  expectTypeOf(orpcClient.email.listMessages).returns.resolves.not.toBeAny();
  expectTypeOf<List["items"][number]>().toEqualTypeOf<EmailMessage>();
  expectTypeOf<
    Parameters<typeof orpcClient.email.listMessages>[0]["pagination"]
  >().toEqualTypeOf<"cursor">();
  expectTypeOf<List["pagination"]>().not.toHaveProperty("total");
});
