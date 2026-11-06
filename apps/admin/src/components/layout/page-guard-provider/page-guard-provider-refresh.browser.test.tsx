import { afterEach, expect, it, vi } from "vite-plus/test";

import { cleanups, openPrompts, PATH, renderOwners, resetHarness } from "#test/page-guard.tsx";

afterEach(resetHarness);

it("runs aggregate PageTabs preflight before the legacy prepare slot and remounts only after acceptance", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  await fixture.edit("ordinary-form");
  const legacy = vi.fn<() => Promise<boolean>>(async () => true);
  const unregister = fixture.store.getState().registerBeforeRefresh(legacy);
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(false);
  await refreshing;
  expect(legacy).not.toHaveBeenCalled();
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
  const accepted = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await accepted;
  expect(legacy).toHaveBeenCalledOnce();
  expect(fixture.pageMounts()).toBe(2);
  await expect.poll(() => fixture.owner("table-a").form.state.values.name).toBe("table-a");
  unregister();
});

const REFRESH_STAGES = ["legacy preparation", "route invalidation"] as const;
it.each(REFRESH_STAGES)(
  "rechecks every refresh approval after asynchronous %s before remount",
  async (stage) => {
    expect(REFRESH_STAGES).toHaveLength(2);
    const fixture = await renderOwners();
    await fixture.edit("table-a");
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const delay = async () => {
      entered.resolve();
      await release.promise;
    };
    const invalidate = vi.spyOn(fixture.router, "invalidate");
    if (stage === "legacy preparation") {
      cleanups.push(
        fixture.store.getState().registerBeforeRefresh(async () => {
          await delay();
          return true;
        }),
      );
    } else {
      fixture.routeLoad.run = delay;
    }
    const refreshing = fixture.store.getState().refreshTab(PATH);
    await expect.poll(() => openPrompts()).toHaveLength(1);
    await fixture.decide(true);
    await entered.promise;
    fixture.owner("ordinary-form").form.setFieldValue("name", "Newer ordinary draft");

    release.resolve();
    await refreshing;

    expect(fixture.pageMounts()).toBe(1);
    expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
    expect(fixture.owner("ordinary-form").form.state.values.name).toBe("Newer ordinary draft");
    expect(invalidate).toHaveBeenCalledTimes(stage === "legacy preparation" ? 0 : 1);
  },
);

it("releases a refresh seal on actual legacy preparation cancellation without clearing native drafts", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<boolean>();
  cleanups.push(
    fixture.store.getState().registerBeforeRefresh(async () => {
      entered.resolve();
      return release.promise;
    }),
  );
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await entered.promise;
  expect(fixture.scope.isSealed()).toBe(true);

  release.resolve(false);
  await refreshing;

  expect(fixture.scope.isSealed()).toBe(false);
  expect(fixture.pageMounts()).toBe(1);
  expect(fixture.owner("table-a").form.state.values.name).toBe("table-a draft");
});
