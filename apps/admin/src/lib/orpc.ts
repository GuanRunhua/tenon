import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterContractClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

import type { contract } from "@tenon/contracts";

export const client = createORPCClient<RouterContractClient<typeof contract>>(
  new RPCLink({ url: "/api/rpc" }),
);

export const orpc = createTanstackQueryUtils(client);
