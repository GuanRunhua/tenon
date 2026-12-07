import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";

import type { DateInputSlot } from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import {
  field,
  harness,
  inputElement,
  mount,
  openPopup,
  otherInput,
  resetHarness,
  submissions,
  update,
} from "#test/date-picker-form.tsx";
import type { FieldName, HarnessProps } from "#test/date-picker-form.tsx";

afterEach(() => {
  resetHarness();
});

type Edit = { inputType: string; data: string | null; isComposing: boolean; cancelable: boolean };
// Keeps each beforeinput event from capture; its final defaultPrevented is read after dispatch.
function recordBeforeInput(name: FieldName) {
  const events: InputEvent[] = [];
  inputElement(name).addEventListener("beforeinput", (event) => events.push(event), {
    capture: true,
  });
  return {
    edits: () =>
      events.map(({ inputType, data, isComposing, cancelable }): Edit => ({
        inputType,
        data,
        isComposing,
        cancelable,
      })),
    prevented: () => events.filter((event) => event.defaultPrevented).length,
  };
}
// An input method composes text and commits it, as CDP's IME commands do.
async function compose(text: string) {
  const session = cdp();
  await session.send("Input.imeSetComposition", {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  });
  await session.send("Input.insertText", { text });
}

it.each(["when", "days.from", "days.to"] as const)(
  "softly completes numeric separators while typing in %s",
  async (name) => {
    await mount({ format: "dd/MM/yyyy" });
    await userEvent.click(field(name));
    await userEvent.fill(field(name), "");
    await userEvent.keyboard("10");
    await expect.element(field(name)).toHaveValue("10/");
    await expect.element(field(name)).toHaveFocus();
    expect(openPopup()).not.toBeNull();
    await userEvent.keyboard("/10/2026");
    await expect.element(field(name)).toHaveValue("10/10/2026");
    await expect.element(field(name)).toHaveFocus();
    expect(submissions).toHaveLength(0);
  },
);

it("separator deletion stays deleted until a new digit resumes the next segment", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await userEvent.fill(field("day"), "");
  await userEvent.keyboard("10");
  await expect.element(field("day")).toHaveValue("10/");
  await userEvent.keyboard("{Backspace}");
  await expect.element(field("day")).toHaveValue("10");
  await userEvent.keyboard("1");
  await expect.element(field("day")).toHaveValue("10/1");
  await userEvent.keyboard("{Backspace}{Backspace}{Backspace}");
  await expect.element(field("day")).toHaveValue("1");
  expect(harness.read().day).toBeNull();
});

it("soft completion keeps manual unpadded text and invalid pasted text/model safety", async () => {
  await mount({ format: "dd/MM/yyyy" });
  // Copy the text from another field, then paste it over the day.
  await userEvent.fill(otherInput, "bad01/02/2026!");
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.copy();
  await userEvent.click(field("day"));
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  const recorder = recordBeforeInput("day");
  await userEvent.paste();
  expect(recorder.edits()).toMatchObject([{ inputType: "insertFromPaste" }]);
  await expect.element(field("day")).toHaveValue("bad01/02/2026!");
  expect(harness.read().day).toBe("2026-02-01");
  await harness.submit();
  expect(submissions).toHaveLength(0);
  await userEvent.fill(field("day"), "");
  await userEvent.keyboard("1/1/2026");
  await expect.element(field("day")).toHaveValue("1/1/2026");
  expect(harness.read().day).toBe("2026-01-01");
});

