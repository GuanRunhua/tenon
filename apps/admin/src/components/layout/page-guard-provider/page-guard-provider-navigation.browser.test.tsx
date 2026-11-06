import { afterEach, expect, it } from "vite-plus/test";

import {
  cleanups,
  GENERIC_ERROR,
  INITIAL,
  openPrompts,
  OTHER,
  PATH,
  promptButton,
  recordMessages,
  renderOwners,
  resetHarness,
} from "#test/page-guard.tsx";

afterEach(resetHarness);

it("keeps all three native drafts and the applied URL when the aggregate Router decision declines", async () => {
  const fixture = await renderOwners();
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    await fixture.edit(name);
  }
  void fixture.table("url").setSearch({ q: "Changed" });
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await expect.poll(() => document.activeElement).toBe(promptButton(false));
  await fixture.decide(false);
  await expect.poll(() => fixture.router.history.location.href).toBe(INITIAL);
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    expect(fixture.owner(name).form.state.values.name).toBe(`${name} draft`);
  }
});

it("commits all three native resets only after Router accepts, once, while retaining foreign query/hash", async () => {
  const fixture = await renderOwners();
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    await fixture.edit(name);
  }
  void fixture.table("url").setSearch({ q: "Changed" });
  await expect.poll(() => openPrompts()).toHaveLength(1);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  await fixture.decide(true);
  await expect.poll(() => fixture.router.state.location.search.q).toBe("Changed");
  expect(
    new URL(fixture.router.history.location.href, "http://localhost").searchParams.get("foreign"),
  ).toBe("kept");
  expect(fixture.router.state.location.hash).toBe("anchor");
  for (const name of ["table-a", "table-b", "ordinary-form"]) {
    expect(fixture.owner(name).form.state.values.name).toBe(name);
  }
});

it("protects a callback-owned local transition and only discards the chosen native table", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  await fixture.edit("table-b");
  let applications = 0;
  const seals: boolean[] = [];
  const apply = () => {
    applications++;
    seals.push(fixture.scope.isSealed());
  };
  const local = fixture.scope.runLocal(fixture.owner("table-a").owner, apply);

  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(false);
  expect(await local).toBe(false);
  expect(applications).toBe(0);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  expect(fixture.owner("table-b").form.state.values.name).toBe("table-b draft");
  expect(fixture.table("memory").search.q).toBeUndefined();
  const next = fixture.scope.runLocal(fixture.owner("table-a").owner, apply);

  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  expect(await next).toBe(true);
  expect(applications).toBe(1);
  expect(seals).toStrictEqual([true]);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a");
  expect(fixture.owner("table-b").form.state.values.name).toBe("table-b draft");
  expect(fixture.router.history.location.href).toBe(INITIAL);
});

it("blocks application navigation and PageTabs refresh while an actual native submit is pending", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const submitting = fixture.owner("table-a").form.handleSubmit();

  await expect.poll(() => fixture.owner("table-a").form.state.isSubmitting).toBe(true);
  void fixture.router.navigate({ href: OTHER });
  await fixture.store.getState().refreshTab(PATH);
  expect(openPrompts()).toHaveLength(0);
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.router.history.location.href).toBe(INITIAL);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected pending write");
  }

  write.resolve();
  await submitting;

  expect(fixture.owner("table-a").form.state.isSubmitting).toBe(false);
});

it("uses the installed native browser-history unload handler only for live dirty or pending owners", async () => {
  const fixture = await renderOwners(true);
  function isUnloadPrevented() {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  expect(isUnloadPrevented()).toBe(false);
  await fixture.edit("table-a");
  expect(isUnloadPrevented()).toBe(true);
  fixture.owner("table-a").form.setFieldValue("name", "table-a");
  expect(isUnloadPrevented()).toBe(false);
  const submitting = fixture.owner("table-a").form.handleSubmit();

  await expect.poll(() => fixture.owner("table-a").form.state.isSubmitting).toBe(true);
  expect(isUnloadPrevented()).toBe(true);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected native write");
  }

  write.resolve();
  await submitting;

  expect(isUnloadPrevented()).toBe(false);
  await fixture.edit("ordinary-form");
  expect(isUnloadPrevented()).toBe(true);
  await fixture.unmount();
  expect(fixture.scope.hasProtection()).toBe(false);
  expect(isUnloadPrevented()).toBe(false);
});

it("reports a rejected async policy explicitly while preserving URL and drafts and retiring the decision", async () => {
  const fixture = await renderOwners();
  const messages = recordMessages();
  await fixture.edit("table-a");
  const failure = new Error("Policy unavailable");
  const unregister = fixture.scope.registerPolicy(async () => {
    throw failure;
  });
  cleanups.push(unregister);
  void fixture.table("url").setSearch({ q: "Rejected policy" });
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await expect.poll(() => messages).toStrictEqual([GENERIC_ERROR]);
  expect(fixture.scope.isSealed()).toBe(false);
  expect(fixture.router.history.location.href).toBe(INITIAL);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  // The next decision retires the reported failure, so the same failure is reported again.
  void fixture.table("url").setSearch({ q: "Rejected again" });
  await fixture.decide(true);
  await expect.poll(() => messages).toStrictEqual([GENERIC_ERROR, GENERIC_ERROR]);
  unregister();
  const next = fixture.table("url").setSearch({ q: "Recovered" });
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await next;
  expect(fixture.router.state.location.search.q).toBe("Recovered");
  expect(messages).toHaveLength(2);
});
