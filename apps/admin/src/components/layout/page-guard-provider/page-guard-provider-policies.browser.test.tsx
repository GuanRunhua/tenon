import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanups,
  INITIAL,
  openPrompts,
  PATH,
  renderOwners,
  resetHarness,
} from "#test/page-guard.tsx";

afterEach(resetHarness);

it("retires only the removed owner's waiting request and ignores its late confirmation", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  await fixture.edit("table-b");
  await fixture.edit("ordinary-form");
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.removeSecond();
  await refreshing;
  expect(openPrompts()).toHaveLength(0);
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  const next = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(false);
  await next;
  expect(fixture.owner("ordinary-form").form.state.values.name).toBe("ordinary-form draft");
});

it("rejects an approval after a native owner starts saving while the confirmation is open", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  const submitting = fixture.owner("table-a").form.handleSubmit();

  await expect.poll(() => fixture.owner("table-a").form.state.isSubmitting).toBe(true);
  await fixture.decide(true);
  await refreshing;
  expect(fixture.pageMounts()).toBe(1);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected pending write");
  }

  write.resolve();
  await submitting;
});

it("keeps every draft if a cooperative async policy declines after shared approval", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  await fixture.edit("ordinary-form");
  const unregister = fixture.scope.registerPolicy(async () => false);
  cleanups.push(unregister);
  const navigation = fixture.table("url").setSearch({ q: "Later-blocked" });
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await navigation;
  expect(fixture.router.history.location.href).toBe(INITIAL);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  expect(fixture.owner("ordinary-form").form.state.values.name).toBe("ordinary-form draft");
  await fixture.router.invalidate({ sync: true });
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  expect(fixture.owner("ordinary-form").form.state.values.name).toBe("ordinary-form draft");
});

it("retires a waiting real Router approval when only an actual NumberInput raw draft changes", async () => {
  const fixture = await renderOwners();
  const amountField = page.getByRole("textbox", { name: "Amount", exact: true });
  const amount = amountField.element();
  if (!(amount instanceof HTMLInputElement)) {
    throw new Error("Expected native NumberInput");
  }
  const owner = fixture.owner("table-a");
  // A real dirty name keeps the owner's dirty predicate true across raw-only number changes.
  await fixture.edit("table-a");
  const entered = Promise.withResolvers<void>();
  const decision = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.scope.registerPolicy(async () => {
      entered.resolve();
      return decision.promise;
    }),
  );

  const navigation = fixture.table("url").setSearch({ q: "Must-not-commit" });

  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await entered.promise;
  expect(openPrompts()).toHaveLength(0);
  const policyEntry = owner.owner.read();
  const canonical = owner.form.state.values;
  try {
    // Start unfinished input after confirmation: native NumberInput blur clears a prior draft.
    await userEvent.tripleClick(amountField);
    await userEvent.keyboard("-");
    await expect.element(amountField).toHaveValue("-");
    const first = owner.owner.read();
    expect(amount.value).toBe("-");
    expect(canonical.amount).toBe(9);
    expect(owner.form.state.values).toBe(canonical);
    expect(first.revision).toBe(policyEntry.revision);
    expect(first.isDirty).toBe(policyEntry.isDirty);
    expect(first.interactionRevision).toBeGreaterThan(policyEntry.interactionRevision);
    await userEvent.keyboard(".");
    await expect.element(amountField).toHaveValue("-.");
    const second = owner.owner.read();
    expect(amount.value).toBe("-.");
    expect(owner.form.state.values).toBe(canonical);
    expect(owner.form.state.values.amount).toBe(9);
    // Counterfactual: neither native model revision nor the dirty flag distinguishes these inputs.
    expect(second.revision).toBe(policyEntry.revision);
    expect(second.revision).toBe(first.revision);
    expect(second.isDirty).toBe(policyEntry.isDirty);
    expect(second.isDirty).toBe(first.isDirty);
    expect(second.interactionRevision).toBeGreaterThan(first.interactionRevision);
  } finally {
    decision.resolve(true);
    await navigation;
  }
  expect(fixture.router.history.location.href).toBe(INITIAL);
  expect(fixture.scope.isSealed()).toBe(false);
  expect(amount.value).toBe("-.");
  expect(owner.form.state.values).toBe(canonical);
  expect(fixture.pageMounts()).toBe(1);
});

it("cooperative async policy revalidates changed and pending owners before its sole blocker accepts", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const laterEntered = Promise.withResolvers<void>();
  const laterDecision = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.scope.registerPolicy(async () => {
      laterEntered.resolve();
      return laterDecision.promise;
    }),
  );
  const navigation = fixture.table("url").setSearch({ q: "Must-remain-original" });
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await laterEntered.promise;
  fixture.owner("table-a").form.setFieldValue("name", "Draft after shared approval");
  const semanticSave = page
    .getByRole("form", { name: "table-a", exact: true })
    .getByRole("button", { name: "Save", exact: true });
  await userEvent.click(semanticSave);
  await expect.poll(() => fixture.owner("table-a").form.state.isSubmitting).toBe(true);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected actual pending native submit");
  }
  try {
    laterDecision.resolve(true);
    await navigation;

    // Require the agreed protection; this remains a normal failing test if history already commits.
    expect(fixture.router.history.location.href).toBe(INITIAL);
    expect(fixture.owner("table-a").form.state.values.name).toBe("Draft after shared approval");
  } finally {
    write.resolve();
    await expect.poll(() => fixture.owner("table-a").form.state.isSubmitting).toBe(false);
  }
});

it("retires cooperative policies on owner cleanup and ignores their late acceptance", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-b");
  const entered = Promise.withResolvers<AbortSignal>();
  const decision = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.scope.registerPolicy(async (_target, signal) => {
      entered.resolve(signal);
      return decision.promise;
    }),
  );
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  const signal = await entered.promise;
  await fixture.removeSecond();
  await refreshing;
  expect(signal.aborted).toBe(true);
  expect(fixture.scope.isSealed()).toBe(false);
  decision.resolve(true);
  expect(fixture.pageMounts()).toBe(1);
});
