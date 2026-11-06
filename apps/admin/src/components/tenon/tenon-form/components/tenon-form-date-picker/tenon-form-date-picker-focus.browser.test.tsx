import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";

import type { DateInputSlot } from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import {
  anyCalendar,
  calendarButton,
  caretPoint,
  clearButton,
  DEFAULTS,
  dayButton,
  field,
  harness,
  inputElement,
  mount,
  openPopup,
  ORIGINAL,
  otherInput,
  outsideButton,
  resetHarness,
} from "#test/date-picker-form.tsx";
import type { FieldName, HarnessProps } from "#test/date-picker-form.tsx";

afterEach(() => {
  resetHarness();
});

const ENDPOINTS = ["when", "days.from", "days.to"] as const;

it.each(ENDPOINTS)(
  "input click opens the calendar and preserves editing focus/caret for %s",
  async (name) => {
    expect(ENDPOINTS).toHaveLength(3);
    await mount();
    await userEvent.click(field(name), { position: caretPoint(name, 5) });
    await expect.poll(openPopup).not.toBeNull();
    await expect.element(field(name)).toHaveFocus();
    expect(inputElement(name).selectionStart).toBe(5);
    expect(inputElement(name).selectionEnd).toBe(5);
    expect(harness.read()).toStrictEqual(DEFAULTS);
    await userEvent.fill(field(name), "2026-2-2");
    await expect.element(field(name)).toHaveFocus();
    await expect.element(field(name)).toHaveValue("2026-2-2");
    expect(openPopup()).not.toBeNull();
    await userEvent.click(field(name), { position: caretPoint(name, 5) });
    await expect.element(field(name)).toHaveFocus();
    expect(inputElement(name).selectionStart).toBe(5);
    expect(openPopup()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.poll(anyCalendar).toBeNull();
    await expect.element(field(name)).toHaveFocus();
    await expect.element(field(name)).toHaveValue("2026-2-2");
  },
);

// Tab reaches each input from the control just before it; the range's end input sits just
// before its Clear action, so Shift+Tab reaches it.
const TAB_CASES: { name: FieldName; from: () => Locator; keys: string }[] = [
  { name: "when", from: () => outsideButton, keys: "{Tab}" },
  { name: "days.from", from: () => calendarButton("period.from"), keys: "{Tab}" },
  { name: "days.to", from: () => clearButton("days.to"), keys: "{Shift>}{Tab}{/Shift}" },
];
it.each(TAB_CASES)("plain Tab focus opens $name while retaining editing focus", async (item) => {
  expect(TAB_CASES).toHaveLength(3);
  await mount();
  const start = item.from().element();
  if (!(start instanceof HTMLElement)) {
    throw new Error("Missing Tab start");
  }
  start.focus();
  expect(anyCalendar()).toBeNull();
  await userEvent.keyboard(item.keys);
  await expect.element(field(item.name)).toHaveFocus();
  await expect.poll(openPopup).not.toBeNull();
  await expect.element(field(item.name)).toHaveFocus();
});

it.each(ENDPOINTS)(
  "preserves the permitted click callback and cancellation for %s",
  async (name) => {
    const onClick = vi.fn<NonNullable<DateInputSlot["onClick"]>>((event) => event.preventDefault());
    let props: HarnessProps = { openOnFocus: false, inputSlot: { onClick } };
    if (name === "days.from") {
      props = { openOnFocus: false, fromInputSlot: { onClick } };
    } else if (name === "days.to") {
      props = { openOnFocus: false, toInputSlot: { onClick } };
    }
    await mount(props);
    await userEvent.click(field(name));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(anyCalendar()).toBeNull();
    await expect.element(field(name)).toHaveFocus();
  },
);

it("preserves a permitted click callback while opening normally", async () => {
  const onClick = vi.fn<NonNullable<DateInputSlot["onClick"]>>();
  await mount({ inputSlot: { onClick } });
  await userEvent.click(field("when"));
  expect(onClick).toHaveBeenCalledTimes(1);
  await expect.poll(openPopup).not.toBeNull();
  await expect.element(field("when")).toHaveFocus();
});

it("Alt+Down enters calendar navigation after opening for text editing", async () => {
  await mount();
  await userEvent.click(field("when"));
  await expect.poll(openPopup).not.toBeNull();
  await expect.element(field("when")).toHaveFocus();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.poll(() => document.activeElement?.closest("[data-slot=calendar]")).toBeTruthy();
  expect(harness.read().when).toBe(ORIGINAL);
});

it("icon opening retains calendar navigation focus", async () => {
  await mount();
  await userEvent.click(calendarButton("when"));
  await expect.poll(() => document.activeElement?.closest("[data-slot=calendar]")).toBeTruthy();
});

it("outside interaction closes a text-opened calendar and retains its focus", async () => {
  await mount();
  await userEvent.click(field("when"));
  await expect.poll(openPopup).not.toBeNull();
  await userEvent.click(outsideButton);
  await expect.poll(anyCalendar).toBeNull();
  await expect.element(outsideButton).toHaveFocus();
});

it.each(["when", "days.to"] as const)(
  "focus-only departure closes the text-opened calendar from %s",
  async (name) => {
    await mount();
    await userEvent.click(field(name));
    await expect.poll(openPopup).not.toBeNull();
    // Focus moves by script, with no pointer or key involved.
    otherInput.element().focus();
    await expect.poll(anyCalendar).toBeNull();
    await expect.element(otherInput).toHaveFocus();
  },
);

it("keeps internal input, action and calendar focus transitions open", async () => {
  await mount();
  await userEvent.click(field("days.from"));
  await expect.poll(openPopup).not.toBeNull();
  const popup = openPopup();
  await userEvent.keyboard("{Tab}");
  await expect.element(field("days.to")).toHaveFocus();
  await userEvent.keyboard("{Tab}");
  await expect.element(clearButton("days.from")).toHaveFocus();
  expect(openPopup()).toBe(popup);
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await expect.element(field("days.to")).toHaveFocus();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.poll(() => document.activeElement?.closest("[data-slot=calendar]")).toBeTruthy();
  // No key leads from the portalled calendar back to the input; focus moves by script.
  inputElement("days.from").focus();
  await expect.element(field("days.from")).toHaveFocus();
  expect(openPopup()).toBe(popup);
  expect(harness.read().days).toStrictEqual(DEFAULTS.days);
});

it("input re-clicks preserve an open range's navigated month and pending second selection", async () => {
  await mount();
  await userEvent.click(calendarButton("days.from"));
  await userEvent.click(await dayButton("2026-02-10"));
  expect(harness.read().days).toStrictEqual({ from: "2026-02-10", to: null });
  await userEvent.click(page.getByRole("button", { name: /next month/i }));
  const march = page.getByRole("grid", { name: "March 2026" });
  await expect.element(march).toBeVisible();
  await userEvent.click(field("days.from"));
  await userEvent.click(field("days.to"));
  await expect.element(field("days.to")).toHaveFocus();
  expect(inputElement("days.to").selectionStart).toBe(0);
  await expect.element(march).toBeVisible();
  expect(harness.read().days).toStrictEqual({ from: "2026-02-10", to: null });
  await userEvent.click(await dayButton("2026-03-12"));
  expect(harness.read().days).toStrictEqual({ from: "2026-02-10", to: "2026-03-12" });
  await expect.poll(anyCalendar).toBeNull();
});
