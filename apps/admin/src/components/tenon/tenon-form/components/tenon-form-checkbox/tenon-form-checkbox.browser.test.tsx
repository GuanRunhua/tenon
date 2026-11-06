import { useForm } from "@tanstack/react-form";
import { createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormCheckboxProps } from "../../types/tenon-form-fields.types.ts";

type Consent = {
  isAccepted: boolean;
  isSubscribed?: boolean;
  isArchived: boolean | null;
  mustAgree: true;
  title: string;
};
const DEFAULTS: Consent = { isAccepted: true, isArchived: null, mustAgree: true, title: "Terms" };
const i18n = createI18n();
let readValues: () => Consent;
let resetForm: () => void;
let setArchived: (value: boolean | null) => void;

// Drive the public member on a real native form, capturing only its own public API.
function Harness({
  readOnly,
  control,
}: {
  readOnly?: boolean;
  control?: NonNullable<TenonFormCheckboxProps["slotProps"]>["control"];
}) {
  const form = useForm({ defaultValues: DEFAULTS });
  useEffect(() => {
    readValues = () => form.state.values;
    resetForm = () => form.reset();
    setArchived = (value) => form.setFieldValue("isArchived", value);
  }, [form]);
  const { TenonFormCheckbox } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormCheckbox name="isAccepted" label="Terms" slotProps={{ control }}>
        I accept the terms
      </TenonFormCheckbox>
      <TenonFormCheckbox name="isSubscribed" label="Newsletter">
        Send me news
      </TenonFormCheckbox>
      <TenonFormCheckbox name="isArchived" label="Archived" />
    </TenonForm>
  );
}

// Mount with the real translation owner instead of mocking strings.
function mount(element: ReactNode) {
  return render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}

// A checkbox's accessible name starts with its field label.
function checkbox(label: string) {
  return page.getByRole("checkbox", { name: new RegExp(`^${label}`) });
}

afterEach(async () => {
  await i18n.changeLanguage("en");
});

it("writes only booleans and keeps absent or null values until the user toggles", async () => {
  await mount(<Harness />);
  await expect.element(checkbox("Terms")).toBeChecked();
  await expect.element(checkbox("Newsletter")).not.toBeChecked();
  await expect.element(checkbox("Archived")).not.toBeChecked();
  expect(readValues()).toStrictEqual(DEFAULTS);
  await userEvent.click(checkbox("Terms"));
  await userEvent.click(checkbox("Newsletter"));
  expect(readValues()).toStrictEqual({ ...DEFAULTS, isAccepted: false, isSubscribed: true });
  await userEvent.click(checkbox("Newsletter"));
  await userEvent.click(checkbox("Archived"));
  expect(readValues()).toStrictEqual({
    ...DEFAULTS,
    isAccepted: false,
    isSubscribed: false,
    isArchived: true,
  });
  resetForm();
  expect(readValues()).toStrictEqual(DEFAULTS);
  await expect.element(checkbox("Terms")).toBeChecked();
  await expect.element(checkbox("Newsletter")).not.toBeChecked();
  setArchived(true);
  await expect.element(checkbox("Archived")).toBeChecked();
  setArchived(null);
  await expect.element(checkbox("Archived")).not.toBeChecked();
  expect(readValues().isArchived).toBeNull();
});

it("toggles from its inline text, which joins the field label in the accessible name", async () => {
  await mount(<Harness />);
  await expect.element(checkbox("Terms")).toHaveAccessibleName("Terms I accept the terms");
  await expect.element(checkbox("Archived")).toHaveAccessibleName("Archived");
  await userEvent.click(page.getByText("Send me news", { exact: true }));
  await expect.element(checkbox("Newsletter")).toBeChecked();
  expect(readValues().isSubscribed).toBe(true);
});

