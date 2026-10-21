import type { PageGuardOwner } from "#/lib/types/page-guard.types.ts";

type Capture = { current: () => boolean; acknowledge: (result: boolean) => void };
type Binding = { owner: () => PageGuardOwner | undefined; editGeneration: () => number };

// The binding belongs to useTableSearch, independently of its fresh public controller object.
export function createTableIntentChannel() {
  let binding: Binding | undefined;
  let capture: Capture | undefined;
  const accepted = new WeakSet<PageGuardOwner>();
  let keyword = 0;
  let jobs = 0;
  let queue = Promise.resolve();
  return {
    hasQueued: () => jobs > 0,
    enqueue(operation: () => Promise<void>) {
      jobs++;
      const result = queue.then(operation);
      queue = result
        .catch(() => {})
        .finally(() => {
          jobs--;
        });
      return result;
    },
    register(next: Binding) {
      binding = next;
      return () => {
        if (binding === next) {
          binding = undefined;
        }
      };
    },
    owner: () => binding?.owner(),
    accepted(owner: PageGuardOwner | undefined) {
      if (owner) {
        accepted.add(owner);
      }
    },
    snapshot() {
      const origin = binding;
      const generation = origin?.editGeneration();
      const owner = origin?.owner();
      return () => {
        if (binding !== origin || binding?.editGeneration() !== generation) {
          return false;
        }
        const current = binding?.owner();
        return (
          current === owner || (current === undefined && owner !== undefined && accepted.has(owner))
        );
      };
    },
    take: () => {
      const next = capture;
      capture = undefined;
      return next;
    },
    invalidateKeyword: () => {
      keyword++;
    },
    capture(operation: () => unknown, isKeyword: boolean) {
      const revision = keyword;
      const result = Promise.withResolvers<boolean>();
      const request: Capture = {
        current: () => !isKeyword || revision === keyword,
        acknowledge: result.resolve,
      };
      capture = request;
      try {
        const pending = operation();
        if (capture === request) {
          capture = undefined;
          // Ordinary hand-built controllers have no asynchronous guard bridge.
          Promise.resolve(pending).then(
            () => result.resolve(true),
            () => result.resolve(false),
          );
        }
      } catch (error) {
        capture = undefined;
        throw error;
      }
      return result.promise;
    },
  };
}
export type TableIntentChannel = ReturnType<typeof createTableIntentChannel>;
const channels = new WeakMap<object, TableIntentChannel>();

export function bindTableIntentController(controller: object, channel: TableIntentChannel): void {
  channels.set(controller, channel);
}
export function getTableIntentChannel(controller: object) {
  return channels.get(controller);
}
export function captureTableIntent(
  controller: object,
  operation: () => unknown,
  keyword = false,
): Promise<boolean> {
  const channel = channels.get(controller);
  return channel
    ? channel.capture(operation, keyword)
    : Promise.resolve(operation()).then(() => true);
}
export function invalidateTableKeyword(controller: object): void {
  channels.get(controller)?.invalidateKeyword();
}
