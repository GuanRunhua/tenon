import type { InferRouterContractOutputs } from "@orpc/contract";
import { expectTypeOf, it } from "vitest";

import type { contract } from "@tenon/contracts";

import { client } from "./orpc.ts";

it("infers account.me output from the public contract", () => {
  type Me = InferRouterContractOutputs<typeof contract>["account"]["me"];

  expectTypeOf(client.account.me).returns.resolves.toEqualTypeOf<Me>();
  expectTypeOf(client.account.me).returns.resolves.not.toBeAny();
});
