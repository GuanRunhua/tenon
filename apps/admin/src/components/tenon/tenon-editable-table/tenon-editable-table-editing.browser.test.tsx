import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { message } from "#/lib/instances/message.instance.ts";
import {
  A,
  B,
  button,
  editButton,
  editor,
  isEditing,
  mount,
  named,
  namedInput,
  pressKeepingFocus,
  response,
  setUpEditableTable,
  tearDownEditableTable,
  type,
  typeNumber,
} from "#test/editable-table.tsx";
import type { Page } from "#test/editable-table.tsx";

beforeEach(async () => {
  await setUpEditableTable();
});
afterEach(() => {
  tearDownEditableTable();
  vi.restoreAllMocks();
});

it("uses the actual public entry with native baseline equality, complete projection and one completion", async () => {
  const app = await mount();
  const success = vi.spyOn(message, "success");
  await userEvent.click(editButton());
  await expect.element(button("Save")).toBeDisabled();
  await type(editor(), "Changed");
  await expect.element(button("Save")).toBeEnabled();
  await type(editor(), "Alpha");
  await expect.element(button("Save")).toBeDisabled();
  // Enter on an unchanged row writes nothing.
  await userEvent.keyboard("{Enter}");
  expect(app.writes).not.toHaveBeenCalled();
  await type(editor(), "Saved");
  await userEvent.click(button("Save"));
  await expect.poll(() => isEditing()).toBe(false);
  expect(app.writes).toHaveBeenCalledExactlyOnceWith("a", {
    name: "Saved",
    budget: 7,
    appointment: A.appointment,
    memo: "",
    localOnly: "complete native model",
  });
  expect(success).toHaveBeenCalledOnce();
});

it("retains native control identity/draft through same-ID reads, absence, settled empty, error and reappearance without count fabrication", async () => {
  const app = await mount({ loadingDelayMs: 125 });
  await userEvent.click(editButton());
  const name = editor();
  const budget = namedInput("a Budget");
  await typeNumber(budget, "-");
  await expect.element(button("Save")).toBeEnabled();
  const pending = Promise.withResolvers<Page>();
  app.request.mockReturnValueOnce(pending.promise);
  const started = performance.now();
  void app.get().query.refetch();
  await expect.poll(() => app.get().query.isFetching).toBe(true);
  expect(namedInput("a Budget")).toBe(budget);
  expect(budget.value).toBe("-");
  expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  // The refresh bar over the kept rows stays hidden until the configured delay has passed.
  const progress = document.querySelector('[data-slot="table-progress"]')?.firstElementChild;
  if (!progress) {
    throw new Error("Expected the refresh progress bar");
  }
  expect(getComputedStyle(progress).visibility).toBe("hidden");
  await expect.poll(() => getComputedStyle(progress).visibility, { interval: 5 }).toBe("visible");
  expect(performance.now() - started).toBeGreaterThanOrEqual(125);
  pending.resolve(response([A, B]));
  await expect.poll(() => app.get().query.isFetching).toBe(false);
  expect(document.querySelector('[data-slot="table-progress"]')).toBeNull();
  app.rows([{ ...A, name: "Remote" }, B]);
  await expect.poll(() => app.get().query.data?.items[0]?.name).toBe("Remote");
  expect(editor()).toBe(name);
  expect(name.value).toBe("Alpha");
  expect(namedInput("a Budget")).toBe(budget);
  expect(budget.value).toBe("-");
  app.rows([B]);
  await expect.poll(() => app.get().query.data?.items.map((row) => row.id)).toStrictEqual(["b"]);
  await expect
    .poll(
      () =>
        [...document.querySelectorAll('[data-slot="editable-table-field"]')].filter((field) =>
          field
            .querySelector("p:not([hidden])")
            ?.textContent?.includes("outside the current results"),
        ).length,
    )
    .toBe(1);
  expect(editor()).toBe(name);
  // The total stays the server's, not a count of the rows on screen.
  await expect.element(page.getByText("Total: 80", { exact: true })).toBeVisible();
  app.rows([]);
  await expect.poll(() => app.get().query.data?.items).toStrictEqual([]);
  expect(editor()).toBe(name);
  app.failRead();
  await app.get().query.refetch();
  expect(editor()).toBe(name);
  app.rows([A, B]);
  await expect.poll(() => app.get().query.data?.items).toStrictEqual([A, B]);
  expect(editor()).toBe(name);
  expect(document.querySelectorAll("[data-editable-cancel]")).toHaveLength(1);
  await expect.element(button("Save")).toBeEnabled();
  // The unfinished budget still blocks the save; focus stays in it so it stays unfinished.
  await pressKeepingFocus(button("Save"));
  await expect.element(named("a Budget")).toHaveAttribute("aria-invalid", "true");
  expect(app.writes).not.toHaveBeenCalled();
});

