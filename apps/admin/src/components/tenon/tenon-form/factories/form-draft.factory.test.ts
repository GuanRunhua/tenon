import { expect, it, vi } from "vite-plus/test";

import { createFormDraftOwner } from "./form-draft.factory.ts";

it("publishes local draft-to-draft revisions while readers query the live probe", () => {
  const owner = createFormDraftOwner({});
  let text = "";
  const listener = vi.fn<() => void>();
  owner.subscribe(listener);
  const registration = owner.register("amount", {
    hasDraft: () => text !== "",
    reportDraft: () => {},
  });
  expect(owner.getRevision()).toBe(0);
  text = "-";
  registration.notify();
  const revision = owner.getRevision();
  text = "-.";
  registration.notify();
  expect(owner.getRevision()).toBeGreaterThan(revision);
  expect(owner.hasDraft("amount")).toBe(true);
  text = "";
  registration.notify();
  expect(owner.hasAnyDraft()).toBe(false);
  expect(listener).toHaveBeenCalledTimes(3);
});

it("ignores retired same-name notifications and cleanup without removing the replacement", () => {
  const owner = createFormDraftOwner({});
  const first = owner.register("amount", { hasDraft: () => true, reportDraft: () => {} });
  const next = owner.register("amount", { hasDraft: () => false, reportDraft: () => {} });
  const revision = owner.getRevision();
  first.notify();
  first.unregister();
  expect(owner.getRevision()).toBe(revision);
  expect(owner.entries()).toHaveLength(1);
  next.unregister();
  expect(owner.entries()).toHaveLength(0);
  const retired = owner.getRevision();
  next.notify();
  next.unregister();
  expect(owner.getRevision()).toBe(retired);
});

it("keeps same-name Forms and subscription retirement independent", () => {
  const first = createFormDraftOwner({});
  const second = createFormDraftOwner({});
  const listener = vi.fn<() => void>();
  const unsubscribe = first.subscribe(listener);
  const registration = first.register("amount", { hasDraft: () => true, reportDraft: () => {} });
  expect(first.store).not.toBe(second.store);
  expect(second.hasAnyDraft()).toBe(false);
  expect(second.getRevision()).toBe(0);
  unsubscribe();
  registration.notify();
  expect(listener).toHaveBeenCalledTimes(1);
});
