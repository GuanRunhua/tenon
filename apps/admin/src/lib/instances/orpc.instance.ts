import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterContractClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

import type { orpcContract } from "@tenon/contracts";

export const orpcClient = createORPCClient<RouterContractClient<typeof orpcContract>>(
  new RPCLink({ url: "/api/rpc" }),
);

export const orpcQuery = createTanstackQueryUtils(orpcClient);