for (const mode of ["false", "throw", "report", "unknown"] as const) {
  it(`keeps the actual native editor after ${mode} business outcome`, async () => {
    const app = await mount();
    app.setMode(mode);
    await userEvent.click(editButton());
    const input = editor();
    await type(input, "Draft");
    const save = button("Save").element();
    await userEvent.click(button("Save"));
    await expect.poll(() => app.writes.mock.calls).toHaveLength(1);
    await expect.poll(() => save.getAttribute("aria-busy")).toBe("false");
    expect(editor()).toBe(input);
    expect(input.value).toBe("Draft");
    await expect
      .poll(() => document.body.textContent?.includes("Refresh to check before submitting again"))
      .toBe(mode === "unknown");
    await userEvent.click(button("Cancel"));
    await expect.poll(() => isEditing()).toBe(false);
    expect(app.writes).toHaveBeenCalledOnce();
  });
}

it("blocks Save/Cancel/Enter/query/stale input synchronously through validation and write pending while business portals remain usable", async () => {
  const app = await mount();
  const validation = Promise.withResolvers<unknown>();
  const write = Promise.withResolvers<void>();
  app.waitValidation(validation.promise);
  app.waitWrite(write.promise);
  await userEvent.click(editButton());
  await type(editor(), "Pending");
  // Two presses in quick succession, then Enter, Cancel and a query change during validation.
  await userEvent.dblClick(button("Save"));
  editor().focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.click(button("Cancel"), { force: true });
  void app.get().setSearch({ q: "blocked" });
  expect(app.writes).not.toHaveBeenCalled();
  await expect.element(button("Cancel")).toBeDisabled();
  expect(app.router.state.location.href).toBe("/records");
  // Late text from an input method cannot change the pending row.
  const inputs: InputEvent[] = [];
  const record = (event: InputEvent) => inputs.push(event);
  document.addEventListener("beforeinput", record, { capture: true });
  editor().focus();
  await cdp().send("Input.insertText", { text: "x" });
  document.removeEventListener("beforeinput", record, { capture: true });
  expect(inputs.length).toBeGreaterThan(0);
  expect(inputs.every((event) => event.defaultPrevented)).toBe(true);
  expect(editor().value).toBe("Pending");
  validation.resolve(undefined);
  await expect.poll(() => app.writes.mock.calls).toHaveLength(1);
  void app.router.navigate({ href: "/other" });
  await expect.poll(() => app.router.state.status).toBe("idle");
  expect(app.router.state.location.pathname).toBe("/records");
  write.resolve();
  await expect.poll(() => isEditing()).toBe(false);
  expect(app.writes).toHaveBeenCalledOnce();
  expect(app.get().search.q).toBeUndefined();
});

