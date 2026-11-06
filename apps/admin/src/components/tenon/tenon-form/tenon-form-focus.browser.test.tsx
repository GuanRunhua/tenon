import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { mountForm, resetHarness, summary } from "#test/tenon-form.tsx";

import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "./tenon-form.tsx";

type FocusModel = {
  title: string;
  note: string;
  isAccepted: boolean;
  isEnabled: boolean;
  city: string | null;
  tags: string[];
  amount: number | null;
  code: string;
};
const FOCUS_INVALID: FocusModel = {
  title: "",
  note: "",
  isAccepted: false,
  isEnabled: false,
  city: null,
  tags: [],
  amount: null,
  code: "",
};
const FOCUS_VALID: FocusModel = {
  title: "Order",
  note: "Deliver",
  isAccepted: true,
  isEnabled: true,
  city: "syd",
  tags: ["red"],
  amount: 5,
  code: "A1",
};
const focusSubmissions: FocusModel[] = [];
// Native form handles, set by the mounted harness.
const focusForm: { replace?: (values: FocusModel) => void; submit?: () => Promise<void> } = {};

// Every member in one native form, each failing its own submit check while its value is empty,
// plus a hidden field and a root check.
function FocusHarness() {
  const form = useForm({
    defaultValues: FOCUS_INVALID,
    validators: {
      onSubmit: ({ value }) => (value.title === "root" ? "Root failure" : undefined),
    },
    onSubmit: ({ value }) => {
      focusSubmissions.push(value);
    },
  });
  useEffect(() => {
    focusForm.replace = (values) => form.reset(values);
    focusForm.submit = () => form.handleSubmit();
  }, [form]);
  const {
    TenonFormItem,
    TenonFormInput,
    TenonFormTextarea,
    TenonFormCheckbox,
    TenonFormSwitch,
    TenonFormSelect,
    TenonFormNumberInput,
  } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormInput
        name="title"
        label="Title"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Title required") }}
      />
      <TenonFormTextarea
        name="note"
        label="Note"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Note required") }}
      />
      <TenonFormCheckbox
        name="isAccepted"
        label="Terms"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Accept the terms") }}
      >
        I accept
      </TenonFormCheckbox>
      <TenonFormSwitch
        name="isEnabled"
        label="Enabled"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Turn it on") }}
      />
      <TenonFormSelect
        name="city"
        label="City"
        options={[{ value: "syd", label: "Sydney" }]}
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Choose a city") }}
      />
      <TenonFormSelect
        name="tags"
        label="Tags"
        multiple
        options={[{ value: "red", label: "Red" }]}
        validators={{ onSubmit: ({ value }) => (value.length > 0 ? undefined : "Pick a tag") }}
      />
      <TenonFormNumberInput
        name="amount"
        label="Amount"
        validators={{ onSubmit: ({ value }) => (value === null ? "Enter an amount" : undefined) }}
      />
      <TenonFormItem
        name="code"
        label="Code"
        hidden
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Code required") }}
      >
        {() => null}
      </TenonFormItem>
      <button type="submit">Save</button>
    </TenonForm>
  );
}
function handleOf<Name extends keyof typeof focusForm>(name: Name) {
  const value = focusForm[name];
  if (!value) {
    throw new Error(`Focus form handle ${name} missing`);
  }
  return value;
}