it("runs the caller's change first, honours its cancellation and keeps indeterminate display-only", async () => {
  const calls: boolean[] = [];
  let isCancelling = true;
  await mount(
    <Harness
      control={{
        indeterminate: true,
        onCheckedChange: (checked, eventDetails) => {
          calls.push(checked);
          if (isCancelling) {
            eventDetails.cancel();
          }
        },
      }}
    />,
  );
  await expect.element(checkbox("Terms")).toBePartiallyChecked();
  expect(readValues().isAccepted).toBe(true);
  await userEvent.click(checkbox("Terms"));
  expect(calls).toStrictEqual([false]);
  expect(readValues().isAccepted).toBe(true);
  isCancelling = false;
  await userEvent.click(checkbox("Terms"));
  expect(calls).toStrictEqual([false, false]);
  expect(readValues().isAccepted).toBe(false);
});

it("forwards ref, class name and blur while Tenon's binding wins over an untyped slot", async () => {
  const ref = createRef<HTMLElement>();
  const onBlur = vi.fn<() => void>();
  // A widened object is not checked for owned keys, so runtime precedence must protect them.
  const control = {
    id: "spoofed-id",
    checked: false,
    defaultChecked: false,
    disabled: true,
    "aria-labelledby": "spoofed-label",
    className: "caller-class",
    ref,
    onBlur,
  };
  await mount(<Harness control={control} />);
  const element = checkbox("Terms");
  await expect.element(element).toBeChecked();
  await expect.element(element).toHaveAccessibleName("Terms I accept the terms");
  await expect.element(element).not.toHaveAttribute("data-disabled");
  expect(document.getElementById("spoofed-id")).toBeNull();
  await expect.element(element).toHaveClass("caller-class");
  expect(ref.current).toBe(element.element());
  await userEvent.tab();
  await expect.element(element).toHaveFocus();
  await userEvent.tab();
  await expect.element(element).not.toHaveFocus();
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("shows localized Yes, No and a dash when read-only, and renderReadOnly replaces them", async () => {
  const screen = await mount(<Harness readOnly />);
  const empty = `—${i18n.t("form.emptyValue")}`;
  await expect.element(page.getByRole("group", { name: "Terms" })).toHaveTextContent("Yes");
  await expect.element(page.getByRole("group", { name: "Newsletter" })).toHaveTextContent(empty);
  await expect.element(page.getByRole("group", { name: "Archived" })).toHaveTextContent(empty);
  await screen.unmount();
  await i18n.changeLanguage("zh-CN");
  // A false answer in Chinese beside a page-supplied display for null.
  function ChinesePage() {
    const form = useForm({ defaultValues: { ...DEFAULTS, isAccepted: false } });
    const { TenonFormCheckbox } = useTenonFormFields(form);
    return (
      <TenonForm form={form} readOnly>
        <TenonFormCheckbox name="isAccepted" label="条款" />
        <TenonFormCheckbox
          name="isArchived"
          label="归档"
          renderReadOnly={({ value }) => (value === null ? "未设置" : String(value))}
        />
      </TenonForm>
    );
  }
  await mount(<ChinesePage />);
  await expect.element(page.getByRole("group", { name: "条款" })).toHaveTextContent("否");
  await expect.element(page.getByRole("group", { name: "归档" })).toHaveTextContent("未设置");
});

it("accepts only boolean paths of the model that can take both values", async () => {
  let typeCases: ReactNode;
  // Each invalid element exists only for the compiler; none of them renders.
  function TypeCases() {
    const form = useForm({ defaultValues: DEFAULTS });
    const { TenonFormCheckbox } = useTenonFormFields(form);
    const cases = (
      <>
        {/* @ts-expect-error -- A string leaf is not a boolean name. */}
        <TenonFormCheckbox name="title" label="Title" />
        {/* @ts-expect-error -- A true-only leaf cannot take false. */}
        <TenonFormCheckbox name="mustAgree" label="Must agree" />
        {/* @ts-expect-error -- The path is outside the model. */}
        <TenonFormCheckbox name="isDeleted" label="Deleted" />
        <TenonFormCheckbox
          name="isAccepted"
          label="Terms"
          // @ts-expect-error -- Tenon owns the checked state.
          slotProps={{ control: { checked: true } }}
        />
      </>
    );
    useEffect(() => {
      typeCases = cases;
    });
    return null;
  }
  await mount(<TypeCases />);
  await expect.poll(() => typeCases).toBeDefined();
});
