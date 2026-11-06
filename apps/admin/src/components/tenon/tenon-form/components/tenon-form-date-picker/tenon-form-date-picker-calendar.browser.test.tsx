import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  anyCalendar,
  calendarButton,
  DEFAULTS,
  dayButton,
  field,
  harness,
  inputElement,
  mount,
  openPopup,
  ORIGINAL,
  resetHarness,
  submissions,
  update,
} from "#test/date-picker-form.tsx";

afterEach(async () => {
  resetHarness();
  await page.viewport(414, 896);
});

it("calendar picks real days, first range click publishes partial and second sorts/same-day completes", async () => {
  await mount();
  await userEvent.click(calendarButton("when"));
  await userEvent.click(await dayButton("2026-02-03"));
  expect(harness.read().when?.toISOString()).toBe("2026-02-03T00:00:00.000Z");
  await expect.poll(anyCalendar).toBeNull();
  await userEvent.click(calendarButton("days.from"));
  await userEvent.click(await dayButton("2026-02-10"));
  expect(harness.read().days).toStrictEqual({ from: "2026-02-10", to: null });
  await userEvent.click(await dayButton("2026-02-05"));
  expect(harness.read().days).toStrictEqual({ from: "2026-02-05", to: "2026-02-10" });
  await expect.poll(anyCalendar).toBeNull();
  await userEvent.click(calendarButton("days.from"));
  await userEvent.click(await dayButton("2026-02-05"));
  await userEvent.click(await dayButton("2026-02-05"));
  expect(harness.read().days).toStrictEqual({ from: "2026-02-05", to: "2026-02-05" });
});

it("equal-value reset closes a popup and preserves the initial timestamp", async () => {
  await mount();
  await userEvent.click(calendarButton("when"));
  await expect.poll(openPopup).not.toBeNull();
  harness.reset();
  await expect.poll(anyCalendar).toBeNull();
  expect(harness.read().when).toBe(ORIGINAL);
});

it("Alt+Down opens and calendar Enter never submits the surrounding form", async () => {
  // Without focus opening, only Alt+Down opens the calendar.
  await mount({ openOnFocus: false });
  inputElement("when").focus();
  expect(anyCalendar()).toBeNull();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.poll(openPopup).not.toBeNull();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  const day = await dayButton("2026-02-03");
  await expect.element(day).toHaveFocus();
  await expect.element(day).toHaveAttribute("type", "button");
  // Kept from capture and read after dispatch, since the calendar stops the key's propagation.
  const enters: KeyboardEvent[] = [];
  const record = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      enters.push(event);
    }
  };
  window.addEventListener("keydown", record, { capture: true });
  try {
    await userEvent.keyboard("{Enter}");
  } finally {
    window.removeEventListener("keydown", record, { capture: true });
  }
  expect(enters.map((event) => event.defaultPrevented)).toStrictEqual([true]);
  expect(submissions).toHaveLength(0);
  expect(harness.read().when?.toISOString()).toBe("2026-02-03T00:00:00.000Z");
});

it.each(["when", "days.to"] as const)("Escape restores the opening input %s", async (name) => {
  await mount();
  await userEvent.click(field(name));
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.poll(() => document.activeElement?.closest("[data-slot=calendar]")).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  await expect.poll(anyCalendar).toBeNull();
  await expect.element(field(name)).toHaveFocus();
  expect(harness.read().when).toBe(ORIGINAL);
});

it("keeps a focused second-month day when the range narrows to one month", async () => {
  // A wide viewport shows two months; 320px leaves room for one.
  await page.viewport(1400, 900);
  await mount();
  await userEvent.click(calendarButton("days.from"));
  await expect.poll(() => openPopup()?.querySelectorAll("table").length).toBe(2);
  // From the range start, 1 February, six weeks down is 15 March in the second month.
  await expect.element(await dayButton("2026-02-01")).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
  const day = await dayButton("2026-03-15");
  await expect.element(day).toHaveFocus();
  await update({});
  expect((await dayButton("2026-03-15")).element()).toBe(day.element());
  await expect.element(day).toHaveFocus();
  await page.viewport(320, 800);
  await expect.poll(() => openPopup()?.querySelectorAll("table").length).toBe(1);
  await expect.element(await dayButton("2026-03-15")).toHaveFocus();
  expect(harness.read().days).toStrictEqual(DEFAULTS.days);
});

