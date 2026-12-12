export type LazyModuleLoader<Module> = {
  load: () => Promise<Module>;
  reset: () => void;
};

// Cache the active import promise so React Suspense re-renders observe one attempt and deliver a
// rejection cleanly to LazyBoundary; callers clear the cache via reset() on Retry or reopen.
export function createLazyModuleLoader<Module>(
  importer: () => Promise<Module>,
): LazyModuleLoader<Module> {
  let pending: Promise<Module> | undefined;
  return {
    load() {
      pending ??= importer();
      return pending;
    },
    reset() {
      pending = undefined;
    },
  };
}
