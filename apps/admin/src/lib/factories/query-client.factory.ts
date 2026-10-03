import { ORPCError } from "@orpc/client";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

type CreateQueryClientOptions = {
  onAuthError: (code: "UNAUTHORIZED" | "ACCOUNT_DISABLED") => void;
};

export function createQueryClient({ onAuthError }: CreateQueryClientOptions) {
  function onError(error: Error) {
    if (
      error instanceof ORPCError &&
      (error.code === "UNAUTHORIZED" || error.code === "ACCOUNT_DISABLED")
    ) {
      onAuthError(error.code);
    }
  }
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: { queries: { retry: false } },
  });
}
