import type { InferRouterContractOutputs } from "@orpc/contract";
import { expectTypeOf, it } from "vitest";

import type { Locale, orpcContract } from "@tenon/contracts";

import { orpcClient } from "./orpc.instance.ts";

it("infers account.me output from the public contract", () => {
  type Me = InferRouterContractOutputs<typeof orpcContract>["account"]["me"];

  expectTypeOf(orpcClient.account.me).returns.resolves.toEqualTypeOf<Me>();
  expectTypeOf(orpcClient.account.me).returns.resolves.not.toBeAny();
  expectTypeOf<Me["locale"]>().toEqualTypeOf<Locale>();
  expectTypeOf(orpcClient.account.updateLocale).parameter(0).toEqualTypeOf<{ locale: Locale }>();
  expectTypeOf(orpcClient.account.updateLocale).returns.resolves.toEqualTypeOf<Me>();
  expectTypeOf(orpcClient.account.updateLocale).returns.resolves.not.toBeAny();
});
