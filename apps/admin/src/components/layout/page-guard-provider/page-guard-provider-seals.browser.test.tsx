import { redirect } from "@tanstack/react-router";
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanups,
  listRead,
  openPrompts,
  OTHER,
  PATH,
  renderOwners,
  resetHarness,
} from "#test/page-guard.tsx";

afterEach(resetHarness);

it("seals real controls and both native submit and semantic Save entries until accepted Router resolution", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const release = Promise.withResolvers<void>();
  let isLoaderEntered = false;
  fixture.routeLoad.run = async () => {
    isLoaderEntered = true;
    await release.promise;
  };
  const navigation = fixture.router.navigate({ href: OTHER });

  await expect.poll(() => openPrompts()).toHaveLength(1);
  // Do not await an async act scope while its accepted Router loader is deliberately suspended.
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Discard", exact: true }),
  );
  await expect.poll(() => isLoaderEntered).toBe(true);
  expect(fixture.scope.isSealed()).toBe(true);
  const formElement = page.getByRole("form", { name: "table-a", exact: true }).element();
  const button = page
    .getByRole("form", { name: "table-a", exact: true })
    .getByRole("button", { name: "Save", exact: true })
    .element();
  const input = page.getByRole("textbox", { name: "table-a", exact: true }).element();
  if (
    !(formElement instanceof HTMLFormElement) ||
    !(button instanceof HTMLButtonElement) ||
    !(input instanceof HTMLInputElement)
  ) {
    throw new Error("Missing real sealed Form entries");
  }
  expect(input.matches(":disabled")).toBe(true);
  const before = fixture.owner("table-a").form.state.values;
  const attempts = fixture.owner("table-a").form.state.submissionAttempts;

  await userEvent.click(
    page
      .getByRole("form", { name: "table-a", exact: true })
      .getByRole("button", { name: "Save", exact: true }),
    { force: true },
  );
  formElement.requestSubmit();

  // A native submission counts its attempt synchronously; the write would follow validation.
  expect(fixture.owner("table-a").form.state.submissionAttempts).toBe(attempts);
  expect(fixture.writes.has("table-a")).toBe(false);
  expect(fixture.owner("table-a").form.state.values).toBe(before);

  release.resolve();
  await navigation;

  await expect.poll(() => fixture.scope.isSealed()).toBe(false);
  // No sealed submission wrote late, after its validation settled.
  expect(fixture.writes.has("table-a")).toBe(false);
  const releasedSave = page
    .getByRole("form", { name: "table-a", exact: true })
    .getByRole("button", { name: "Save", exact: true })
    .element();
  if (!(releasedSave instanceof HTMLButtonElement)) {
    throw new Error("Missing remounted semantic Save");
  }
  await userEvent.click(
    page
      .getByRole("form", { name: "table-a", exact: true })
      .getByRole("button", { name: "Save", exact: true }),
  );
  await expect.poll(() => fixture.writes.has("table-a")).toBe(true);
  const write = fixture.writes.get("table-a");
  if (!write) {
    throw new Error("Expected semantic Form submission after release");
  }
  write.resolve();
  await expect.poll(() => fixture.owner("table-a").form.state.isSubmitting).toBe(false);
});

it("releases an accepted navigation seal when the actual Router follows a loader redirect", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const redirected = "/__editable-guards/c";
  let redirects = 1;
  // Router follows the redirect without blockers and resolves only under the redirected href.
  fixture.routeLoad.run = async () => {
    if (redirects > 0) {
      redirects--;
      throw redirect({ href: redirected });
    }
  };
  void fixture.router.navigate({ href: OTHER });
  await fixture.decide(true);
  await expect.poll(() => fixture.router.state.location.pathname).toBe(redirected);
  await expect.poll(() => fixture.scope.isSealed()).toBe(false);
  await fixture.router.navigate({ href: PATH });
  expect(fixture.router.state.location.pathname).toBe(PATH);
});

