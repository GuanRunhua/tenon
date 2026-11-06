import { useForm } from "@tanstack/react-form";
import { createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormTextareaProps } from "../../types/tenon-form-fields.types.ts";

type Notes = { summary: string; details: string | null; remarks?: string; isPinned: boolean };
const DEFAULTS: Notes = { summary: "First line\nSecond  line", details: null, isPinned: false };
const i18n = createI18n();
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
function mount(element: ReactNode) {
  return render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}
const summary = page.getByRole("textbox", { name: "Summary", exact: true });
const details = page.getByRole("textbox", { name: "Details", exact: true });
const remarks = page.getByRole("textbox", { name: "Remarks", exact: true });
// Read every read-only display in field order; the display has no role, so only its class reaches it.
function readOnlyRegions() {
  return [...document.querySelectorAll<HTMLElement>(".tenon-form-read-only")];
}

it("writes line breaks and spaces unchanged and keeps declared null or absent values", async () => {
  await mount(<Harness />);
  await expect.element(summary).toHaveValue("First line\nSecond  line");
  await expect.element(details).toHaveValue("");
  await expect.element(remarks).toHaveValue("");
  expect(readValues()).toStrictEqual(DEFAULTS);
  await userEvent.fill(details, " one\n\ntwo ");
  await userEvent.fill(summary, "");
  expect(readValues()).toStrictEqual({ ...DEFAULTS, summary: "", details: " one\n\ntwo " });
  resetForm();
  await expect.element(details).toHaveValue("");
  expect(readValues()).toStrictEqual(DEFAULTS);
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
  await expect.element(summary).toHaveValue(DEFAULTS.summary);
  const element = summary.element();
  expect(element.id).not.toBe("spoofed-id");
  await expect.element(summary).not.toHaveAttribute("readonly");
  expect(ref.current).toBe(element);
  await expect.element(summary).toHaveClass("caller-class");
  await expect.element(summary).toHaveAttribute("rows", "4");
  await expect.element(summary).toHaveAttribute("maxlength", "200");
  await expect.element(summary).toHaveAttribute("placeholder", "Describe the change");
  await expect.element(summary).toHaveFocus();
  await userEvent.fill(summary, "Edited");
  expect(order).toStrictEqual([`caller:${DEFAULTS.summary}`]);
  expect(readValues().summary).toBe("Edited");
  await userEvent.tab();
  expect(order).toStrictEqual([`caller:${DEFAULTS.summary}`, "caller-blur"]);
  // Explicit rows fix the height; without rows the textarea grows with its content.
  const lines = Array.from({ length: 12 }, (_, index) => `Line ${index}`).join("\n");
  const fixedHeight = element.getBoundingClientRect().height;
  const grownFrom = details.element().getBoundingClientRect().height;
  await userEvent.fill(summary, lines);
  await userEvent.fill(details, lines);
  await expect
    .poll(() => details.element().getBoundingClientRect().height)
    .toBeGreaterThan(grownFrom);
  expect(element.getBoundingClientRect().height).toBe(fixedHeight);
});

it("keeps line breaks in read-only text, shows a dash when empty and lets renderReadOnly replace it", async () => {
  const screen = await mount(<Harness readOnly />);
  await expect.element(page.getByText("First line", { exact: false })).toBeVisible();
  const regions = readOnlyRegions();
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(regions.map((region) => region.textContent)).toStrictEqual([
    DEFAULTS.summary,
    empty,
    empty,
  ]);
  // Rendered text keeps the line break and both spaces, which normal white-space would collapse.
  expect(regions[0]?.innerText).toBe(DEFAULTS.summary);
  await screen.unmount();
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
  await expect.element(page.getByText("No details", { exact: true })).toBeVisible();
  expect(readOnlyRegions().map((region) => region.textContent)).toStrictEqual(["No details"]);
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
  await expect.poll(() => typeCases).toBeDefined();
});