beforeEach(async () => {
  resetHarness();
  focusSubmissions.length = 0;
  await page.viewport(1280, 800);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const saveButton = page.getByRole("button", { name: "Save" });
const CONTROLS = {
  Title: page.getByRole("textbox", { name: /^Title/ }),
  Note: page.getByRole("textbox", { name: /^Note/ }),
  Terms: page.getByRole("checkbox", { name: /^Terms/ }),
  Enabled: page.getByRole("switch", { name: /^Enabled/ }),
  City: page.getByRole("combobox", { name: /^City/ }),
  Tags: page.getByRole("combobox", { name: /^Tags/ }),
  Amount: page.getByRole("textbox", { name: /^Amount/ }),
};

function mountFocusForm() {
  return mountForm(
    <QueryClientProvider client={new QueryClient()}>
      <FocusHarness />
    </QueryClientProvider>,
  );
}

it("focuses the first invalid control of every member after a failed submit through the form", async () => {
  await mountFocusForm();
  const steps: [Partial<FocusModel>, keyof typeof CONTROLS, string][] = [
    [{}, "Title", "INPUT"],
    [{ title: "Order" }, "Note", "TEXTAREA"],
    [{ note: "Deliver" }, "Terms", "checkbox"],
    [{ isAccepted: true }, "Enabled", "switch"],
    [{ isEnabled: true }, "City", "combobox"],
    [{ city: "syd" }, "Tags", "combobox"],
    [{ tags: ["red"] }, "Amount", "INPUT"],
  ];
  expect(steps).toHaveLength(7);
  let values = FOCUS_INVALID;
  for (const [fix, label, kind] of steps) {
    values = { ...values, ...fix };
    handleOf("replace")(values);
    await userEvent.click(saveButton);
    const control = CONTROLS[label];
    await expect.element(control).toHaveFocus();
    expect(control.element().getAttribute("role") ?? control.element().tagName).toBe(kind);
    await expect.element(control).toHaveAttribute("aria-invalid", "true");
    // The hidden code's summary row could take focus too; a visible control comes first.
    expect(summary()).toHaveAttribute("tabindex", "-1");
  }
  expect(focusSubmissions).toHaveLength(0);
  // A successful submit leaves focus where it was.
  handleOf("replace")(FOCUS_VALID);
  await userEvent.click(saveButton);
  await expect.poll(() => focusSubmissions).toHaveLength(1);
  await expect.element(saveButton).toHaveFocus();
});

it("focuses the summary when only hidden or root issues remain, and never for page-code submits", async () => {
  await mountFocusForm();
  expect(summary()).not.toHaveAttribute("tabindex");
  // A hidden field's issue stays in the summary; the field is never revealed.
  handleOf("replace")({ ...FOCUS_VALID, code: "" });
  await userEvent.click(saveButton);
  await expect.element(summary()).toMatchTextContent("Code: Code required");
  expect(summary()).toHaveAttribute("tabindex", "-1");
  await expect.poll(() => document.activeElement).toBe(summary());
  expect(document.querySelector('[name="code"]')).toBeNull();
  // A root issue alone also leads to the summary.
  handleOf("replace")({ ...FOCUS_VALID, title: "root" });
  await userEvent.click(saveButton);
  await expect.element(summary()).toMatchTextContent("Root failure");
  await expect.poll(() => document.activeElement).toBe(summary());
  // Page code that submits by itself owns focus.
  handleOf("replace")(FOCUS_INVALID);
  saveButton.element().focus();
  await handleOf("submit")();
  await expect.element(CONTROLS.Title).toHaveAttribute("aria-invalid", "true");
  await expect.element(saveButton).toHaveFocus();
});

it("focuses the field whose unfinished number blocked the submit", async () => {
  await mountFocusForm();
  handleOf("replace")(FOCUS_VALID);
  await expect.element(CONTROLS.Amount).toHaveValue("5");
  // Select-all plus a keystroke leaves the draft in the focused field; Enter submits from there,
  // where a press on Save would blur and settle the draft first.
  await userEvent.tripleClick(CONTROLS.Amount);
  await userEvent.keyboard("-");
  await userEvent.keyboard("{Enter}");
  await expect.element(CONTROLS.Amount).toHaveAttribute("aria-invalid", "true");
  expect(focusSubmissions).toHaveLength(0);
  await expect.element(CONTROLS.Amount).toHaveFocus();
  await expect.element(CONTROLS.Amount).toHaveValue("-");
});

it("asks for a visible focus and scrolls the target's whole field row, or the summary, into view", async () => {
  // The spies pass through, so the real focus and scroll still happen.
  const scrollIntoView = vi.spyOn(HTMLElement.prototype, "scrollIntoView");
  const focus = vi.spyOn(HTMLElement.prototype, "focus");
  await mountFocusForm();
  // After a pointer submit a checkbox shows no focus indicator unless the move asks for one.
  handleOf("replace")({ ...FOCUS_VALID, isAccepted: false });
  await userEvent.click(saveButton);
  const terms = CONTROLS.Terms;
  await expect.element(terms).toHaveFocus();
  expect(terms.element().matches(":focus-visible")).toBe(true);
  expect(focus.mock.contexts.at(-1)).toBe(terms.element());
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: true, focusVisible: true });
  // The row scrolls, label and error included, not just the control.
  const row = terms.element().closest("[data-form-field]");
  expect(scrollIntoView).toHaveBeenCalledTimes(1);
  expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(row);
  // The summary takes the same focus and scroll.
  handleOf("replace")({ ...FOCUS_VALID, code: "" });
  await userEvent.click(saveButton);
  await expect.poll(() => document.activeElement).toBe(summary());
  expect(focus.mock.contexts.at(-1)).toBe(summary());
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: true, focusVisible: true });
  expect(scrollIntoView).toHaveBeenCalledTimes(2);
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(summary());
});
