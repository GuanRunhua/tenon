import { ORPCError } from "@orpc/client";
import { createFileRoute } from "@tanstack/react-router";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    try {
      const me = await context.queryClient.query({
        ...orpcQuery.account.me.queryOptions(),
        staleTime: "static",
      });
      return { me };
    } catch (error) {
      if (error instanceof ORPCError && error.code === "UNAUTHORIZED") {
        return { me: null };
      }
      throw error;
    }
  },
});
