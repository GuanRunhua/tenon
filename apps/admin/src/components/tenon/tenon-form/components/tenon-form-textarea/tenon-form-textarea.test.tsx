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
import type { TenonFormTextareaProps } from "../../types/tenon-form-fields.types.ts";

type Notes = { summary: string; details: string | null; remarks?: string; isPinned: boolean };
const DEFAULTS: Notes = { summary: "First line\nSecond  line", details: null, isPinned: false };
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
let readValues: () => Notes;
let resetForm: () => void;

// Drive the public member on a real native form, capturing only its own public API.
function Harness({
  readOnly,
  control,
}: {
  readOnly?: boolean;
  control?: NonNullable<TenonFormTextareaProps["slotProps"]>["control"];
}) {
  const form = useForm({ defaultValues: DEFAULTS });
  useEffect(() => {
    readValues = () => form.state.values;
    resetForm = () => form.reset();
  }, [form]);
  const { TenonFormTextarea } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormTextarea
        name="summary"
        label="Summary"
        rows={4}
        maxLength={200}
        placeholder="Describe the change"
        autoFocus
        slotProps={{ control }}
      />
      <TenonFormTextarea name="details" label="Details" />
      <TenonFormTextarea name="remarks" label="Remarks" />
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
// Fail clearly if an editable control unexpectedly disappears.
function textarea(name: string) {
  const element = document.querySelector<HTMLTextAreaElement>(`textarea[name="${name}"]`);
  if (!element) {
    throw new Error(`Textarea ${name} missing`);
  }
  return element;
}
// Use the browser setter so React receives a real controlled input event.
async function typeText(element: HTMLTextAreaElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Native value setter missing");
  }
  await act(async () => {
    descriptor.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("writes line breaks and spaces unchanged and keeps declared null or absent values", async () => {
  await mount(<Harness />);
  expect(textarea("summary").value).toBe("First line\nSecond  line");
  expect(textarea("details").value).toBe("");
  expect(textarea("remarks").value).toBe("");
  expect(readValues()).toStrictEqual(DEFAULTS);
  await typeText(textarea("details"), " one\n\ntwo ");
  await typeText(textarea("summary"), "");
  expect(readValues()).toStrictEqual({ ...DEFAULTS, summary: "", details: " one\n\ntwo " });
  await act(async () => resetForm());
  expect(readValues()).toStrictEqual(DEFAULTS);
  expect(textarea("details").value).toBe("");
});

it("passes top-level attributes, fixes explicit rows and keeps Tenon's binding over the slot", async () => {
  const ref = createRef<HTMLTextAreaElement>();
  const order: string[] = [];
  // A widened object is not checked for owned keys, so runtime precedence must protect them.
  const control = {
    id: "spoofed-id",
    value: "spoofed-value",
    readOnly: true,
    className: "caller-class",
    ref,
    onChange: () => order.push(`caller:${readValues().summary}`),
    onBlur: () => order.push("caller-blur"),
  };
  await mount(<Harness control={control} />);
  const element = textarea("summary");
  expect(element.id).not.toBe("spoofed-id");
  expect(element.readOnly).toBe(false);
  expect(element.value).toBe(DEFAULTS.summary);
  expect(ref.current).toBe(element);
  expect(element.className).toContain("caller-class");
  expect(element.className).toContain("field-sizing-fixed");
  expect(textarea("details").className).not.toContain("field-sizing-fixed");
  expect(element.rows).toBe(4);
  expect(element.maxLength).toBe(200);
  expect(element.placeholder).toBe("Describe the change");
  expect(document.activeElement).toBe(element);
  await typeText(element, "Edited");
  expect(order).toStrictEqual([`caller:${DEFAULTS.summary}`]);
  expect(readValues().summary).toBe("Edited");
  await act(async () => {
    element.focus();
    element.blur();
  });
  expect(order).toStrictEqual([`caller:${DEFAULTS.summary}`, "caller-blur"]);
});

it("keeps line breaks in read-only text, shows a dash when empty and lets renderReadOnly replace it", async () => {
  await mount(<Harness readOnly />);
  const regions = [...document.querySelectorAll(".tenon-form-read-only")];
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(regions.map((region) => region.textContent)).toStrictEqual([
    DEFAULTS.summary,
    empty,
    empty,
  ]);
  expect(regions[0]?.querySelector(".whitespace-pre-wrap")?.textContent).toBe(DEFAULTS.summary);
  await act(async () => root?.unmount());
  // A page-supplied read-only display replaces the default dash.
  function CustomPage() {
    const form = useForm({ defaultValues: DEFAULTS });
    const { TenonFormTextarea } = useTenonFormFields(form);
    return (
      <TenonForm form={form} readOnly>
        <TenonFormTextarea
          name="details"
          label="Details"
          renderReadOnly={({ value }) => value ?? "No details"}
        />
      </TenonForm>
    );
  }
  await mount(<CustomPage />);
  expect(document.querySelector(".tenon-form-read-only")?.textContent).toBe("No details");
});

it("accepts only plain string paths of the model", async () => {
  let typeCases: ReactNode;
  // Each invalid element exists only for the compiler; none of them renders.
  function TypeCases() {
    const form = useForm({ defaultValues: DEFAULTS });
    const { TenonFormTextarea } = useTenonFormFields(form);
    const cases = (
      <>
        {/* @ts-expect-error -- A boolean leaf is not a text name. */}
        <TenonFormTextarea name="isPinned" label="Pinned" />
        {/* @ts-expect-error -- The path is outside the model. */}
        <TenonFormTextarea name="title" label="Title" />
        {/* @ts-expect-error -- Tenon owns the control id and its label association. */}
        <TenonFormTextarea name="summary" label="Notes" slotProps={{ control: { id: "x" } }} />
        {/* @ts-expect-error -- Rows is a top-level prop, not a slot prop. */}
        <TenonFormTextarea name="summary" label="Notes" slotProps={{ control: { rows: 2 } }} />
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
