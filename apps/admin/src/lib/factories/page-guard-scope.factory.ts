import { createStore } from "zustand";

import type {
  PageGuardDeparture,
  PageGuardOwner,
  PageGuardPolicy,
  PageGuardState,
  PageGuardTarget,
} from "#/lib/types/page-guard.types.ts";

type Approval = {
  // A retained entry keeps its input with its page tab: it is neither asked about nor discarded.
  entries: { owner: PageGuardOwner; state: PageGuardState; isRetained: boolean }[];
  cancelled: PromiseWithResolvers<boolean>;
  abort: AbortController;
  isConfirming: boolean;
};

// Every target but a page-tab navigation discards dirty input after asking.
const ASK_EVERY_OWNER: PageGuardDeparture = { canRetain: false, isDiscardAccepted: false };

// One cooperative owner coordinates decisions without duplicating native Form state.
export function createPageGuardScope(
  confirm: (names: readonly string[], signal: AbortSignal) => Promise<boolean>,
) {
  const owners = new Set<PageGuardOwner>();
  const policies = new Set<PageGuardPolicy>();
  const store = createStore<{ isSealed: boolean; policyFailure: unknown }>(() => ({
    isSealed: false,
    policyFailure: undefined,
  }));
  let current: Approval | undefined;
  let accepted: Approval | undefined;

  // Registration changes cancel preparation, never an already accepted operation's seal.
  function retire() {
    current?.abort.abort();
    current?.cancelled.resolve(false);
    current = undefined;
    if (!accepted) {
      store.setState({ isSealed: false });
    }
  }

  // Late completion can release only its own prepared or accepted token.
  function finish(approval: Approval) {
    if (accepted === approval) {
      accepted = undefined;
      approval.abort.abort();
      store.setState({ isSealed: false });
    } else if (current === approval) {
      retire();
    }
  }

  // Every selected native owner must still describe the same idle editing session.
  function isCurrent(approval: Approval) {
    return (
      current === approval &&
      approval.entries.every(({ owner, state }) => {
        const latest = owner.read();
        return (
          owners.has(owner) &&
          latest.session === state.session &&
          latest.revision === state.revision &&
          latest.interactionRevision === state.interactionRevision &&
          latest.isDirty === state.isDirty &&
          !latest.isPending
        );
      })
    );
  }

  // Confirm once, await nonmutating policies, then revalidate and seal synchronously. A page-tab
  // departure lets retainable dirty owners keep their input, or reports that a tab close already
  // accepted discarding it; pending owners refuse either way.
  async function prepare(
    owner?: PageGuardOwner,
    target: PageGuardTarget = { kind: "local" },
    departure: PageGuardDeparture = ASK_EVERY_OWNER,
  ) {
    if (accepted) {
      return undefined;
    }
    retire();
    store.setState({ policyFailure: undefined });
    if (owner && !owners.has(owner)) {
      return undefined;
    }
    const selected = [...owners].filter((entry) =>
      owner ? entry === owner : entry.affects?.(target) !== false,
    );
    const approval: Approval = {
      entries: selected.map((entry) => {
        const state = entry.read();
        return {
          owner: entry,
          state,
          isRetained:
            departure.canRetain &&
            state.isDirty &&
            !state.isPending &&
            (entry.canRetain?.() ?? false),
        };
      }),
      cancelled: Promise.withResolvers<boolean>(),
      abort: new AbortController(),
      isConfirming: false,
    };
    current = approval;
    if (approval.entries.some(({ state }) => state.isPending)) {
      // A navigate() inside onSubmit runs while TanStack Form still reports isSubmitting, so it is
      // refused without a prompt; name the reason and the intended exit in development.
      if (import.meta.env.DEV && target.kind === "navigation") {
        console.warn(
          `Page guard refused navigation to ${target.next.href}: a protected form is still saving. ` +
            "To leave after a confirmed save, or from an explicit discard-and-leave control, " +
            "navigate with { ignoreBlocker: true }.",
        );
      }
      retire();
      return undefined;
    }
    const dirty = approval.entries.filter(
      ({ owner: entry, state, isRetained }) =>
        state.isDirty &&
        !isRetained &&
        !(departure.isDiscardAccepted && (entry.canRetain?.() ?? false)),
    );
    try {
      let confirmed = true;
      if (dirty.length > 0) {
        approval.isConfirming = true;
        try {
          confirmed = await Promise.race([
            confirm(
              dirty.flatMap(({ owner: entry }) => entry.name ?? []),
              approval.abort.signal,
            ),
            approval.cancelled.promise,
          ]);
        } finally {
          approval.isConfirming = false;
        }
      }
      if (!confirmed || !isCurrent(approval)) {
        if (current === approval) {
          retire();
        }
        return undefined;
      }
      // Registration can change while a policy awaits; keep this request's participant snapshot.
      const participants = [...policies];
      for (const policy of participants) {
        const allowed = await Promise.race([
          policy(target, approval.abort.signal),
          approval.cancelled.promise,
        ]);
        if (!allowed || !isCurrent(approval)) {
          if (current === approval) {
            retire();
          }
          return undefined;
        }
      }
    } catch (failure) {
      if (current === approval) {
        retire();
        store.setState({ policyFailure: failure ?? new Error("Page protection policy failed") });
      }
      return undefined;
    }
    store.setState({ isSealed: true });
    if (!isCurrent(approval)) {
      retire();
      return undefined;
    }
    return approval;
  }

  // Transfer ownership before remount or discard can unregister the original owners.
  function accept(approval: Approval) {
    if (!isCurrent(approval)) {
      return false;
    }
    current = undefined;
    accepted = approval;
    return true;
  }

  // Only an accepted matching navigation may discard the captured native sessions.
  function commit(approval: Approval) {
    if (!accept(approval)) {
      return false;
    }
    for (const { owner, state, isRetained } of approval.entries) {
      if (state.isDirty && !isRetained) {
        owner.discard();
      }
    }
    return true;
  }

  return {
    store,
    isSealed: () => store.getState().isSealed,
    // Whether the accepted departure keeps this owner's input with its tab, read as it unmounts.
    isRetained: (owner: PageGuardOwner) =>
      accepted?.entries.some((entry) => entry.owner === owner && entry.isRetained) ?? false,
    // Native menu cleanup can run before the confirmation popup mounts.
    isConfirming: () => current?.isConfirming ?? false,
    register(owner: PageGuardOwner) {
      retire();
      owners.add(owner);
      return () => {
        if (owners.delete(owner)) {
          retire();
        }
      };
    },
    registerPolicy(policy: PageGuardPolicy) {
      retire();
      policies.add(policy);
      return () => {
        if (policies.delete(policy)) {
          retire();
        }
      };
    },
    prepare,
    isCurrent,
    accept,
    commit,
    retire,
    finish,
    hasProtection: () =>
      [...owners].some((owner) => {
        const state = owner.read();
        return state.isDirty || state.isPending;
      }),
    // Without an owner, every owner affected by a local transition joins the decision.
    async runLocal(owner: PageGuardOwner | undefined, transition: () => void) {
      const approval = await prepare(owner, { kind: "local" });
      if (!approval) {
        return false;
      }
      // A failed commit still owns the sealed preparation and must release it.
      try {
        if (!commit(approval)) {
          return false;
        }
        transition();
        return true;
      } finally {
        finish(approval);
      }
    },
  };
}

export type PageGuardScope = ReturnType<typeof createPageGuardScope>;
export type PageGuardApproval = NonNullable<Awaited<ReturnType<PageGuardScope["prepare"]>>>;