it("keeps middle/selection, composition and history edits raw", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await userEvent.click(field("day"));
  const day = inputElement("day");
  // A digit typed inside the text, after "0" of "01/02/2026".
  await userEvent.keyboard("{Home}{ArrowRight}9");
  await expect.element(field("day")).toHaveValue("091/02/2026");
  expect(day.selectionStart).toBe(2);
  // Text inserted at once at the end, as an input method or autofill does.
  await userEvent.fill(field("day"), "");
  await cdp().send("Input.insertText", { text: "10" });
  await expect.element(field("day")).toHaveValue("10");
  await userEvent.fill(field("day"), "1");
  const recorder = recordBeforeInput("day");
  await compose("0");
  await expect.element(field("day")).toHaveValue("10");
  expect(recorder.edits()).toContainEqual(
    expect.objectContaining({ inputType: "insertCompositionText", isComposing: true }),
  );
  await userEvent.keyboard("{ControlOrMeta>}z{/ControlOrMeta}");
  await expect.element(field("day")).toHaveValue("1");
  await userEvent.keyboard("{ControlOrMeta>}{Shift>}z{/Shift}{/ControlOrMeta}");
  await expect.element(field("day")).toHaveValue("10");
  expect(recorder.edits().map((edit) => edit.inputType)).toContain("historyUndo");
  expect(recorder.prevented()).toBe(0);
});

it("completes full-year canonical text and retires separator drafts on reset/context change", async () => {
  await mount();
  await userEvent.fill(field("day"), "");
  await userEvent.keyboard("00990101");
  await expect.element(field("day")).toHaveValue("0099-01-01");
  expect(harness.read().day).toBe("0099-01-01");
  harness.reset();
  await expect.element(field("day")).toHaveValue("2026-02-01");
  await userEvent.fill(field("day"), "");
  await update({ format: "dd/MM/yyyy" });
  await userEvent.click(field("day"));
  await userEvent.keyboard("10");
  await expect.element(field("day")).toHaveValue("10/");
  await update({ format: "yyyy-MM-dd" });
  await expect.element(field("day")).toHaveValue("");
  expect(harness.read().day).toBeNull();
});

it("consumes redundant separators and respects canceled native edits", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await userEvent.fill(field("day"), "");
  await userEvent.keyboard("10");
  await expect.element(field("day")).toHaveValue("10/");
  await userEvent.keyboard("/");
  await expect.element(field("day")).toHaveValue("10/");
  // At "10" a typed digit would complete to "10/1"; a canceled one leaves the text alone.
  await userEvent.keyboard("{Backspace}");
  await expect.element(field("day")).toHaveValue("10");
  const prevent = (event: Event) => event.preventDefault();
  inputElement("day").addEventListener("beforeinput", prevent, { capture: true });
  await userEvent.keyboard("1");
  await expect.element(field("day")).toHaveValue("10");
});

it("leaves maxLength-constrained edits native without a partial separator", async () => {
  await mount({ format: "dd/MM/yyyy", inputSlot: { maxLength: 2 } });
  await userEvent.fill(field("when"), "");
  await userEvent.keyboard("10");
  await expect.element(field("when")).toHaveValue("10");
});

it.each([false, true])(
  "preserves slot React beforeinput capture=%s callback and cancellation",
  async (capture) => {
    const onBeforeInput = vi.fn<NonNullable<DateInputSlot["onBeforeInput"]>>((event) => {
      event.preventDefault();
    });
    await mount({
      format: "dd/MM/yyyy",
      inputSlot: capture ? { onBeforeInputCapture: onBeforeInput } : { onBeforeInput },
    });
    await userEvent.click(field("when"));
    await expect.element(field("when")).toHaveValue("01/02/2026");
    await userEvent.keyboard("0");
    expect(onBeforeInput).toHaveBeenCalledOnce();
    await expect.element(field("when")).toHaveValue("01/02/2026");
  },
);

