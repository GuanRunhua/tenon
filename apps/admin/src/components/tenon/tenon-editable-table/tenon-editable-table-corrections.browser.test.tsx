import { defaultStringifySearch } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import type { PageGuardApproval } from "#/lib/factories/page-guard-scope.factory.ts";
import {
  button,
  decide,
  editButton,
  editor,
  mount,
  namedInput,
  prompt,
  region,
  setUpEditableTable,
  tearDownEditableTable,
  type,
} from "#test/editable-table.tsx";

beforeEach(async () => {
  await setUpEditableTable();
});
afterEach(() => {
  tearDownEditableTable();
});

it("preserves both URL table drafts during exact issued automatic correction while saving, but raw navigation stays protected", async () => {
  const app = await mount({ second: true, initial: "/records?page=2&foreign=kept#anchor" });
  await userEvent.click(editButton("a", region("First")));
  await type(namedInput("a Name"), "First retained");
  await userEvent.click(editButton("b", region("Second")));
  await type(namedInput("b Name"), "Second retained");
  const hold = Promise.withResolvers<void>();
  app.waitWrite(hold.promise);
  await userEvent.click(button("Save", region("First")));
  await expect.poll(() => app.writes.mock.calls).toHaveLength(1);
  await app.correction(1);
  await expect.poll(() => app.router.state.location.search).not.toHaveProperty("page");
  expect(prompt.query()).toBeNull();
  expect(namedInput("a Name").value).toBe("First retained");
  expect(namedInput("b Name").value).toBe("Second retained");
  expect(app.router.state.location.href).toContain("foreign=kept");
  expect(app.router.state.location.hash).toBe("anchor");
  // A raw navigation during the save is held without a prompt.
  void app.router.navigate({ href: `/records${defaultStringifySearch({ q: "Raw change" })}` });
  await expect.poll(() => app.router.state.status).toBe("idle");
  expect(app.router.state.location.search).not.toHaveProperty("q");
  hold.resolve();
  await expect.poll(() => document.querySelectorAll("[data-editable-cancel]").length).toBe(1);
  void app.router.navigate({ href: `/records${defaultStringifySearch({ q: "Raw change" })}` });
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(app.router.state.location.search).not.toHaveProperty("q");
  expect(namedInput("b Name").value).toBe("Second retained");
});

it("keeps foreign ordinary Form policies in exact automatic correction while excluding only row predicates", async () => {
  const app = await mount({ ordinary: true, initial: "/records?page=2" });
  await userEvent.click(editButton());
  await type(editor(), "Read retained");
  await type(namedInput("Ordinary note"), "Foreign draft");
  void app.correction(1);
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  expect(app.router.state.location.search).toHaveProperty("page", 2);
  expect(editor().value).toBe("Read retained");
  expect(namedInput("Ordinary note").value).toBe("Foreign draft");
});

it("reconciles the latest fresh automatic URL correction after the matching shared seal releases without discarding the draft", async () => {
  const app = await mount({ initial: "/records?page=2" });
  await userEvent.click(editButton());
  await type(editor(), "Held read draft");
  const input = editor();
  const scope = app.guard();
  let approved: PageGuardApproval | undefined;
  void scope.prepare(undefined, { kind: "refresh" }).then((approval) => {
    if (!approval || !scope.accept(approval)) {
      throw new Error("Expected accepted native refresh phase");
    }
    approved = approval;
  });
  await decide(true);
  await expect.poll(() => scope.isSealed()).toBe(true);
  await app.correction(1);
  await expect.poll(() => app.get().query.data?.pagination.page).toBe(1);
  expect(app.router.state.location.search).toHaveProperty("page", 2);
  expect(editor()).toBe(input);
  expect(input.value).toBe("Held read draft");
  if (!approved) {
    throw new Error("Missing owned refresh approval");
  }
  scope.finish(approved);
  await expect.poll(() => app.router.state.location.search).not.toHaveProperty("page");
  expect(prompt.query()).toBeNull();
  expect(editor()).toBe(input);
  expect(input.value).toBe("Held read draft");
  expect(app.writes).not.toHaveBeenCalled();
});

it("uses the latest fresh response at seal release instead of replaying an obsolete page correction", async () => {
  const app = await mount({ initial: "/records?page=2" });
  const scope = app.guard();
  const approval = await scope.prepare(undefined, { kind: "refresh" });
  if (!approval || !scope.accept(approval)) {
    throw new Error("Expected refresh acceptance");
  }
  await app.correction(1);
  await expect.poll(() => app.get().query.data?.pagination.page).toBe(1);
  await app.correction(2);
  await expect.poll(() => app.get().query.data?.pagination.page).toBe(2);
  scope.finish(approval);
  await expect.poll(() => scope.isSealed()).toBe(false);
  await expect.poll(() => app.router.state.status).toBe("idle");
  expect(app.router.state.location.search).toHaveProperty("page", 2);
  expect(prompt.query()).toBeNull();
  expect(app.writes).not.toHaveBeenCalled();
});

it("does not replay a read correction after its original controller unmounts before seal release", async () => {
  const app = await mount({ initial: "/records?page=2" });
  const scope = app.guard();
  const approval = await scope.prepare(undefined, { kind: "refresh" });
  if (!approval || !scope.accept(approval)) {
    throw new Error("Expected refresh acceptance");
  }
  await app.correction(1);
  await expect.poll(() => app.get().query.data?.pagination.page).toBe(1);
  await app.screen.unmount();
  scope.finish(approval);
  await expect.poll(() => scope.isSealed()).toBe(false);
  await expect.poll(() => app.router.state.status).toBe("idle");
  expect(app.router.history.location.href).toBe("/records?page=2");
  expect(app.writes).not.toHaveBeenCalled();
});
