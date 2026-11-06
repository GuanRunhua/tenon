import { format } from "date-fns";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  button,
  changes,
  confirm,
  DEFAULTS,
  dayButton,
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

afterEach(() => {
  vi.useRealTimers();
  resetHarness();
});

it("marks the browser-local today for zone-free strings", async () => {
  // Sydney's 07:00 on 11 Feb is still 10 Feb in UTC.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-02-10T20:00:00Z"));
  await mount({ kind: "string" });
  await userEvent.click(button("Open calendar"));
  await expect.poll(popup).not.toBeNull();
  const today = popup()?.querySelector("td[data-today]")?.getAttribute("data-day");
  expect(today).toBe(format(new Date(), "yyyy-MM-dd"));
});

it("preserves an untouched finer Date through display, no-op typing, calendar choice and submission", async () => {
  await mount();
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  await userEvent.fill(field(), "2026-02-01 14:45");
  await userEvent.click(dayButton("2026-02-01"));
  await userEvent.click(button("Minute 45"));
  await userEvent.keyboard("{Escape}");
  await harness.submit();
  expect(harness.read().date).toBe(ORIGINAL);
  expect(submissions[0]?.date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
  await userEvent.fill(field(), "2026-02-01 14:46");
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2026-02-01T03:46:00.000Z");
  expect(harness.read().date?.constructor).toBe(Date);
  expect(changes).toHaveBeenCalledOnce();
});

it("uses second write precision while retaining incoming milliseconds until a meaningful edit", async () => {
  await mount({ precision: "second" });
  await expect.element(field()).toHaveValue("2026-02-01 14:45:12");
  await harness.submit();
  expect(submissions[0]?.date).toBe(ORIGINAL);
  await userEvent.fill(field(), "2026-02-01 14:45:13");
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2026-02-01T03:45:13.000Z");
});

it("rejects a Date gap and constructs the first fold while keeping known later-fold instants intact", async () => {
  await mount();
  await userEvent.fill(field(), "2026-10-04 02:30");
  expect(harness.read().date).toBe(ORIGINAL);
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await userEvent.fill(field(), "2027-04-04 02:30");
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2027-04-03T15:30:00.000Z");
  const later = new Date("2027-04-03T16:30:12.345Z");
  harness.setDate(later);
  await expect.element(field()).toHaveValue("2027-04-04 02:30");
  await userEvent.fill(field(), "2027-04-04 02:30");
  await confirm();
  await harness.submit();
  expect(submissions.at(-1)?.date).toBe(later);
});

it("keeps zone-free strings independent of inherited zone getters and accepts gap-looking local text", async () => {
  const getZone = vi.fn<() => string>(() => {
    throw new Error("String value read date.timeZone");
  });
  const inherited = {
    format: "yyyy-MM-dd",
    get timeZone() {
      return getZone();
    },
  };
  await mount({ kind: "string", inherited });
  await userEvent.fill(field("local"), "2026-10-04 02:30");
  await confirm();
  await harness.submit();
  expect(getZone).not.toHaveBeenCalled();
  expect(submissions.at(-1)?.local).toBe("2026-10-04T02:30");
  await update({ kind: "string", zone: "Definitely/Invalid" });
  await harness.submit();
  expect(submissions.at(-1)?.local).toBe("2026-10-04T02:30");
});

it("leaves finer local strings fully visible and invalid without truncating", async () => {
  await mount({ kind: "string" });
  harness.setLocal("2026-02-01T10:00:12");
  await expect.element(field("local")).toHaveValue("2026-02-01T10:00:12");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  expect(harness.read().local).toBe("2026-02-01T10:00:12");
});

it("keeps missing date/time units as draft and blocks stale submission until complete", async () => {
  await mount();
  harness.setDate(null);
  await expect.element(field()).toHaveValue("");
  await userEvent.fill(field(), "2026-02-01");
  expect(harness.read().date).toBeNull();
  await expect.element(field()).toHaveValue("2026-02-01");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await userEvent.click(button("Hour 09"));
  expect(harness.read().date).toBeNull();
  await userEvent.click(button("Minute 30"));
  expect(harness.read().date).toBeNull();
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2026-01-31T22:30:00.000Z");
  harness.setDate(null);
  await expect.element(field()).toHaveValue("");
  await userEvent.click(button("Open calendar"));
  await userEvent.click(button("Hour 10"));
  await userEvent.click(button("Minute 00"));
  expect(harness.read().date).toBeNull();
  await userEvent.fill(field(), "2026-02-01 10:00");
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2026-01-31T23:00:00.000Z");
});

it("preserves displayed time when choosing another calendar day", async () => {
  await mount();
  inputElement().focus();
  await expect.poll(popup).not.toBeNull();
  await userEvent.click(dayButton("2026-02-02"));
  expect(harness.read().date).toBe(ORIGINAL);
  expect(popup()).not.toBeNull();
  await confirm();
  expect(harness.read().date?.toISOString()).toBe("2026-02-02T03:45:00.000Z");
  await expect.poll(popup).toBeNull();
});

it("publishes complete bound-invalid values and validates full time inclusively", async () => {
  await mount({ kind: "string", min: "2026-02-01T09:30", max: "2026-02-01T17:00" });
  await userEvent.fill(field("local"), "2026-02-01 09:00");
  await confirm();
  expect(harness.read().local).toBe("2026-02-01T09:00");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await userEvent.fill(field("local"), "2026-02-01 09:30");
  await confirm();
  await harness.submit();
  expect(submissions.at(-1)?.local).toBe("2026-02-01T09:30");
});

it("retains range positions and current siblings, clears to null endpoints and preserves outer absence", async () => {
  await mount({ kind: "string", range: true });
  await userEvent.fill(field("locals.from"), "2026-02-01 12:00");
  await confirm();
  expect(harness.read().locals).toStrictEqual({
    from: "2026-02-01T12:00",
    to: "2026-02-01T11:00",
  });
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await userEvent.click(button("Clear dates"));
  expect(harness.read().locals).toStrictEqual({ from: null, to: null });
  await update({ absent: true });
  await harness.submit();
  expect(harness.read()).not.toHaveProperty("absent");
});

it("targets the active range endpoint while preserving the other endpoint's instant", async () => {
  await mount({ range: true });
  const from = harness.read().period.from;
  inputElement("period.to").focus();
  await userEvent.click(button("Hour 16"));
  await confirm();
  expect(harness.read().period.from).toBe(from);
  expect(harness.read().period.to?.toISOString()).toBe("2026-02-01T05:45:00.000Z");
  inputElement("period.from").focus();
  await userEvent.click(button("Start date and time"));
  await userEvent.click(dayButton("2026-02-02"));
  await confirm();
  expect(harness.read().period.from?.toISOString()).toBe("2026-02-02T03:45:00.000Z");
});

it("preserves no-op finer Dates and initial outer absence on Confirm", async () => {
  await mount();
  await userEvent.fill(field(), "2026-02-01 14:45");
  await confirm();
  expect(harness.read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
  await update({ absent: true });
  inputElement("absent.from").focus();
  await expect.poll(popup).not.toBeNull();
  await confirm();
  expect(harness.read()).not.toHaveProperty("absent");
  expect(changes).not.toHaveBeenCalled();
});

it("confirms an unchanged cleared range without replacing its empty object", async () => {
  await mount({ range: true });
  await userEvent.click(button("Clear dates"));
  const empty = harness.read().period;
  changes.mockClear();
  expect(empty).toStrictEqual({ from: null, to: null });
  if (!popup()) {
    await userEvent.click(button("Open calendar"));
  }
  await expect.element(button("Confirm")).toBeEnabled();
  await confirm();
  expect(harness.read().period).toBe(empty);
  expect(changes).not.toHaveBeenCalled();
  await expect.poll(popup).toBeNull();
});

it("requires both range endpoints and keeps typed clearing pending while explicit Clear stays immediate", async () => {
  await mount({ absent: true });
  await userEvent.fill(field("absent.from"), "2026-02-02 11:30");
  await expect.element(button("Confirm")).toBeDisabled();
  await harness.submit();
  expect(submissions).toHaveLength(0);
  expect(harness.read()).not.toHaveProperty("absent");
  await userEvent.click(button("Clear dates"));
  expect(harness.read().absent).toStrictEqual({ from: null, to: null });
  await update();
  await userEvent.fill(field(), "");
  expect(harness.read().date).toBe(ORIGINAL);
  await confirm();
  expect(harness.read().date).toBeNull();
  harness.setDate(ORIGINAL);
  await expect.element(field()).toHaveValue("2026-02-01 14:45");
  await update({ allowClear: false });
  await userEvent.fill(field(), "");
  if (!popup()) {
    await userEvent.click(button("Open calendar"));
  }
  await expect.element(button("Confirm")).toBeDisabled();
  inputElement().focus();
  await userEvent.keyboard("{Escape}");
  expect(harness.read().date).toBe(ORIGINAL);
});

const BOUND_CASES = [
  { kind: "date", bound: "min" },
  { kind: "date", bound: "max" },
  { kind: "string", bound: "min" },
  { kind: "string", bound: "max" },
] as const;
it.each(BOUND_CASES)(
  "revalidates stricter and relaxed same-day $kind $bound clocks without a write",
  async ({ kind, bound }) => {
    expect(BOUND_CASES).toHaveLength(4);
    const validateChange = vi.fn<() => undefined>(() => undefined);
    const loose = () => {
      if (kind === "date") {
        return new Date(bound === "min" ? "2026-02-01T03:00:00Z" : "2026-02-01T04:00:00Z");
      }
      return bound === "min" ? "2026-02-01T09:00" : "2026-02-01T11:00";
    };
    const strict = () => {
      if (kind === "date") {
        return new Date(bound === "min" ? "2026-02-01T04:00:00Z" : "2026-02-01T03:00:00Z");
      }
      return bound === "min" ? "2026-02-01T11:00" : "2026-02-01T09:00";
    };
    await mount({ kind, [bound]: loose(), validateChange });
    await harness.submit();
    expect(harness.inspect()).toMatchObject({ isValid: true });
    await update({ kind, [bound]: strict(), validateChange });
    await expect.poll(() => harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    const strictCalls = validateChange.mock.calls.length;
    // Equal instants in fresh Date instances must not create a revalidation loop.
    await update({ kind, [bound]: strict(), validateChange });
    expect(validateChange).toHaveBeenCalledTimes(strictCalls);
    await update({ kind, [bound]: loose(), validateChange });
    await expect.poll(() => harness.inspect()).toMatchObject({ isValid: true, canSubmit: true });
    expect(harness.read().date).toBe(ORIGINAL);
    expect(harness.read().local).toBe(DEFAULTS.local);
    expect(changes).not.toHaveBeenCalled();
    expect(submissions).toHaveLength(1);
  },
);

it.each(BOUND_CASES)(
  "recovers a submitted native $kind $bound error when its same-day clock is relaxed",
  async ({ kind, bound }) => {
    expect(BOUND_CASES).toHaveLength(4);
    let strict: Date | string;
    let loose: Date | string;
    if (kind === "date") {
      strict = new Date(bound === "min" ? "2026-02-01T04:00:00Z" : "2026-02-01T03:00:00Z");
      loose = new Date(bound === "min" ? "2026-02-01T03:00:00Z" : "2026-02-01T04:00:00Z");
    } else {
      strict = bound === "min" ? "2026-02-01T11:00" : "2026-02-01T09:00";
      loose = bound === "min" ? "2026-02-01T09:00" : "2026-02-01T11:00";
    }
    await mount({ kind, [bound]: strict });
    await harness.submit();
    expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
    expect(submissions).toHaveLength(0);
    await update({ kind, [bound]: loose });
    await expect.poll(() => harness.inspect()).toMatchObject({ isValid: true, canSubmit: true });
    expect(harness.read().date).toBe(ORIGINAL);
    expect(harness.read().local).toBe(DEFAULTS.local);
    expect(changes).not.toHaveBeenCalled();
  },
);

it("cancels a pending edit after bound revalidation without leaving another native draft slot", async () => {
  await mount({ kind: "string", min: "2026-02-01T09:00" });
  await userEvent.fill(field("local"), "2026-02-02 11:30");
  await update({ kind: "string", min: "2026-02-01T09:30" });
  expect(harness.inspect()).toMatchObject({ isValid: false, canSubmit: false });
  inputElement("local").focus();
  await userEvent.keyboard("{Escape}");
  expect(harness.inspect()).toMatchObject({ isValid: true, canSubmit: true });
  expect(harness.read().local).toBe(DEFAULTS.local);
  expect(changes).not.toHaveBeenCalled();
});