it("retains unfinished number and staged DateTime draft through live permission revoke/restore and explicit deletion", async () => {
  const app = await mount();
  await userEvent.click(editButton());
  const number = namedInput("a Budget");
  await typeNumber(number, "-");
  app.eligibility(false);
  await expect.element(named("a Budget")).toHaveAttribute("readonly");
  expect(namedInput("a Budget")).toBe(number);
  expect(number.value).toBe("-");
  await expect.element(button("Cancel")).toBeEnabled();
  app.eligibility(true);
  await expect.element(named("a Budget")).not.toHaveAttribute("readonly");
  expect(namedInput("a Budget")).toBe(number);
  expect(number.value).toBe("-");
  await expect.element(button("Save")).toBeEnabled();
  await userEvent.click(button("Cancel"));
  await expect.poll(() => isEditing()).toBe(false);
  await userEvent.click(editButton());
  const date = namedInput("a Appointment");
  await userEvent.click(named("a Appointment"));
  await expect.element(button("Hour 10")).toBeEnabled();
  await userEvent.click(button("Hour 10"));
  await expect.poll(() => namedInput("a Appointment").value).toMatch(/10:30/);
  const staged = date.value;
  app.eligibility(false);
  await expect.element(named("a Appointment")).toHaveAttribute("readonly");
  expect(namedInput("a Appointment")).toBe(date);
  expect(date.value).toBe(staged);
  await expect.element(button("Cancel")).toBeEnabled();
  app.eligibility(true);
  await expect.element(named("a Appointment")).not.toHaveAttribute("readonly");
  expect(namedInput("a Appointment")).toBe(date);
  expect(date.value).toBe(staged);
  await expect.element(button("Save")).toBeEnabled();
  app.eligibility(true, true);
  await expect.element(button("Save")).toBeDisabled();
  await expect.poll(() => document.body.textContent).toMatch(/confirmed deleted/);
  await expect.element(button("Cancel")).toBeEnabled();
});

it("keeps settings owner and temporary editable reveal without writing caller preferences", async () => {
  const app = await mount({ hidden: true });
  const header = () => document.querySelector("thead")?.textContent;
  expect(header()).toMatch(/Name/);
  expect(header()).not.toMatch(/Budget/);
  await userEvent.click(editButton());
  await expect.element(named("a Budget")).toHaveValue("7");
  app.rows([{ ...A, name: "New read" }, B]);
  await expect.poll(() => app.get().query.data?.items[0]?.name).toBe("New read");
  await expect.element(named("a Budget")).toHaveValue("7");
  await userEvent.click(button("Cancel"));
  await expect.poll(() => isEditing()).toBe(false);
  expect(header()).toMatch(/Name/);
  expect(header()).not.toMatch(/Budget/);
  expect(app.settingsChanged).not.toHaveBeenCalled();
});

it("does not save on multiline/IME/popup-owned Enter or Escape, and returns to a usable fallback after Cancel", async () => {
  await mount({ toolbar: false });
  await userEvent.click(editButton());
  await type(editor(), "Draft");
  const keys: { key: string; isComposing: boolean }[] = [];
  const record = (event: KeyboardEvent) =>
    keys.push({ key: event.key, isComposing: event.isComposing });
  document.addEventListener("keydown", record, { capture: true });
  // Enter in the multiline memo is a new line.
  await userEvent.click(page.getByRole("textbox", { name: "a Memo" }));
  await userEvent.keyboard("{Enter}");
  // Enter while an input method is composing in the single-line editor.
  editor().focus();
  const session = cdp();
  await session.send("Input.imeSetComposition", { text: "x", selectionStart: 1, selectionEnd: 1 });
  const keyEvents: ("rawKeyDown" | "keyUp")[] = ["rawKeyDown", "keyUp"];
  for (const eventType of keyEvents) {
    await session.send("Input.dispatchKeyEvent", {
      type: eventType,
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
    });
  }
  await session.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
  // Escape neither saves nor cancels the row.
  await userEvent.keyboard("{Escape}");
  document.removeEventListener("keydown", record, { capture: true });
  expect(keys).toStrictEqual([
    { key: "Enter", isComposing: false },
    { key: "Enter", isComposing: true },
    { key: "Escape", isComposing: false },
  ]);
  await expect.element(button("Save")).toBeEnabled();
  expect(editor().value).toBe("Draft");
  await userEvent.click(button("Cancel"));
  await expect.poll(() => document.activeElement === editButton().element()).toBe(true);
});

