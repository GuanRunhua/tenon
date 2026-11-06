import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  anyPopup,
  blurs,
  button,
  changes,
  confirm,
  DEFAULTS,
  field,
  harness,
  inputElement,
  mount,
  ORIGINAL,
  popup,
  resetHarness,
  submissions,
  update,
} from "#test/date-time-form.tsx";

const body = page.elementLocator(document.body);

afterEach(() => {
  resetHarness();
});

// Focus leaves the field by script, with no pointer or key involved.
function focusOutside() {
  const outside = button("Outside").element();
  if (!(outside instanceof HTMLElement)) {
    throw new Error("Missing Outside");
  }
  outside.focus();
}

it("stages a complete edit, blocks active pending submission and commits once through Confirm", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-02 11:30");
  expect(harness.read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
  await harness.submit();
  inputElement().form?.requestSubmit();
  await expect.element(body).toMatchTextContent(/Confirm the pending date and time/);
  expect(submissions).toHaveLength(0);
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
  expect(popup()).toBeNull();
  expect(submissions).toHaveLength(0);
  await harness.submit();
  expect(submissions.at(-1)?.date).toBe(harness.read().date);
});

it("cancels pending edits only through Escape and keeps them after outside dismissal", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-02 11:30");
  await userEvent.keyboard("{Escape}");
  expect(harness.read().date).toBe(ORIGINAL);
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  await harness.submit();
  expect(submissions.at(-1)?.date).toBe(ORIGINAL);
  await userEvent.fill(field(), "2026-02-01 14:");
  focusOutside();
  await expect.poll(popup).toBeNull();
  await expect.element(field()).toHaveValue("2026-02-01 14:");
  await harness.submit();
  expect(submissions).toHaveLength(1);
  inputElement().focus();
  await userEvent.keyboard("{Escape}");
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  await harness.submit();
  expect(submissions).toHaveLength(2);
});

it("leaves Escape to parent dialogs when the closed editor has no pending edit", async () => {
  await mount({ openOnFocus: false });
  const parent = vi.fn<() => void>();
  document.addEventListener("keydown", parent);
  try {
    inputElement().focus();
    await userEvent.keyboard("{Escape}");
    expect(parent).toHaveBeenCalledOnce();
    await userEvent.fill(field(), "2026-02-02 11:30");
    await userEvent.keyboard("{Escape}");
    expect(parent).toHaveBeenCalledOnce();
    await expect.element(field()).toHaveValue("2026-02-01 14:45");
    await userEvent.keyboard("{Escape}");
    expect(parent).toHaveBeenCalledTimes(2);
  } finally {
    document.removeEventListener("keydown", parent);
  }
});

it("confirms a valid pending edit on Enter without submitting and keeps an unfinished one", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-02 11:");
  await userEvent.keyboard("{Enter}");
  expect(harness.read().date).toBe(ORIGINAL);
  expect(popup()).not.toBeNull();
  expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
  await userEvent.fill(field(), "2026-02-02 11:30");
  await userEvent.keyboard("{Enter}");
  expect(harness.read().date?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
  await expect.poll(popup).toBeNull();
  expect(submissions).toHaveLength(0);
});

it("keeps an unfinished open-panel selection quiet until the panel closes", async () => {
  await mount();
  harness.setDate(null);
  await expect.element(field()).toHaveValue("");
  await userEvent.click(button("Open calendar"));
  await expect.poll(popup).not.toBeNull();
  const day = popup()?.querySelector("td[data-day] button:not([disabled])");
  if (!(day instanceof HTMLButtonElement)) {
    throw new Error("Missing selectable day");
  }
  await userEvent.click(page.elementLocator(day));
  expect(harness.read().date).toBeNull();
  expect(harness.inspect()).toMatchObject({ isValid: true });
  await expect.element(button("Confirm")).toBeDisabled();
  focusOutside();
  await expect.poll(popup).toBeNull();
  expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
  await harness.submit();
  expect(submissions).toHaveLength(0);
});

it.each([true, false])(
  "reports one emptied range endpoint as an unfinished pair (allowClear %s)",
  async (allowClear) => {
    await mount({ range: true, allowClear });
    await userEvent.fill(field("period.to"), "");
    await expect.element(button("Confirm")).toBeDisabled();
    focusOutside();
    await expect.element(body).toMatchTextContent(/Choose both a start and an end date and time\./);
    expect(harness.read().period).toBe(DEFAULTS.period);
  },
);

