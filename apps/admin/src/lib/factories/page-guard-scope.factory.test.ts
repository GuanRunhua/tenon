import { FormApi } from "@tanstack/react-form";
import { afterEach, expect, it, vi } from "vite-plus/test";

import type {
  PageGuardLocation,
  PageGuardOwner,
  PageGuardTarget,
} from "#/lib/types/page-guard.types.ts";

import { createPageGuardScope } from "./page-guard-scope.factory.ts";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
});

// Exercise the registry with a real native Form rather than a parallel draft model.
function createOwner() {
  const form = new FormApi({ defaultValues: { name: "Original" } });
  cleanups.push(form.mount());
  let revision = 0;
  let previous = form.state.values;
  const subscription = form.store.subscribe((state) => {
    if (state.values !== previous) {
      previous = state.values;
      revision++;
    }
  });
  cleanups.push(() => subscription.unsubscribe());
  const owner: PageGuardOwner = {
    name: "Native form",
    read: () => ({
      session: form.store,
      revision,
      interactionRevision: 0,
      isDirty: !form.state.isDefaultValue,
      isPending: form.state.isSubmitting,
    }),
    discard: () => form.reset(),
  };
  return { form, owner };
}

it("supersedes an older local approval without applying its late decision or clearing the draft", async () => {
  const decisions: PromiseWithResolvers<boolean>[] = [];
  const scope = createPageGuardScope(() => {
    const decision = Promise.withResolvers<boolean>();
    decisions.push(decision);
    return decision.promise;
  });
  const { form, owner } = createOwner();
  cleanups.push(scope.register(owner));
  form.setFieldValue("name", "Draft");
  const transitions: string[] = [];
  const first = scope.runLocal(owner, () => transitions.push("Old"));
  const second = scope.runLocal(owner, () => transitions.push("New"));
  expect(await first).toBe(false);
  expect(form.state.values.name).toBe("Draft");
  decisions[1]?.resolve(true);
  expect(await second).toBe(true);
  decisions[0]?.resolve(true);
  // Anything the late decision could still run is a microtask; one macrotask drains them all.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(decisions).toHaveLength(2);
  expect(transitions).toStrictEqual(["New"]);
  expect(form.state.values.name).toBe("Original");
  expect(scope.isSealed()).toBe(false);
});

it("releases a sealed local preparation whose native owner changes before commit", async () => {
  const scope = createPageGuardScope(async () => true);
  const { form, owner } = createOwner();
  cleanups.push(scope.register(owner));
  const transitions: string[] = [];
  // A clean owner prepares synchronously; this edit lands before the awaited commit.
  const local = scope.runLocal(owner, () => transitions.push("Applied"));
  form.setFieldValue("name", "Changed before commit");
  expect(await local).toBe(false);
  expect(transitions).toStrictEqual([]);
  expect(form.state.values.name).toBe("Changed before commit");
  expect(scope.isSealed()).toBe(false);
});

it("reports a policy rejection without losing native values, including a rejected undefined value", async () => {
  const scope = createPageGuardScope(async () => true);
  const { form, owner } = createOwner();
  cleanups.push(scope.register(owner));
  form.setFieldValue("name", "Retained draft");
  cleanups.push(scope.registerPolicy(() => Promise.reject(undefined)));
  expect(await scope.runLocal(owner, () => form.reset())).toBe(false);
  expect(form.state.values.name).toBe("Retained draft");
  expect(scope.store.getState().policyFailure).toBeInstanceOf(Error);
  expect(scope.isSealed()).toBe(false);
});

it("warns in development when a saving form refuses a navigation, naming ignoreBlocker", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  cleanups.push(() => warn.mockRestore());
  const scope = createPageGuardScope(() => Promise.resolve(true));
  const save = Promise.withResolvers<void>();
  const form = new FormApi({ defaultValues: { name: "Original" }, onSubmit: () => save.promise });
  cleanups.push(form.mount());
  const owner: PageGuardOwner = {
    read: () => ({
      session: form.store,
      revision: 0,
      interactionRevision: 0,
      isDirty: false,
      isPending: form.state.isSubmitting,
    }),
    discard: () => form.reset(),
  };
  cleanups.push(scope.register(owner));
  const submission = form.handleSubmit();
  await vi.waitFor(() => expect(form.state.isSubmitting).toBe(true));
  const location = (href: string): PageGuardLocation => ({
    href,
    pathname: href,
    routeId: href,
    search: {},
  });
  const target: PageGuardTarget = {
    kind: "navigation",
    current: location("/new"),
    next: location("/records/1"),
  };
  // A navigate() from onSubmit lands here while the form still reports its submission.
  expect(await scope.prepare(undefined, target)).toBeUndefined();
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0]?.[0]).toContain("/records/1");
  expect(warn.mock.calls[0]?.[0]).toContain("{ ignoreBlocker: true }");
  // Only navigation has that exit, so refusing a local transition stays quiet.
  expect(await scope.prepare(undefined, { kind: "local" })).toBeUndefined();
  expect(warn).toHaveBeenCalledOnce();
  save.resolve();
  await submission;
});
