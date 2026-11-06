import type { Autocomplete } from "@base-ui/react/autocomplete";
import { useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonFormStepContext, TENON_FORM_IDLE_STEP } from "../../hooks/use-tenon-form-scope.ts";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormAutoCompleteProps } from "../../types/tenon-form-autocomplete.types.ts";

type Model = { text: string | null; absent?: string | null; rebound: string | null };
const DEFAULTS: Model = { text: null, rebound: "Sarah" };
const ITEMS = ["Sam", "Sarah", "Samuel"];
const i18n = createI18n();
const writes = vi.fn<(value: string | null) => void>();
const blurs = vi.fn<() => void>();
const submissions: Model[] = [];
let read: () => Model;
let submit: () => Promise<void>;
let setText: (value: string | null) => void;
const live = { locked: false };
type Props = Partial<TenonFormAutoCompleteProps> & {
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  locked?: boolean;
  capture?: () => void;
  name?: "text" | "rebound";
};

// Real native fields expose their model and callbacks; popup and composition stay owned by Base UI.
function Harness({
  items = ITEMS,
  readOnly,
  disabled,
  hidden,
  locked = false,
  capture,
  name = "text",
  ...props
}: Props) {
  const form = useForm({
    defaultValues: DEFAULTS,
    onSubmit: ({ value }) => {
      submissions.push(value);
    },
  });
  const { TenonFormAutoComplete } = useTenonFormFields(form);
  useEffect(() => {
    read = () => form.state.values;
    submit = () => form.handleSubmit();
    setText = (value) => form.setFieldValue("text", value);
  }, [form]);
  return (
    <TenonForm form={form} readOnly={readOnly} disabled={disabled} onClickCapture={capture}>
      <TenonFormStepContext.Provider
        value={{ ...TENON_FORM_IDLE_STEP, isLocked: locked, canInteract: () => !live.locked }}
      >
        <TenonFormAutoComplete
          name={name}
          label="Person"
          description="Free text is allowed"
          items={items}
          allowClear
          hidden={hidden}
          {...props}
          listeners={{ onChange: ({ value }) => writes(value), onBlur: () => blurs() }}
        />
        <TenonFormAutoComplete name="absent" label="Optional" items={[]} />
      </TenonFormStepContext.Provider>
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
      <button type="button">Outside</button>
    </TenonForm>
  );
}
function tree(props: Props = {}) {
  return (
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>
  );
}
async function mount(props: Props = {}) {
  const screen = await render(tree(props));
  return (next: Props = {}) => screen.rerender(tree(next));
}
const input = page.getByRole("combobox", { name: "Person" });
function option(text: string) {
  return page.getByRole("option", { name: text, exact: true });
}
// The open state is the combobox's own expanded state.
async function expectOpen(open: boolean) {
  await expect.element(input).toHaveAttribute("aria-expanded", String(open));
}
// While suggestions are open, Base UI hides the rest of the page from assistive technology
// (aria-hidden), but the pointer still reaches it.
function hiddenButton(name: string) {
  return page.getByRole("button", { name, exact: true, includeHidden: true });
}
async function key(value: string) {
  await userEvent.keyboard(`{${value}}`);
}

afterEach(() => {
  writes.mockClear();
  blurs.mockClear();
  submissions.length = 0;
  live.locked = false;
});