const REGISTRATION_CHANGES = [
  "owner unregister",
  "owner register",
  "policy register",
  "policy unregister",
] as const;
it.each(REGISTRATION_CHANGES)(
  "Q34 accepted seal survives %s through actual Router resolution",
  async (mutation) => {
    expect(REGISTRATION_CHANGES).toHaveLength(4);
    const fixture = await renderOwners();
    if (mutation === "owner register") {
      await fixture.removeSecond();
    }
    const unregisterPolicy =
      mutation === "policy unregister" ? fixture.scope.registerPolicy(async () => true) : undefined;
    await fixture.edit("table-a");
    const release = Promise.withResolvers<void>();
    let entered = false;
    fixture.routeLoad.run = async () => {
      entered = true;
      await release.promise;
    };
    const navigation = fixture.router.navigate({ href: OTHER });

    await expect.poll(() => openPrompts()).toHaveLength(1);
    await userEvent.click(
      page.getByRole("alertdialog").getByRole("button", { name: "Discard", exact: true }),
    );
    await expect.poll(() => entered).toBe(true);
    try {
      expect(fixture.scope.isSealed()).toBe(true);
      if (mutation === "owner unregister") {
        await fixture.removeSecond();
      }
      if (mutation === "owner register") {
        await fixture.addSecond();
      }
      if (mutation === "policy register") {
        cleanups.push(fixture.scope.registerPolicy(async () => true));
      }
      if (mutation === "policy unregister") {
        unregisterPolicy?.();
      }
      expect(fixture.scope.isSealed()).toBe(true);
      const formElement = page.getByRole("form", { name: "table-a", exact: true }).element();
      const input = page.getByRole("textbox", { name: "table-a", exact: true }).element();
      const save = page
        .getByRole("form", { name: "table-a", exact: true })
        .getByRole("button", { name: "Save", exact: true })
        .element();
      if (
        !(formElement instanceof HTMLFormElement) ||
        !(input instanceof HTMLInputElement) ||
        !(save instanceof HTMLButtonElement)
      ) {
        throw new Error("Missing surviving native Form");
      }
      expect(input.matches(":disabled")).toBe(true);
      const before = fixture.owner("table-a").form.state.values;
      const attempts = fixture.owner("table-a").form.state.submissionAttempts;

      await userEvent.click(
        page
          .getByRole("form", { name: "table-a", exact: true })
          .getByRole("button", { name: "Save", exact: true }),
        { force: true },
      );
      formElement.requestSubmit();

      // A native submission counts its attempt synchronously; the write would follow validation.
      expect(fixture.owner("table-a").form.state.submissionAttempts).toBe(attempts);
      expect(fixture.owner("table-a").form.state.values).toBe(before);
      expect(fixture.writes.has("table-a")).toBe(false);
    } finally {
      release.resolve();
      await navigation;
    }
    await expect.poll(() => fixture.scope.isSealed()).toBe(false);
    // No sealed submission wrote late, after its validation settled.
    expect(fixture.writes.has("table-a")).toBe(false);
  },
);

it("Q34 stale finish cannot release a newer accepted seal owned by actual native Forms", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const firstRequest = fixture.scope.prepare(fixture.owner("table-a").owner, { kind: "local" });
  await fixture.decide(true);
  const first = await firstRequest;
  if (!first) {
    throw new Error("Missing first native approval");
  }
  expect(fixture.scope.commit(first)).toBe(true);
  fixture.scope.finish(first);
  await fixture.edit("table-a");
  const secondRequest = fixture.scope.prepare(fixture.owner("table-a").owner, { kind: "local" });
  await fixture.decide(true);
  const second = await secondRequest;
  if (!second) {
    throw new Error("Missing newer native approval");
  }
  expect(fixture.scope.commit(second)).toBe(true);
  fixture.scope.finish(first);
  expect(fixture.scope.isSealed()).toBe(true);
  fixture.scope.retire();
  expect(fixture.scope.isSealed()).toBe(true);
  fixture.scope.finish(second);
  expect(fixture.scope.isSealed()).toBe(false);
});

it("Q34 actual page disposal releases only its accepted transition and late loader completion is harmless", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const release = Promise.withResolvers<void>();
  let entered = false;
  let completed = false;
  fixture.routeLoad.run = async () => {
    entered = true;
    await release.promise;
    completed = true;
  };
  void fixture.router.navigate({ href: OTHER });
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Discard", exact: true }),
  );
  await expect.poll(() => entered).toBe(true);
  expect(fixture.scope.isSealed()).toBe(true);
  await fixture.unmount();
  expect(fixture.scope.isSealed()).toBe(false);
  expect(fixture.scope.hasProtection()).toBe(false);
  // No mounted Provider remains to acknowledge UI resolution; observe the real loader instead.
  release.resolve();
  await expect.poll(() => completed).toBe(true);
  expect(fixture.scope.isSealed()).toBe(false);
});

it("Q34 accepted refresh keeps its seal through remount owner cleanup until actual refetch finally releases", async () => {
  const fixture = await renderOwners();
  await fixture.edit("table-a");
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  listRead.hold = async () => {
    entered.resolve();
    await release.promise;
  };
  const refreshing = fixture.store.getState().refreshTab(PATH);
  await expect.poll(() => openPrompts()).toHaveLength(1);
  await fixture.decide(true);
  await entered.promise;
  try {
    expect(fixture.pageMounts()).toBe(2);
    expect(fixture.scope.isSealed()).toBe(true);
    await fixture.removeSecond();
    const unregister = fixture.scope.registerPolicy(async () => true);
    unregister();
    expect(fixture.scope.isSealed()).toBe(true);
  } finally {
    release.resolve();
    await refreshing;

    listRead.hold = undefined;
  }
  expect(fixture.scope.isSealed()).toBe(false);
});