it("keeps both range endpoints pending and confirms one atomic range", async () => {
  await mount({ range: true });
  await userEvent.fill(field("period.from"), "2026-02-02 11:30");
  await userEvent.fill(field("period.to"), "2026-02-03 12:45");
  expect(harness.read().period).toBe(DEFAULTS.period);
  expect(changes).not.toHaveBeenCalled();
  await confirm();
  expect(harness.read().period.from?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(harness.read().period.to?.toISOString()).toBe("2026-02-03T01:45:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
});

it("keeps compound focus internal, respects controlled authority and retains drafts through popup transitions", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ range: true, open: true, onOpenChange: requests });
  await userEvent.fill(field("period.from"), "2026-02-01 14:");
  await userEvent.keyboard("{Tab}");
  await expect.element(field("period.to")).toHaveFocus();
  expect(blurs).not.toHaveBeenCalled();
  await userEvent.keyboard("{Escape}");
  expect(popup()).not.toBeNull();
  expect(requests).toHaveBeenCalledExactlyOnceWith(false);
  await update({ range: true, open: false, onOpenChange: requests });
  await expect.element(field("period.from")).toHaveValue("2026-02-01 14:45");
});

it("preserves eligible drafts through workflow locks and retires them on semantic Reset", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-01 14:");
  harness.locked = true;
  await update({ locked: true });
  await expect.element(field()).toHaveValue("2026-02-01 14:");
  await expect.poll(popup).toBeNull();
  harness.locked = false;
  await update();
  await userEvent.click(button("Reset"));
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("derives date/time range edits from the current native value after capture and rejects live locked clicks", async () => {
  await mount({
    range: true,
    capture: () => {
      if (harness.read().period === DEFAULTS.period) {
        harness.setPeriod({ from: ORIGINAL, to: new Date("2026-02-01T07:45:00Z") });
      }
    },
  });
  inputElement("period.from").focus();
  await userEvent.click(button("Hour 15"));
  expect(harness.read().period.from).toBe(ORIGINAL);
  await userEvent.click(button("Open calendar"));
  await userEvent.click(button("Hour 15"));
  await confirm();
  expect(harness.read().period.to?.toISOString()).toBe("2026-02-01T07:45:00.000Z");
  expect(harness.read().period.from?.toISOString()).toBe("2026-02-01T04:45:00.000Z");
  await update({
    range: true,
    capture: () => {
      harness.locked = true;
    },
  });
  focusOutside();
  inputElement("period.from").focus();
  const before = harness.read().period;
  await userEvent.click(button("Hour 16"));
  expect(harness.read().period).toBe(before);
  await update({ range: true, locked: true });
  await expect.poll(popup).toBeNull();
});

it("retains existing ordinary disabled remount semantics independently of workflow locking", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-01 14:");
  await update({ disabled: true });
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  await expect.poll(popup).toBeNull();
});

it("keeps a valid pending session when controlled dismissal is ignored, then commits only once", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ open: true, onOpenChange: requests });
  await userEvent.fill(field(), "2026-02-02 11:30");
  await userEvent.keyboard("{Escape}");
  await expect.element(field()).toHaveValue("2026-02-02 11:30");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  expect(harness.read().date).toBe(ORIGINAL);
  await confirm();
  const accepted = harness.read().date;
  expect(accepted?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
  expect(popup()).not.toBeNull();
  await confirm();
  expect(changes).toHaveBeenCalledOnce();
  expect(harness.read().date).toBe(accepted);
  await harness.submit();
  expect(submissions.at(-1)?.date).toBe(accepted);
});

it("retires ignored Escape intent across a workflow mask before a later parent close", async () => {
  await mount({ open: true });
  await userEvent.fill(field(), "2026-02-02 11:30");
  await userEvent.keyboard("{Escape}");
  expect(popup()).not.toBeNull();
  harness.locked = true;
  await update({ open: true, locked: true });
  await expect.element(field()).toHaveValue("2026-02-02 11:30");
  harness.locked = false;
  await update({ open: true });
  await update({ open: false });
  await expect.element(field()).toHaveValue("2026-02-02 11:30");
  expect(harness.read().date).toBe(ORIGINAL);
  await harness.submit();
  expect(submissions).toHaveLength(0);
  inputElement().focus();
  await userEvent.keyboard("{Escape}");
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
});