it("preserves null/absence on mount and writes untrimmed free text and empty Clear", async () => {
  await mount();
  await submit();
  expect(submissions[0]).toStrictEqual(DEFAULTS);
  expect(read()).not.toHaveProperty("absent");
  await userEvent.fill(input, "  Unmatched person  ");
  expect(read().text).toBe("  Unmatched person  ");
  await userEvent.click(hiddenButton("Clear"));
  expect(read().text).toBe("");
  expect(writes).toHaveBeenCalledTimes(2);
});
it("accepts native suggestions once without submitting and closes while retaining text", async () => {
  await mount();
  await userEvent.fill(input, "Sa");
  await userEvent.click(option("Sarah"));
  expect(read().text).toBe("Sarah");
  expect(submissions).toHaveLength(0);
  expect(writes.mock.calls.map(([value]) => value)).toStrictEqual(["Sa", "Sarah"]);
  await expectOpen(false);
  await key("ArrowDown");
  await expectOpen(true);
  await key("Escape");
  expect(read().text).toBe("Sarah");
  await expectOpen(false);
});
it("retains native highlighted Enter and composition semantics with ordinary free-text submission", async () => {
  const screen = await render(tree());
  await userEvent.fill(input, "Sa");
  await key("ArrowDown");
  await key("Enter");
  expect(read().text).toBe("Sam");
  expect(submissions).toHaveLength(0);
  await userEvent.fill(input, "zz");
  await key("Enter");
  await expect.poll(() => submissions.at(-1)?.text).toBe("zz");
  await userEvent.fill(input, "Sa");
  await key("ArrowDown");
  await expect.element(option("Sam")).toHaveAttribute("data-highlighted");
  // Record each Enter on the React root after React's handlers. A real input method consumes its
  // composing Enter; a CDP key event has none behind it, so the recorder keeps the composing Enter
  // from the browser's implicit submission after recording it.
  const enters: { isComposing: boolean; defaultPrevented: boolean }[] = [];
  screen.container.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      enters.push({ isComposing: event.isComposing, defaultPrevented: event.defaultPrevented });
      if (event.isComposing) {
        event.preventDefault();
      }
    }
  });
  const before = writes.mock.calls.length;
  const submitted = submissions.length;
  // Chromium composes through its input method API: recompose the typed "a", which leaves the
  // text and the highlighted suggestion as they were.
  const session = cdp();
  await session.send("Input.imeSetComposition", {
    text: "a",
    selectionStart: 1,
    selectionEnd: 1,
    replacementStart: 1,
    replacementEnd: 2,
  });
  await expect.element(option("Sam")).toHaveAttribute("data-highlighted");
  const keyEvents: ("rawKeyDown" | "keyUp")[] = ["rawKeyDown", "keyUp"];
  for (const type of keyEvents) {
    await session.send("Input.dispatchKeyEvent", {
      type,
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 229,
    });
  }
  expect(enters).toStrictEqual([{ isComposing: true, defaultPrevented: false }]);
  expect(read().text).toBe("Sa");
  expect(writes).toHaveBeenCalledTimes(before);
  expect(submissions).toHaveLength(submitted);
  await expectOpen(true);
  await session.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
});
it("loading removes every selectable old item and does not reopen a user-closed popup", async () => {
  const rerender = await mount();
  await userEvent.fill(input, "Sa");
  await key("ArrowDown");
  await expect.element(option("Sam")).toBeVisible();
  await rerender({ loading: true, items: ITEMS });
  await expect.element(page.getByText("Loading suggestions…", { exact: true })).toBeVisible();
  expect(page.getByRole("option").elements()).toHaveLength(0);
  await key("Enter");
  expect(read().text).toBe("Sa");
  await expect.poll(() => submissions.at(-1)?.text).toBe("Sa");
  await key("ArrowDown");
  await key("Escape");
  await expectOpen(false);
  await rerender({ loading: false, items: ["Sam", "Sandy"] });
  await expectOpen(false);
  expect(page.getByRole("option").elements()).toHaveLength(0);
  expect(read().text).toBe("Sa");
});
it("settled empty and failed reads preserve schema-valid free text", async () => {
  const rerender = await mount({ items: [] });
  await userEvent.fill(input, "No directory match");
  await expect.element(page.getByText(/No suggestions/)).toBeVisible();
  await submit();
  expect(submissions.at(-1)?.text).toBe("No directory match");
  await rerender({ loading: true, items: ITEMS });
  await rerender({ loading: false, items: [] });
  expect(read().text).toBe("No directory match");
  await expect.element(input).toHaveValue("No directory match");
});
it("supports caller filtering=null and real native change details/cancellation", async () => {
  const onValueChange = vi.fn<NonNullable<Autocomplete.Root.Props<string>["onValueChange"]>>();
  const rerender = await mount({
    items: ["External result"],
    slotProps: { root: { filter: null, onValueChange } },
  });
  await userEvent.fill(input, "unrelated");
  await userEvent.click(option("External result"));
  expect(onValueChange).toHaveBeenLastCalledWith(
    "External result",
    expect.objectContaining({ reason: "item-press", event: expect.any(MouseEvent) }),
  );
  const onCancel: NonNullable<
    NonNullable<NonNullable<TenonFormAutoCompleteProps["slotProps"]>["root"]>["onValueChange"]
  > = (_value, details) => details.cancel();
  await rerender({ slotProps: { root: { onValueChange: onCancel } } });
  await userEvent.fill(input, "Blocked");
  expect(read().text).toBe("External result");
});
it("external replacement and semantic Reset close suggestions without rewriting absence", async () => {
  await mount();
  await userEvent.fill(input, "Sa");
  await expectOpen(true);
  setText("External");
  await expect.element(input).toHaveValue("External");
  await expectOpen(false);
  await userEvent.fill(input, "Sa");
  await expectOpen(true);
  await userEvent.click(hiddenButton("Reset"));
  await expect.element(input).toHaveValue("");
  expect(read()).toStrictEqual(DEFAULTS);
  await expectOpen(false);
});
it("keeps ordinary read-only/disabled/hidden model behavior and rejects late workflow mutations", async () => {
  const rerender = await mount();
  await userEvent.fill(input, "Sa");
  await expectOpen(true);
  await rerender({ disabled: true });
  await expect.element(input).toBeDisabled();
  await expectOpen(false);
  expect(read().text).toBe("Sa");
  await rerender({ readOnly: true });
  await expect.element(page.getByRole("group", { name: "Person" })).toHaveTextContent("Sa");
  expect(page.getByRole("combobox").elements()).toHaveLength(0);
  await rerender({ hidden: true });
  await submit();
  expect(submissions.at(-1)?.text).toBe("Sa");
  await rerender({
    capture: () => {
      live.locked = true;
    },
  });
  await userEvent.fill(input, "Sa");
  await key("ArrowDown");
  await userEvent.click(option("Sam"));
  expect(live.locked).toBe(true);
  expect(read().text).toBe("Sa");
  await rerender({ locked: true });
  await expectOpen(false);
});
it("takes the no-op decision from current native value after a capture-phase write", async () => {
  let captured = false;
  await mount({
    capture: () => {
      if (!captured) {
        captured = true;
        setText("Sam");
      }
    },
  });
  await userEvent.fill(input, "Sa");
  await userEvent.click(option("Sam"));
  expect(read().text).toBe("Sam");
  expect(writes.mock.calls.map(([value]) => value)).toStrictEqual(["Sa", "Sam"]);
});

it("retires the native suggestion view when the binding name changes", async () => {
  const rerender = await mount();
  await userEvent.fill(input, "Sa");
  await expectOpen(true);
  await rerender({ name: "rebound" });
  await expect.element(input).toHaveAttribute("name", "rebound");
  await expect.element(input).toHaveValue("Sarah");
  await expectOpen(false);
  expect(read().text).toBe("Sa");
});

it("rechecks a live workflow lock acquired by the native open callback", async () => {
  const onOpenChange = vi.fn<() => void>(() => {
    live.locked = true;
  });
  await mount({ slotProps: { root: { onOpenChange } } });
  await userEvent.tab();
  await expect.element(input).toHaveFocus();
  await key("ArrowDown");
  expect(onOpenChange).toHaveBeenCalled();
  await expectOpen(false);
});
