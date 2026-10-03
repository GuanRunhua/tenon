import { ORPCError } from "@orpc/client";
import { createFileRoute } from "@tanstack/react-router";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { applyLocale, readBrowserLocale } from "#/lib/utils/locale.util.ts";
import { localeSchema } from "@tenon/contracts";

export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient
      .query({
        ...orpcQuery.account.me.queryOptions(),
        staleTime: "static",
      })
      .catch((error: unknown) => {
        if (error instanceof ORPCError && error.code === "UNAUTHORIZED") {
          return null;
        }
        throw error;
      });
    await applyLocale(
      context.i18n,
      me?.locale ?? readBrowserLocale() ?? localeSchema.parse(context.i18n.language),
    );
    return { me };
  },
});
