import { beforeEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  cancel,
  capture,
  feedback,
  field,
  input,
  renderRow,
  requestSave,
  resetHarness,
  save,
  summary,
  type,
} from "#test/editable-row-form.tsx";
import type { WriteModel } from "#test/editable-row-form.tsx";

beforeEach(() => {
  resetHarness();
});

it("mounts one real native row Form, submits only caller-selected write fields and keeps valid table ancestry", async () => {
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  await renderRow({ onWrite: (value) => writes.push(value), onExit: (value) => exits.push(value) });
  await expect.element(field("name")).toHaveValue("Entry");
  expect(document.querySelectorAll("form")).toHaveLength(1);
  expect(document.querySelector("form form")).toBeNull();
  expect(input("name").closest("td")?.closest("tr")?.parentElement?.tagName).toBe("TBODY");
  expect(input("name").form).toBe(document.querySelector("form"));
  expect(capture().form.store.get().values).toStrictEqual({
    name: "Entry",
    budget: 7,
    memo: "",
    enabled: true,
    localOnly: "kept in complete Form model",
  });
  await type("name", "Changed");
  await requestSave();
  expect(writes).toStrictEqual([{ id: "a", displayName: "Changed", budget: 7 }]);
  expect(exits).toStrictEqual(["one"]);
});

it("does not mistake normal settlement/native success for explicit false, thrown, reported or unconfirmed outcomes", async () => {
  const modes = ["false", "throw", "report", "unconfirmed"] as const;
  expect(modes).toHaveLength(4);
  for (const mode of modes) {
    const exits: string[] = [];
    await renderRow({ session: mode, mode, onExit: (value) => exits.push(value) });
    await type("name", "Changed");
    await requestSave();
    expect(exits).toStrictEqual([]);
    await expect.element(field("name")).toHaveValue("Changed");
    await expect.element(save).toBeEnabled();
    const fieldFailed = mode === "throw" || mode === "report";
    await expect
      .element(field("name"))
      .toHaveAttribute("aria-invalid", fieldFailed ? "true" : "false");
    expect(feedback("name").includes("This email address is already in use.")).toBe(fieldFailed);
    await expect
      .poll(summary)
      .toBe(
        mode === "unconfirmed"
          ? "Please review the form errors.We could not confirm the result. Refresh to check before submitting again."
          : "",
      );
  }
});

it("locks actual fields and duplicate save/Cancel while an actual managed business callback is pending", async () => {
  const wait = Promise.withResolvers<void>();
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  await renderRow({
    waitForWrite: wait.promise,
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
  });
  await type("name", "Changed");
  const pending = capture().requestSave();
  // Native async submit validation runs first, so the write starts a few ticks later.
  await expect.poll(() => writes).toHaveLength(1);
  await expect.element(field("name")).toHaveAttribute("readonly");
  await expect.element(save).toBeDisabled();
  await expect.element(cancel).toBeDisabled();
  // A real press on the disabled Cancel; Playwright would otherwise wait for it to enable.
  await userEvent.click(cancel, { force: true });
  expect(exits).toStrictEqual([]);
  // Typing into the read-only field changes nothing.
  input("name").focus();
  await userEvent.keyboard(" Late edit");
  await expect.element(field("name")).toHaveValue("Changed");
  expect(capture().form.store.get().values.name).toBe("Changed");
  await requestSave();
  expect(writes).toHaveLength(1);
  wait.resolve();
  await pending;
  expect(exits).toStrictEqual(["one"]);
});

