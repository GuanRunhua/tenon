import type { PageGuardOwner, PageGuardTarget } from "#/lib/types/page-guard.types.ts";

type IssuedNavigation = {
  fromHref: string;
  toHref: string;
  readOnly: boolean;
  isCurrent: () => boolean;
  resolve: (accepted: boolean) => void;
  claimed: boolean;
  settled: boolean;
};
const issued = new WeakMap<object, Set<IssuedNavigation>>();
const origins = new WeakMap<object, IssuedNavigation>();
const acceptedOwners = new WeakMap<PageGuardOwner, { accepted: () => void }>();

// A caller marks only its exact issued navigation; the bridge consumes it once, never by search class.
export function issuePageGuardNavigation(
  router: object,
  options: Pick<IssuedNavigation, "fromHref" | "toHref" | "readOnly" | "isCurrent">,
) {
  const result = Promise.withResolvers<boolean>();
  const navigation: IssuedNavigation = {
    ...options,
    resolve: result.resolve,
    claimed: false,
    settled: false,
  };
  const pending = issued.get(router) ?? new Set<IssuedNavigation>();
  for (const previous of pending) {
    previous.resolve(false);
  }
  pending.add(navigation);
  issued.set(router, pending);
  function finish(accepted: boolean) {
    if (!navigation.settled) {
      navigation.settled = true;
      pending.delete(navigation);
      result.resolve(accepted);
    }
  }
  navigation.resolve = finish;
  return { result: result.promise, dispose: () => finish(false) };
}

// Claim happens inside the sole native blocker, before any asynchronous policy can overlap another intent.
export function claimPageGuardNavigation(router: object, target: PageGuardTarget): void {
  if (target.kind !== "navigation") {
    return;
  }
  const navigation = [...(issued.get(router) ?? [])].find(
    (entry) =>
      !entry.claimed &&
      !entry.settled &&
      entry.fromHref === target.current.href &&
      entry.toHref === target.next.href,
  );
  if (navigation) {
    navigation.claimed = true;
    origins.set(target, navigation);
  }
}

export function isPageGuardReadNavigation(target: PageGuardTarget): boolean {
  const navigation = origins.get(target);
  return navigation?.readOnly === true && !navigation.settled && navigation.isCurrent();
}

export function isPageGuardNavigationCurrent(target: PageGuardTarget): boolean {
  const navigation = origins.get(target);
  return !navigation || (!navigation.settled && navigation.isCurrent());
}

// Native navigation settlement is not an acceptance receipt: only the matching bridge commit is.
export function finishPageGuardNavigation(target: PageGuardTarget, accepted: boolean): void {
  origins.get(target)?.resolve(accepted);
}

// A row opts into accepted cleanup even when clean; ordinary owner and target interfaces stay unchanged.
export function registerPageGuardAcceptance(
  owner: PageGuardOwner,
  accepted: () => void,
): () => void {
  const registration = { accepted };
  acceptedOwners.set(owner, registration);
  return () => {
    if (acceptedOwners.get(owner) === registration) {
      acceptedOwners.delete(owner);
    }
  };
}

export function notifyPageGuardAcceptance(owners: readonly PageGuardOwner[]): void {
  for (const owner of owners) {
    acceptedOwners.get(owner)?.accepted();
  }
}