it("keeps the focused day when the popup's focus recovery frame runs late", async () => {
  // Slow frames make a rebuilt day's effect always run before the popup's focus recovery frame,
  // the order a busy machine produces only sometimes. Frames still run in request order and cancel.
  const pending = new Set<number>();
  const request = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    const handle = window.setTimeout(() => {
      pending.delete(handle);
      callback(performance.now());
    }, 150);
    pending.add(handle);
    return handle;
  });
  const cancel = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((handle) => {
    pending.delete(handle);
    window.clearTimeout(handle);
  });
  // Waits until every frame requested so far has run or been cancelled.
  const settleFrames = async () => {
    const requested = [...pending];
    await expect.poll(() => requested.some((handle) => pending.has(handle))).toBe(false);
  };
  try {
    await page.viewport(1400, 900);
    await mount();
    await userEvent.click(calendarButton("days.from"));
    await expect.poll(() => openPopup()?.querySelectorAll("table").length).toBe(2);
    await expect.element(await dayButton("2026-02-01")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    await expect.element(await dayButton("2026-03-15")).toHaveFocus();
    await page.viewport(320, 800);
    await expect.poll(() => openPopup()?.querySelectorAll("table").length).toBe(1);
    await settleFrames();
    const day = await dayButton("2026-03-15");
    await expect.element(day).toHaveFocus();
    await settleFrames();
    expect(document.activeElement).toBe(day.element());
  } finally {
    request.mockRestore();
    cancel.mockRestore();
  }
});

it("keeps every key of rapid keyboard navigation across months", async () => {
  await mount({ openOnFocus: false });
  inputElement("when").focus();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(await dayButton("2026-02-01")).toHaveFocus();
  // Each key crosses into a month whose days mount anew; a key sent before the new day takes
  // focus would land on the popup and be lost.
  await userEvent.keyboard("{PageDown}{PageDown}{PageDown}{PageDown}{PageDown}{PageDown}");
  await expect.element(await dayButton("2026-08-01")).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}".repeat(10));
  await expect.element(await dayButton("2026-10-10")).toHaveFocus();
});

it.each(["0001-01-01", "0099-01-01", "9999-12-01"])(
  "renders the full-domain string calendar %s",
  async (key) => {
    await mount();
    harness.setDay(key);
    await expect.element(field("day")).toHaveValue(key);
    await userEvent.click(calendarButton("day"));
    await expect.element(await dayButton(key)).toBeVisible();
    expect(harness.read().day).toBe(key);
  },
);

it("keeps owned input/calendar props authoritative for untyped runtime objects", async () => {
  const onInput = vi.fn<() => void>();
  const onDayClick = vi.fn<() => void>();
  const inputSlot = { title: "Native input title" };
  const calendarSlot = { className: "consumer-calendar" };
  Reflect.set(inputSlot, "value", "overridden");
  Reflect.set(inputSlot, "defaultValue", "overridden");
  Reflect.set(inputSlot, "onInput", onInput);
  Reflect.set(calendarSlot, "hidden", true);
  Reflect.set(calendarSlot, "numberOfMonths", 7);
  Reflect.set(calendarSlot, "onDayClick", onDayClick);
  await mount({ inputSlot, calendarSlot });
  await expect.element(field("when")).toHaveValue("2026-02-01");
  await expect.element(field("when")).toHaveAttribute("title", "Native input title");
  await userEvent.fill(field("when"), "2026-02-02");
  expect(onInput).not.toHaveBeenCalled();
  // At the default 414px viewport the calendar shows one month.
  await expect.poll(() => openPopup()?.querySelectorAll("table").length).toBe(1);
  const day = await dayButton("2026-02-03");
  await expect.element(day).toBeVisible();
  await userEvent.click(day);
  expect(onDayClick).not.toHaveBeenCalled();
  expect(harness.read().when?.toISOString()).toBe("2026-02-03T00:00:00.000Z");
});
