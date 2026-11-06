import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  asyncCalls,
  changes,
  DEFAULTS,
  field,
  harness,
  i18n,
  inputElement,
  mount,
  ORIGINAL,
  otherInput,
  resetHarness,
  saveButton,
  submissions,
  update,
} from "#test/date-picker-form.tsx";

const body = page.elementLocator(document.body);

afterEach(() => {
  resetHarness();
});

function semanticForm() {
  const form = inputElement("when").form;
  if (!form) {
    throw new Error("Missing semantic form");
  }
  return form;
}

it("stacks a range at its measured compound minimum and preserves its fields when it fits again", async () => {
  // 360px leaves the range less than its compound minimum beside the label; 500px fits it.
  await mount({ allowOpenRange: true, openOnFocus: false, width: 360 });
  const from = inputElement("days.from");
  const row = from.closest("[data-form-field]");
  await expect.poll(() => row?.getAttribute("data-form-effective-layout")).toBe("stacked");
  expect(
    inputElement("day").closest("[data-form-field]")?.getAttribute("data-form-effective-layout"),
  ).toBe("horizontal");
  await userEvent.click(field("days.from"));
  await update({ allowOpenRange: true, openOnFocus: false, width: 500 });
  await expect.poll(() => row?.getAttribute("data-form-effective-layout")).toBe("horizontal");
  expect(inputElement("days.from")).toBe(from);
  await expect.element(field("days.from")).toHaveFocus();
  expect(harness.read().days).toStrictEqual(DEFAULTS.days);
});

it("renders initial native timestamps and declared absence without model writes", async () => {
  await mount();
  expect(harness.read().when).toBe(ORIGINAL);
  expect(+ORIGINAL).toBe(+new Date("2026-02-01T13:45:12.345Z"));
  await expect.element(field("when")).toHaveValue("2026-02-01");
  await expect.element(field("when")).toHaveAttribute("placeholder", "yyyy-mm-dd");
  await expect.element(field("optional")).toHaveValue("");
  expect(Object.hasOwn(harness.read(), "optional")).toBe(false);
  expect(changes).toHaveLength(0);
});

it("publishes complete unpadded text immediately and normalizes on blur", async () => {
  await mount({ format: "dd/MM/yyyy", timeZone: "Australia/Sydney" });
  await userEvent.fill(field("when"), "1/2/2026");
  expect(harness.read().when?.toISOString()).toBe("2026-01-31T13:00:00.000Z");
  await expect.element(field("when")).toHaveValue("1/2/2026");
  // Tab leaves the input; the open calendar covers the fields below it.
  await userEvent.keyboard("{Tab}");
  await expect.element(field("when")).toHaveValue("01/02/2026");
  expect(changes).toHaveLength(1);
});

it.each(["2026-02-31", "2026-02-", "202-02-01", ""])(
  "blocks stale native/DOM submits for invalid text %s",
  async (value) => {
    await mount({ allowClear: false });
    await userEvent.fill(field("when"), value);
    expect(harness.read().when).toBe(ORIGINAL);
    await harness.submit();
    expect(submissions).toHaveLength(0);
    expect(harness.isValid()).toBe(false);
    semanticForm().requestSubmit();
    await expect.element(body).toMatchTextContent(/Enter a complete date/);
    expect(submissions).toHaveLength(0);
    await expect.element(body).toMatchTextContent(/Persistent business description/);
  },
);

it("preserves business schemas, listeners and async callbacks on valid native submissions", async () => {
  await mount();
  await userEvent.fill(field("when"), "2026-02-02");
  await harness.submit();
  expect(submissions).toHaveLength(1);
  expect(asyncCalls).toHaveBeenCalledOnce();
  expect(changes).toHaveLength(1);
});

