// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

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
let root: ReturnType<typeof createRoot> | undefined;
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
async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// Find a checkbox by the field label that starts its accessible name.
function checkbox(label: string) {
  for (const element of document.querySelectorAll<HTMLElement>('[role="checkbox"]')) {
    const [labelId = ""] = (element.getAttribute("aria-labelledby") ?? "").split(" ");
    if (document.getElementById(labelId)?.textContent?.includes(label)) {
      return element;
    }
  }
  throw new Error(`Checkbox ${label} missing`);
}
// Resolve every id an accessible name references.
function labelledByTexts(element: Element) {
  return (element.getAttribute("aria-labelledby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent);
}
// Activate like a pointer click, which Base UI handles on the control or its label.
async function click(element: HTMLElement) {
  await act(async () => element.click());
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  await i18n.changeLanguage("en");
  vi.unstubAllGlobals();
});

it("writes only booleans and keeps absent or null values until the user toggles", async () => {
  await mount(<Harness />);
  expect(checkbox("Terms").getAttribute("aria-checked")).toBe("true");
  expect(checkbox("Newsletter").getAttribute("aria-checked")).toBe("false");
  expect(checkbox("Archived").getAttribute("aria-checked")).toBe("false");
  expect(readValues()).toStrictEqual(DEFAULTS);
  await click(checkbox("Terms"));
  await click(checkbox("Newsletter"));
  expect(readValues()).toStrictEqual({ ...DEFAULTS, isAccepted: false, isSubscribed: true });
  await click(checkbox("Newsletter"));
  await click(checkbox("Archived"));
  expect(readValues()).toStrictEqual({
    ...DEFAULTS,
    isAccepted: false,
    isSubscribed: false,
    isArchived: true,
  });
  await act(async () => resetForm());
  expect(readValues()).toStrictEqual(DEFAULTS);
  expect(checkbox("Newsletter").getAttribute("aria-checked")).toBe("false");
  await act(async () => setArchived(true));
  expect(checkbox("Archived").getAttribute("aria-checked")).toBe("true");
  await act(async () => setArchived(null));
  expect(checkbox("Archived").getAttribute("aria-checked")).toBe("false");
  expect(readValues().isArchived).toBeNull();
});

it("toggles from its inline text, which joins the field label in the accessible name", async () => {
  await mount(<Harness />);
  expect(labelledByTexts(checkbox("Terms"))).toStrictEqual(["Terms", "I accept the terms"]);
  expect(labelledByTexts(checkbox("Archived"))).toStrictEqual(["Archived"]);
  const text = [...document.querySelectorAll<HTMLElement>("label")].find(
    (element) => element.textContent === "Send me news",
  );
  if (!text) {
    throw new Error("Inline text missing");
  }
  await click(text);
  expect(readValues().isSubscribed).toBe(true);
  expect(checkbox("Newsletter").getAttribute("aria-checked")).toBe("true");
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
  expect(checkbox("Terms").getAttribute("aria-checked")).toBe("mixed");
  expect(readValues().isAccepted).toBe(true);
  await click(checkbox("Terms"));
  expect(calls).toStrictEqual([false]);
  expect(readValues().isAccepted).toBe(true);
  isCancelling = false;
  await click(checkbox("Terms"));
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
  expect(element.getAttribute("aria-checked")).toBe("true");
  expect(element.hasAttribute("data-disabled")).toBe(false);
  expect(document.getElementById("spoofed-id")).toBeNull();
  expect(element.className).toContain("caller-class");
  expect(ref.current).toBe(element);
  await act(async () => {
    element.focus();
    element.blur();
  });
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("shows localized Yes, No and a dash when read-only, and renderReadOnly replaces them", async () => {
  await mount(<Harness readOnly />);
  const texts = () =>
    [...document.querySelectorAll(".tenon-form-read-only")].map((region) => region.textContent);
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(texts()).toStrictEqual(["Yes", empty, empty]);
  await act(async () => root?.unmount());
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
  expect(texts()).toStrictEqual(["否", "未设置"]);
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
  expect(typeCases).toBeDefined();
});