it("cancels closed-editor text through Escape without writing or reopening", async () => {
  await mount({ openOnFocus: false });
  await userEvent.fill(field(), "2026-02-02 11:30");
  expect(anyPopup()).toBeNull();
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await userEvent.keyboard("{Escape}");
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  expect(anyPopup()).toBeNull();
  expect(changes).not.toHaveBeenCalled();
  await harness.submit();
  expect(submissions.at(-1)?.date).toBe(ORIGINAL);
});

it("retires pending edits before Reset and external replacement, including a Confirm capture write", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-02 11:30");
  await userEvent.click(button("Reset"));
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  await userEvent.fill(field(), "2026-02-02 11:30");
  const replacement = new Date("2026-03-02T00:00:12.345Z");
  harness.setDate(replacement);
  await expect.poll(popup).toBeNull();
  await confirm();
  expect(harness.read().date).toBe(replacement);
  expect(changes).toHaveBeenCalledExactlyOnceWith(replacement);
  await userEvent.fill(field(), "2026-04-02 11:30");
  if (!popup()) {
    await userEvent.click(button("Open calendar"));
  }
  const captured = new Date("2026-05-02T00:00:12.345Z");
  await update({
    capture: () => {
      if (harness.read().date !== captured) {
        harness.setDate(captured);
      }
    },
  });
  await confirm();
  expect(harness.read().date).toBe(captured);
  expect(changes).toHaveBeenCalledTimes(2);
  expect(changes).toHaveBeenLastCalledWith(captured);
  await harness.submit();
  expect(submissions.at(-1)?.date).toBe(captured);
});

it("keeps native Confirm activation separate from submission and rejects a late locked click", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-02 11:30");
  const target = button("Confirm");
  await expect.element(target).toHaveAttribute("type", "button");
  // Kept from capture and read after dispatch: Enter's default activates the button.
  const enters: KeyboardEvent[] = [];
  const record = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      enters.push(event);
    }
  };
  window.addEventListener("keydown", record, { capture: true });
  try {
    const element = target.element();
    if (!(element instanceof HTMLButtonElement)) {
      throw new Error("Missing Confirm");
    }
    element.focus();
    await userEvent.keyboard("{Enter}");
  } finally {
    window.removeEventListener("keydown", record, { capture: true });
  }
  expect(enters.map((event) => event.defaultPrevented)).toStrictEqual([false]);
  expect(changes).toHaveBeenCalledOnce();
  expect(submissions).toHaveLength(0);
  await userEvent.fill(field(), "2026-03-02 11:30");
  if (!popup()) {
    await userEvent.click(button("Open calendar"));
  }
  const previous = harness.read().date;
  await update({
    capture: () => {
      harness.locked = true;
    },
  });
  await confirm();
  expect(harness.read().date).toBe(previous);
  expect(changes).toHaveBeenCalledOnce();
  await update({ locked: true });
  await expect.poll(popup).toBeNull();
  await expect.element(field()).toHaveValue("2026-03-02 11:30");
  harness.locked = false;
  await update();
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2026-03-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledTimes(2);
});

const PENDING = ["2026-02-02 11:30", "2026-02-02 11:"];
it.each(PENDING)(
  "blocks an in-flight native async submission after staging %s",
  async (pending) => {
    expect(PENDING).toHaveLength(2);
    const gate = Promise.withResolvers<undefined>();
    const validator = vi.fn<() => Promise<undefined>>(() => gate.promise);
    await mount({ validateSubmit: validator });
    inputElement().focus();
    await expect.poll(popup).not.toBeNull();
    const submission = harness.submit();
    await expect.poll(() => validator.mock.calls.length).toBe(1);
    await userEvent.fill(field(), pending);
    expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    gate.resolve(undefined);
    await submission;
    expect(harness.read().date).toBe(ORIGINAL);
    expect(submissions).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    await harness.submit();
    expect(submissions.at(-1)?.date).toBe(ORIGINAL);
  },
);

it.each(PENDING)(
  "keeps %s as a submit blocker after outside dismissal and recovers validity on Escape",
  async (pending) => {
    await mount();
    await userEvent.fill(field(), pending);
    focusOutside();
    await expect.poll(popup).toBeNull();
    expect(harness.read().date).toBe(ORIGINAL);
    await expect.element(field()).toHaveValue(pending);
    expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    await harness.submit();
    expect(submissions).toHaveLength(0);
    inputElement().focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(field()).toHaveValue("2026-02-01 14:45");
    expect(harness.inspect()).toMatchObject({ isValid: true, canSubmit: true });
    await expect.element(field()).not.toHaveAttribute("aria-invalid", "true");
    expect(changes).not.toHaveBeenCalled();
  },
);

