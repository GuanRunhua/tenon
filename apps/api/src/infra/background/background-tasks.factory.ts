import { tryGetContext } from "hono/context-storage";

import type { Logger } from "#/infra/log/logger.factory.ts";

export function createBackgroundTasks() {
  const pending = new Set<Promise<unknown>>();
  return {
    run(promise: Promise<unknown>) {
      const log = tryGetContext<{ Variables: { log: Logger } }>()?.get("log");
      const task = promise
        .catch((error) => log?.error("Background task failed", { error }))
        .finally(() => pending.delete(task));
      pending.add(task);
    },
    async settled() {
      await Promise.allSettled(pending);
    },
  };
}
