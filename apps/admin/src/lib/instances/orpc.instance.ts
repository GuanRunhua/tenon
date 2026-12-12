import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterContractClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { RouterUtils } from "@orpc/tanstack-query";

import { restrictDemoRpc } from "#/lib/interceptors/demo-read-only.interceptor.ts";
import { fetchRpc, mapRpcException } from "#/lib/interceptors/exception-mapping.interceptor.ts";
import type { TenonClient, TenonClientContext } from "#/lib/types/orpc-client.types.ts";
import type { orpcContract } from "@tenon/contracts";

export const orpcClient = createORPCClient<
  TenonClient<RouterContractClient<typeof orpcContract, TenonClientContext>>
>(
  new RPCLink<TenonClientContext>({
    url: "/api/rpc",
    fetch: fetchRpc,
    interceptors: [restrictDemoRpc, mapRpcException],
    headers: ({ context }) =>
      context.idempotencyKey ? { "idempotency-key": context.idempotencyKey } : {},
  }),
);

export const orpcQuery: RouterUtils<typeof orpcClient> = createTanstackQueryUtils(orpcClient);