it("retains an ignored controlled blur blocker through a controlled close with its sync business error", async () => {
  const validateBlur = vi.fn<() => string>(() => "Business blur failure");
  await mount({ open: true, validateBlur });
  await userEvent.fill(field(), "2026-02-02 11:");
  focusOutside();
  expect(popup()).not.toBeNull();
  expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
  // A second spelling changes the draft message while the earlier blur result still exists.
  await userEvent.fill(field(), "2026-02-02 11:30");
  await update({ open: false, validateBlur });
  expect(harness.read().date).toBe(ORIGINAL);
  expect(harness.inspect()).toMatchObject({
    isValid: false,
    date: { errorMap: { onBlur: "Business blur failure" } },
  });
  expect(submissions).toHaveLength(0);
});

it("preserves async business blur errors while an outside-dismissed edit stays pending", async () => {
  const gate = Promise.withResolvers<string>();
  const validateBlurAsync = vi.fn<() => Promise<string>>(() => gate.promise);
  await mount({ validateBlurAsync });
  await userEvent.fill(field(), "2026-02-02 11:30");
  focusOutside();
  // The native form starts the async blur validator on a timer.
  await expect.poll(() => validateBlurAsync.mock.calls.length).toBeGreaterThan(0);
  gate.resolve("Async business blur failure");
  await expect
    .poll(() => harness.inspect())
    .toMatchObject({
      isValid: false,
      date: { errorMap: { onBlur: "Async business blur failure" } },
    });
  expect(harness.read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
});

it("keeps an already settled async business error when Escape cancels a later pending edit", async () => {
  const validateBlurAsync = vi.fn<() => Promise<string>>(
    async () => "Existing async business failure",
  );
  await mount({ validateBlurAsync });
  inputElement().focus();
  focusOutside();
  await expect
    .poll(() => harness.inspect())
    .toMatchObject({ date: { errorMap: { onBlur: "Existing async business failure" } } });
  await userEvent.fill(field(), "2026-02-02 11:30");
  await userEvent.keyboard("{Escape}");
  expect(harness.inspect()).toMatchObject({
    isValid: false,
    canSubmit: false,
    date: { errorMap: { onBlur: "Existing async business failure" } },
  });
  expect(validateBlurAsync).toHaveBeenCalledOnce();
  expect(harness.read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
});

it.each(PENDING)(
  "keeps pending invalidity through ignored outside dismissal and a later controlled close: %s",
  async (pending) => {
    await mount({ open: true });
    await userEvent.fill(field(), pending);
    focusOutside();
    expect(popup()).not.toBeNull();
    expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    expect(harness.read().date).toBe(ORIGINAL);
    await update({ open: false });
    expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    inputElement().focus();
    await userEvent.keyboard("{Escape}");
    expect(harness.inspect()).toMatchObject({ isValid: true, canSubmit: true });
  },
);

it.each(PENDING)(
  "preserves an in-flight pending submit blocker through same-day bound revalidation: %s",
  async (pending) => {
    const gate = Promise.withResolvers<undefined>();
    const validateSubmit = vi.fn<() => Promise<undefined>>(() => gate.promise);
    await mount({ validateSubmit, open: true });
    const submission = harness.submit();
    // The submit's async validator holds the attempt pending.
    await expect.poll(() => validateSubmit.mock.calls.length).toBeGreaterThan(0);
    await userEvent.fill(field(), pending);
    await update({ validateSubmit, open: true, min: new Date("2026-02-01T00:00:00Z") });
    focusOutside();
    expect(popup()).not.toBeNull();
    expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    gate.resolve(undefined);
    await submission;
    expect(submissions).toHaveLength(0);
    expect(harness.read().date).toBe(ORIGINAL);
    await update({ validateSubmit, open: false, min: new Date("2026-02-01T00:00:00Z") });
    expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    inputElement().focus();
    await userEvent.keyboard("{Escape}");
    expect(harness.inspect()).toMatchObject({ isValid: true, canSubmit: true });
  },
);