it("retires the old native async-validation attempt on a new keyed session without writing or closing it", async () => {
  const wait = Promise.withResolvers<unknown>();
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  await renderRow({
    session: "old",
    waitForValidation: wait.promise,
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
  });
  await type("name", "Old draft");
  const oldAttempt = capture().requestSave();
  expect(writes).toStrictEqual([]);
  await renderRow({
    session: "new",
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
  });
  await expect
    .poll(() => document.querySelector("[data-session]")?.getAttribute("data-session"))
    .toBe("new");
  await type("name", "New draft");
  await requestSave();
  wait.resolve(undefined);
  await oldAttempt;
  expect(writes).toStrictEqual([{ id: "a", displayName: "New draft", budget: 7 }]);
  expect(exits).toStrictEqual(["new"]);
});

it("does not let an old dispatched write release or complete a newer pending editor", async () => {
  const oldWait = Promise.withResolvers<void>();
  const newWait = Promise.withResolvers<void>();
  const exits: string[] = [];
  await renderRow({
    session: "old",
    waitForWrite: oldWait.promise,
    onExit: (value) => exits.push(value),
  });
  await type("name", "Old draft");
  const oldAttempt = capture().requestSave();
  await renderRow({
    session: "new",
    waitForWrite: newWait.promise,
    onExit: (value) => exits.push(value),
  });
  await expect
    .poll(() => document.querySelector("[data-session]")?.getAttribute("data-session"))
    .toBe("new");
  await type("name", "New draft");
  const newAttempt = capture().requestSave();
  await expect.element(save).toBeDisabled();
  oldWait.resolve();
  await oldAttempt;
  await expect.element(save).toBeDisabled();
  await expect.element(field("name")).toHaveAttribute("readonly");
  expect(exits).toStrictEqual([]);
  newWait.resolve();
  await newAttempt;
  expect(exits).toStrictEqual(["new"]);
});

it("retains the draft/baseline while eligibility or confirmed deletion blocks new saves", async () => {
  const writes: WriteModel[] = [];
  await renderRow({ onWrite: (value) => writes.push(value) });
  await type("name", "Preserved");
  await renderRow({ editable: false, onWrite: (value) => writes.push(value) });
  await expect.element(field("name")).toHaveAttribute("readonly");
  await expect.element(field("name")).toHaveValue("Preserved");
  await requestSave();
  expect(writes).toStrictEqual([]);
  await renderRow({ editable: true, deleted: true, onWrite: (value) => writes.push(value) });
  await requestSave();
  expect(writes).toStrictEqual([]);
  await renderRow({ editable: true, onWrite: (value) => writes.push(value) });
  await expect.element(field("name")).toHaveValue("Preserved");
  await expect.element(save).toBeEnabled();
  await requestSave();
  expect(writes).toHaveLength(1);
});

it("lets business own a post-ACK refresh failure without repeating the confirmed write", async () => {
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  let recoveries = 0;
  await renderRow({
    mode: "post-ack",
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
    onRecovery: () => {
      recoveries += 1;
    },
  });
  await type("name", "Changed");
  await requestSave();
  // A second request after the completed row has rendered writes nothing.
  await expect
    .poll(() => document.querySelector("[data-session]")?.getAttribute("data-completed"))
    .toBe("true");
  await requestSave();
  expect(writes).toHaveLength(1);
  expect(recoveries).toBe(1);
  expect(exits).toStrictEqual(["one"]);
  await expect.poll(summary).toBe("");
});

it("keeps real Cancel reachable after edit-only eligibility loss or confirmed deletion", async () => {
  const exits: string[] = [];
  const locks = [{ editable: false }, { deleted: true }];
  expect(locks).toHaveLength(2);
  for (const [index, lock] of locks.entries()) {
    const session = `cancel-${index}`;
    await renderRow({ session, onExit: (value) => exits.push(value) });
    await type("name", "Inspectable draft");
    await renderRow({ session, ...lock, onExit: (value) => exits.push(value) });
    await expect.element(field("name")).toHaveAttribute("readonly");
    await expect.element(cancel).toBeEnabled();
    await userEvent.click(cancel);
    await expect.poll(() => exits).toContain(session);
  }
  expect(exits).toStrictEqual(["cancel-0", "cancel-1"]);
});