it("repairs invalid drafts without switching model kinds", async () => {
  await mount();
  await userEvent.fill(field("when"), "bad");
  await userEvent.fill(field("when"), "2026-02-02");
  await userEvent.fill(field("day"), "0099-01-01");
  expect(harness.read().when?.constructor).toBe(Date);
  expect(harness.read().day).toBe("0099-01-01");
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("clears exactly to approved nullable shapes while nonnullable deletion stays local", async () => {
  await mount();
  await userEvent.fill(field("when"), "");
  await userEvent.fill(field("days.from"), "");
  await userEvent.fill(field("days.to"), "");
  expect(harness.read().when).toBeNull();
  expect(harness.read().days).toStrictEqual({ from: null, to: null });
  await userEvent.fill(field("required"), "");
  expect(harness.read().required).toBe(ORIGINAL);
  await harness.submit();
  expect(submissions).toHaveLength(0);
});

it("discards an erased draft over an already empty value without allowClear", async () => {
  await mount({ allowClear: false });
  harness.setWhen(null);
  await userEvent.fill(field("when"), "2");
  await userEvent.fill(field("when"), "");
  await expect.element(body).not.toMatchTextContent(/Enter a complete date/);
  await harness.submit();
  expect(submissions).toHaveLength(1);
  expect(harness.read().when).toBeNull();
});

it.each(["Asia/Singapore", "Asia/Shanghai", "America/New_York"])(
  "rejects historical unsafe Date edits in %s and recovers",
  async (timeZone) => {
    await mount({ timeZone });
    await userEvent.fill(field("when"), "0099-01-01");
    expect(harness.read().when).toBe(ORIGINAL);
    await harness.submit();
    expect(submissions).toHaveLength(0);
    await expect.element(body).toMatchTextContent(/cannot be safely written/);
    await userEvent.fill(field("when"), "2026-02-01");
    await harness.submit();
    expect(submissions).toHaveLength(1);
  },
);

it("retains string skipped days while rejecting Date rollovers", async () => {
  await mount({ timeZone: "Pacific/Apia" });
  await userEvent.fill(field("day"), "2011-12-30");
  await userEvent.fill(field("when"), "2011-12-30");
  expect(harness.read().day).toBe("2011-12-30");
  expect(harness.read().when).toBe(ORIGINAL);
  await harness.submit();
  expect(submissions).toHaveLength(0);
});

it("retires equal-value reset/external hydration but preserves own echoes and unrelated fields", async () => {
  await mount();
  await userEvent.fill(field("when"), "bad");
  harness.setOther("new");
  await expect.element(otherInput).toHaveValue("new");
  await expect.element(field("when")).toHaveValue("bad");
  harness.reset();
  await expect.element(field("when")).toHaveValue("2026-02-01");
  await userEvent.fill(field("when"), "2026-2-2");
  await expect.element(field("when")).toHaveValue("2026-2-2");
  harness.setWhen(new Date("2026-03-01T16:20:00Z"));
  await expect.element(field("when")).toHaveValue("2026-03-01");
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("accepts either open date bound only when the range opts in", async () => {
  await mount({ allowOpenRange: true });
  await userEvent.fill(field("days.to"), "");
  await harness.submit();
  expect(submissions.at(-1)?.days).toStrictEqual({ from: "2026-02-01", to: null });
  await userEvent.fill(field("days.to"), "2026-02-20");
  await userEvent.fill(field("days.from"), "");
  await harness.submit();
  expect(submissions.at(-1)?.days).toStrictEqual({ from: null, to: "2026-02-20" });
  await userEvent.fill(field("days.from"), "2026-02-25");
  await harness.submit();
  expect(submissions).toHaveLength(2);
  await userEvent.fill(field("days.from"), "2026-02-01");
  await userEvent.fill(field("days.to"), "2026-02-");
  await harness.submit();
  expect(submissions).toHaveLength(2);
  await userEvent.fill(field("days.to"), "2026-02-20");
  await userEvent.fill(field("days.from"), "");
  await update({});
  await harness.submit();
  expect(submissions).toHaveLength(2);
  await expect.element(body).toMatchTextContent(i18n.t("form.date.incomplete"));
});

it("keeps open-bound range draft guards and retires drafts on semantic equal-value Reset", async () => {
  await mount({ allowOpenRange: true });
  await userEvent.fill(field("days.to"), "");
  await userEvent.fill(field("days.from"), "2026-02-");
  // The Save press blurs the field first; its unfinished text stays a draft.
  await userEvent.click(saveButton);
  expect(submissions).toHaveLength(0);
  await expect.element(field("days.from")).toHaveValue("2026-02-");
  const model = harness.read().days;
  semanticForm().reset();
  await expect.element(field("days.from")).toHaveValue("2026-02-01");
  await expect.element(field("days.to")).toHaveValue("2026-02-20");
  expect(model).toStrictEqual({ from: "2026-02-01", to: null });
  await userEvent.fill(field("days.from"), "2026-02-");
  semanticForm().reset();
  await expect.element(field("days.from")).toHaveValue("2026-02-01");
  await userEvent.click(saveButton);
  await expect.poll(() => submissions).toHaveLength(1);
});

it("still validates the populated open endpoint against inclusive bounds", async () => {
  await mount({ allowOpenRange: true, minDate: "2026-01-01", maxDate: "2026-03-01" });
  await userEvent.fill(field("days.to"), "");
  await userEvent.fill(field("days.from"), "2026-03-02");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await expect.element(field("days.from")).toHaveAttribute("aria-invalid", "true");
  await userEvent.fill(field("days.from"), "2026-03-01");
  await harness.submit();
  expect(submissions.at(-1)?.days).toStrictEqual({ from: "2026-03-01", to: null });
});

it("keeps an open range's untouched native Date and the other endpoint's unfinished text", async () => {
  await mount({ allowOpenRange: true });
  await userEvent.fill(field("period.to"), "");
  await harness.submit();
  expect(submissions.at(-1)?.period).toStrictEqual({ from: ORIGINAL, to: null });
  expect(harness.read().period.from).toBe(ORIGINAL);
  await userEvent.fill(field("days.to"), "2026-02-");
  await userEvent.fill(field("days.from"), "2026-02-10");
  await harness.submit();
  expect(submissions).toHaveLength(1);
  await expect.element(field("days.to")).toHaveValue("2026-02-");
});

it("format/zone changes retire text and preserve the raw model", async () => {
  await mount();
  await userEvent.fill(field("when"), "bad");
  await update({ format: "dd/MM/yyyy", timeZone: "Pacific/Kiritimati" });
  await expect.element(field("when")).toHaveValue("02/02/2026");
  expect(harness.read().when).toBe(ORIGINAL);
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("readOnly/hidden transitions retire parse errors and custom readOnly receives raw values", async () => {
  await mount();
  await userEvent.fill(field("when"), "bad");
  await update({ readOnly: true, customReadOnly: true });
  await expect.element(body).toMatchTextContent(/raw renderer/);
  expect(harness.receivedReadOnly).toBe(ORIGINAL);
  await harness.submit();
  expect(submissions).toHaveLength(1);
  await update({});
  await userEvent.fill(field("when"), "bad");
  await update({ hidden: true });
  await harness.submit();
  expect(submissions).toHaveLength(2);
});

it("preserves malformed external models, blocks them and supports repair", async () => {
  await mount();
  harness.setWhen(new Date(NaN));
  harness.setDay("malformed");
  await expect.element(field("when")).toHaveValue("Invalid Date");
  await expect.element(field("day")).toHaveValue("malformed");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await userEvent.fill(field("when"), "2026-02-01");
  await userEvent.fill(field("day"), "2026-02-02");
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("keeps reversed typed range endpoints raw and resolves without swapping", async () => {
  await mount();
  await userEvent.fill(field("days.from"), "2026-02-25");
  await userEvent.fill(field("days.to"), "2026-02-02");
  await userEvent.keyboard("{Tab}");
  expect(harness.read().days).toStrictEqual({ from: "2026-02-25", to: "2026-02-02" });
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await expect.element(body).toMatchTextContent(/End date must be on or after/);
  await userEvent.fill(field("days.to"), "2026-02-26");
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("does not lose another endpoint's unsupported or out-of-bounds draft", async () => {
  await mount({ timeZone: "America/New_York" });
  await userEvent.fill(field("period.from"), "0099-01-01");
  await userEvent.fill(field("period.to"), "2026-02-20");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await expect.element(field("period.from")).toHaveValue("0099-01-01");
});

it("bounds changes revalidate without changing the current model and null removes the bound", async () => {
  await mount();
  await update({ minDate: "2026-02-02" });
  await harness.submit();
  expect(submissions).toHaveLength(0);
  expect(harness.read().when).toBe(ORIGINAL);
  await update({ minDate: null });
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("invalid config fails closed and recovers on a supported format", async () => {
  await mount({ format: "dd/MM/yy" });
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await update({});
  await harness.submit();
  expect(submissions).toHaveLength(1);
});

it("explicit placeholder overrides the readable format hint", async () => {
  await mount({ placeholder: "Business day" });
  await expect.element(field("when")).toHaveAttribute("placeholder", "Business day");
});

it("merges Provider/Form/field date leaves independently", async () => {
  await mount({ format: null, timeZone: null });
  await expect.element(field("when")).toHaveValue("02/02/2026");
  await expect.element(field("day")).toHaveValue("01/02/2026");
  await update({ format: "yyyy-MM-dd", timeZone: null, fieldFormat: "d MMM yyyy" });
  await expect.element(field("when")).toHaveValue("2 Feb 2026");
  await expect.element(field("day")).toHaveValue("2026-02-01");
  expect(harness.read().when).toBe(ORIGINAL);
});
