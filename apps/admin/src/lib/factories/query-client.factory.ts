import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

type CreateQueryClientOptions = {
  onAuthError: (
    code: typeof TENON_ERRORS.UNAUTHORIZED.code | typeof TENON_ERRORS.ACCOUNT_DISABLED.code,
  ) => void;
};

// Global caches own session recovery only; the page that requested data owns its failure feedback.
export function createQueryClient({ onAuthError }: CreateQueryClientOptions) {
  // Wrong credentials and communication failures never expire an existing session.
  function onError(error: Error) {
    if (
      error instanceof TenonRemoteException &&
      (error.code === TENON_ERRORS.UNAUTHORIZED.code ||
        error.code === TENON_ERRORS.ACCOUNT_DISABLED.code)
    ) {
      onAuthError(error.code);
    }
  }
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({
      // A mutation whose page presents its own session failures, such as sign-in, opts out.
      onError: (error, _variables, _onMutateResult, mutation) => {
        if (mutation.meta?.sessionRecovery !== false) {
          onError(error);
        }
      },
    }),
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}