it("scrolls the restored Edit target into view after the remounted data region exits", async () => {
  // The real scroll runs; the spy records which element asked for it.
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
  await mount({ toolbar: false });
  await userEvent.click(editButton());
  await userEvent.click(button("Cancel"));
  await expect.poll(() => document.activeElement === editButton().element()).toBe(true);
  await expect.poll(() => scroll.mock.contexts.at(-1)).toBe(editButton().element());
});

it("uses the actual named table group when the row Edit and every toolbar fallback are unavailable", async () => {
  const app = await mount({ toolbar: false });
  await userEvent.click(editButton());
  app.eligibility(false);
  await expect.element(named("a Name")).toHaveAttribute("readonly");
  await userEvent.click(button("Cancel"));
  await expect.element(page.getByRole("group", { name: "First", exact: true })).toHaveFocus();
});

it("ends acknowledged retention despite a failed post-ACK read and never repeats the write", async () => {
  const app = await mount();
  app.setMode("post-ack");
  await userEvent.click(editButton());
  await type(editor(), "ACK");
  app.rows([]);
  await expect.poll(() => app.get().query.data?.items).toStrictEqual([]);
  app.failRead();
  await userEvent.click(button("Save"));
  await expect.poll(() => isEditing()).toBe(false);
  expect(app.writes).toHaveBeenCalledOnce();
  await expect.poll(() => app.get().query.isError).toBe(true);
  expect(app.get().query.error?.message).toBe("Read failed after ACK");
  await expect
    .poll(() => document.body.textContent)
    .toMatch(/This information could not be refreshed/);
});

it("submits an ordinary enabled single-line Enter through the exact business completion path", async () => {
  const app = await mount();
  await userEvent.click(editButton());
  await type(editor(), "Enter writes");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => isEditing()).toBe(false);
  expect(app.writes).toHaveBeenCalledExactlyOnceWith("a", {
    name: "Enter writes",
    budget: 7,
    appointment: A.appointment,
    memo: "",
    localOnly: "complete native model",
  });
});

it("keeps the actual awaited business confirmation portal operable while the native row is pending", async () => {
  const app = await mount();
  app.setMode("confirm");
  await userEvent.click(editButton());
  await type(editor(), "Confirmed write");
  // The open approval dialog hides the row from the accessibility tree, so keep its buttons.
  const save = button("Save").element();
  const cancel = button("Cancel").element();
  await userEvent.click(button("Save"));
  await expect.element(button("Proceed business write")).toBeEnabled();
  expect(save).toHaveProperty("disabled", true);
  expect(cancel).toHaveProperty("disabled", true);
  expect(editor().readOnly).toBe(true);
  expect(app.writes).not.toHaveBeenCalled();
  await userEvent.click(button("Proceed business write"));
  await expect.poll(() => isEditing()).toBe(false);
  expect(app.writes).toHaveBeenCalledOnce();
});

it("keeps actual picker portal Enter and selection under their own owner while the row is otherwise saveable", async () => {
  const app = await mount();
  await userEvent.click(editButton());
  await type(editor(), "Picker retained");
  await userEvent.click(named("a Appointment"));
  await expect.element(button("Hour 10")).toBeEnabled();
  // Enter on a picker option chooses it instead of saving the row.
  button("Hour 10").element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => namedInput("a Appointment").value).toMatch(/10:30/);
  expect(app.writes).not.toHaveBeenCalled();
  expect(editor().value).toBe("Picker retained");
  // A click on another hour chooses it, again without saving.
  await userEvent.click(button("Hour 11"));
  await expect.poll(() => namedInput("a Appointment").value).toMatch(/11:30/);
  expect(app.writes).not.toHaveBeenCalled();
  expect(isEditing()).toBe(true);
});
