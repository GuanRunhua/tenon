import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterContractClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { RouterUtils } from "@orpc/tanstack-query";

import { fetchRpc, mapRpcException } from "#/lib/interceptors/exception-mapping.interceptor.ts";
import type { TenonClient } from "#/lib/types/orpc-client.types.ts";
import type { orpcContract } from "@tenon/contracts";

export const orpcClient = createORPCClient<TenonClient<RouterContractClient<typeof orpcContract>>>(
  new RPCLink({ url: "/api/rpc", fetch: fetchRpc, interceptors: [mapRpcException] }),
);

export const orpcQuery: RouterUtils<typeof orpcClient> = createTanstackQueryUtils(orpcClient);