const SLOT_CASES = [
  { name: "when", capture: false },
  { name: "days.from", capture: false },
  { name: "days.to", capture: false },
  { name: "when", capture: true },
  { name: "days.from", capture: true },
  { name: "days.to", capture: true },
] as const;
it.each(SLOT_CASES)(
  "leaves $name native with slot beforeinput capture=$capture without disabling its sibling",
  async ({ name, capture }) => {
    expect(SLOT_CASES).toHaveLength(6);
    const onBeforeInput = vi.fn<NonNullable<DateInputSlot["onBeforeInput"]>>();
    const props: HarnessProps = { format: "dd/MM/yyyy" };
    const slot: DateInputSlot = capture
      ? { onBeforeInputCapture: onBeforeInput }
      : { onBeforeInput };
    if (name === "when") {
      props.inputSlot = slot;
    } else if (name === "days.from") {
      props.fromInputSlot = slot;
    } else {
      props.toInputSlot = slot;
    }
    await mount(props);
    await userEvent.fill(field(name), "1");
    await userEvent.keyboard("0");
    await expect.element(field(name)).toHaveValue("10");
    expect(onBeforeInput).toHaveBeenCalled();

    const other = name === "days.to" ? "days.from" : "days.to";
    await userEvent.fill(field(other), "");
    await userEvent.keyboard("10");
    await expect.element(field(other)).toHaveValue("10/");

    await update({ format: "dd/MM/yyyy" });
    await userEvent.fill(field(name), "1");
    await userEvent.keyboard("0");
    await expect.element(field(name)).toHaveValue("10/");

    await update(props);
    await userEvent.fill(field(name), "1");
    await userEvent.keyboard("0");
    await expect.element(field(name)).toHaveValue("10");
  },
);

it("leaves non-tail, composition, paste and multi-character edits native", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await userEvent.fill(field("day"), "1");
  const recorder = recordBeforeInput("day");
  // A composed "0" at the end of "1".
  await compose("0");
  await expect.element(field("day")).toHaveValue("10");
  // A pasted "0" at the end of "1".
  await userEvent.fill(field("day"), "1");
  await userEvent.fill(otherInput, "0");
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.copy();
  await userEvent.click(field("day"));
  await userEvent.keyboard("{End}");
  await userEvent.paste();
  await expect.element(field("day")).toHaveValue("10");
  // "00" inserted at once at the end of "1".
  await userEvent.fill(field("day"), "1");
  await cdp().send("Input.insertText", { text: "00" });
  await expect.element(field("day")).toHaveValue("100");
  // A "0" typed over the selected "1".
  await userEvent.fill(field("day"), "1");
  await userEvent.keyboard("{Home}{Shift>}{End}{/Shift}0");
  await expect.element(field("day")).toHaveValue("0");
  // A "0" typed before "1".
  await userEvent.fill(field("day"), "1");
  await userEvent.keyboard("{Home}0");
  await expect.element(field("day")).toHaveValue("01");
  expect(recorder.prevented()).toBe(0);
  expect(recorder.edits().map((edit) => edit.inputType)).toEqual(
    expect.arrayContaining(["insertCompositionText", "insertFromPaste", "insertText"]),
  );
});

// Chromium's own input never sends these two tail insertText shapes, but other engines and input
// methods may: a composing insertText, and one that cannot be canceled. Dispatched beforeinput
// performs no edit, so completion would be the only change.
const FOREIGN_EDITS: InputEventInit[] = [
  { inputType: "insertText", data: "0", isComposing: true, cancelable: true },
  { inputType: "insertText", data: "0", isComposing: false, cancelable: false },
];
it.each(FOREIGN_EDITS)(
  "leaves a foreign tail beforeinput native: composing=$isComposing cancelable=$cancelable",
  async (init) => {
    expect(FOREIGN_EDITS).toHaveLength(2);
    await mount({ format: "dd/MM/yyyy" });
    await userEvent.fill(field("day"), "1");
    await userEvent.keyboard("{End}");
    const day = inputElement("day");
    expect(day.selectionStart).toBe(1);
    const model = harness.read().day;
    expect(day.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, ...init }))).toBe(true);
    await expect.element(field("day")).toHaveValue("1");
    expect(harness.read().day).toBe(model);
  },
);
