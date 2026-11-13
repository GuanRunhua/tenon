import { useForm } from "@tanstack/react-form";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { z } from "zod";

import { Input } from "#/components/ui/input.tsx";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import {
  calls,
  ConfigConsumer,
  DEFAULTS,
  edit,
  emailInput,
  fieldMounts,
  handle,
  Harness,
  i18n,
  mountForm,
  readConfig,
  resetHarness,
  summary,
  summaryRows,
  SummarySchemaHarness,
} from "#test/tenon-form.tsx";

import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "./tenon-form.tsx";

beforeEach(async () => {
  resetHarness();
  await page.viewport(1280, 800);
});
afterEach(() => {
  applyAccountAppearance(null);
});

const fieldError = page.getByRole("alert");
const submitButton = page.getByRole("button", { name: "Submit" });

it("preserves individual native root validation messages instead of collapsing an array", async () => {
  function RootArrayHarness() {
    const form = useForm({
      defaultValues: { title: "Draft" },
      validators: { onSubmit: () => ["Review title", "Review date"] },
    });
    return (
      <TenonForm form={form}>
        <button type="submit">Submit</button>
      </TenonForm>
    );
  }
  await mountForm(<RootArrayHarness />);
  await userEvent.click(submitButton);
  await expect.element(summary()).toMatchTextContent("Review title");
  await expect.element(summary()).toMatchTextContent("Review date");
});

it("keeps native form schema field errors in their own visible helper or single hidden summary", async () => {
  await mountForm(<SummarySchemaHarness />);
  handle("setSummaryName")("");
  await handle("submit")();
  expect(handle("readSummaryErrorMap")()).toMatchObject({
    onDynamic: { name: [{ path: ["name"] }] },
  });
  await expect.element(fieldError).toHaveTextContent(i18n.t("validation.required"));
  expect(summary()).toHaveTextContent("");

  handle("setSummaryName")("Sam");
  handle("setSummarySource")("");
  await handle("submit")();
  await expect
    .element(summary())
    .toMatchTextContent(`Request source: ${i18n.t("validation.required")}`);
  expect(summaryRows()).toHaveLength(1);
  await expect.element(fieldError).not.toBeInTheDocument();
});

it("summarizes a nested unrendered schema field once using its native path key", async () => {
  await mountForm(<SummarySchemaHarness />);
  handle("setSummaryContact")("");
  await handle("submit")();
  expect(handle("readSummaryErrorMap")()).toMatchObject({
    onDynamic: { "contact.email": [{ path: ["contact", "email"] }] },
  });
  await expect
    .element(summary())
    .toMatchTextContent(`contact.email: ${i18n.t("validation.required")}`);
  expect(summaryRows()).toHaveLength(1);
});

it("keeps a previously rendered field's label for its summary row after it unmounts", async () => {
  await mountForm(<SummarySchemaHarness />);
  await mountForm(<SummarySchemaHarness isNameRendered={false} />);
  handle("setSummaryName")("");
  await handle("submit")();
  await expect
    .element(summary())
    .toMatchTextContent(`Display name: ${i18n.t("validation.required")}`);
  expect(summaryRows()).toHaveLength(1);
});

it("preserves true pathless schema errors as one root message without an empty-name field row", async () => {
  await mountForm(<SummarySchemaHarness />);
  handle("setSummaryName")("root-error");
  await handle("submit")();
  expect(handle("readSummaryErrorMap")()).toMatchObject({ onDynamic: { "": [{ path: [] }] } });
  // A lone root message is the summary's title (D-796), so there are no rows.
  await expect
    .poll(() => summary().querySelector('[data-slot="alert-title"]')?.textContent)
    .toBe(i18n.t("validation.invalid"));
  expect(summaryRows()).toHaveLength(0);
  expect(summary()).not.toMatchTextContent("Root schema diagnostic");
});

it("preserves one registration, model, input and focus across config and ambient appearance changes", async () => {
  await mountForm();
  const original = emailInput.element();
  await edit("invalid-but-owned");
  await userEvent.click(emailInput);
  await mountForm(
    <>
      <Harness profile={{ layout: "inline", size: "large", hasColon: false }} />
      <ConfigConsumer />
    </>,
  );
  applyAccountAppearance({
    id: "form-test",
    isPasswordSetupRequired: false,
    preferences: { ...DEFAULT_APPEARANCE, form: { layout: "vertical", labelWidth: 144 } },
  });
  // The ambient appearance has reached the form's configuration consumers.
  await expect.poll(() => readConfig("Tenon config")).toMatchObject({ labelWidth: 144 });
  expect(emailInput.element()).toBe(original);
  await expect.element(emailInput).toHaveValue("invalid-but-owned");
  await expect.element(emailInput).toHaveFocus();
  expect(fieldMounts.get("email")).toHaveLength(1);
  expect(handle("registrationCount")()).toBe(3);
});

it("uses native local/schema validation, one helper channel and persistent description", async () => {
  await mountForm();
  await edit("");
  await expect.element(fieldError).toHaveTextContent("Required email");
  await expect.element(page.getByText("Persistent instructions")).toBeVisible();
  await expect.element(emailInput).toHaveAttribute("aria-invalid", "true");
  expect(page.getByText("Check your inbox").elements()).toHaveLength(0);
  await edit("taken@example.test");
  await expect.element(fieldError).toHaveTextContent(i18n.t("validation.invalid"));
  await edit("valid@example.test");
  await expect.element(fieldError).not.toBeInTheDocument();
  await expect.element(page.getByText("Check your inbox")).toBeVisible();
  await expect.element(emailInput).toHaveAttribute("aria-invalid", "false");
  // Description and helper only: aria-required carries requiredness without a repeated phrase.
  const describedIds = emailInput.element().getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(describedIds).toHaveLength(2);
  for (const id of describedIds) {
    expect(document.getElementById(id)).not.toBeNull();
  }
  await expect
    .element(emailInput)
    .toHaveAccessibleDescription("Persistent instructions Check your inbox");
  await expect.element(emailInput).toHaveAttribute("aria-required", "true");
  await expect.element(emailInput).not.toHaveAccessibleName(new RegExp(i18n.t("form.required")));
  expect(document.querySelector(`label[for="${emailInput.element().id}"]`)).not.toBeNull();
});

it("clears a stale server field error on a relevant change while retaining failing local validation", async () => {
  await mountForm();
  handle("setServer")();
  await expect.element(fieldError).toHaveTextContent(i18n.t("validation.invalid"));
  expect(page.getByText(/secret remote diagnostic/).elements()).toHaveLength(0);
  await edit("");
  await expect.element(fieldError).toHaveTextContent("Required email");
  await edit("sam@example.test");
  await expect.element(fieldError).not.toBeInTheDocument();
});

it("keeps hidden and unrendered errors at form level without duplicating a visible helper", async () => {
  await mountForm();
  handle("setHidden")("");
  handle("setUnrendered")("");
  await handle("submit")();
  await edit("");
  await expect.element(summary()).toMatchTextContent("Hidden source: Hidden value required");
  await expect.element(summary()).toMatchTextContent("unrendered: Unrendered value required");
  await expect.element(summary()).toMatchTextContent("Review missing values");
  await expect.element(fieldError).toHaveTextContent("Required email");
  expect(summary()).not.toMatchTextContent("Required email");
  expect(document.querySelector('input[name="hiddenValue"]')).toBeNull();
  expect(handle("registrationCount")()).toBe(3);
  expect(calls).toHaveLength(0);
  handle("setHidden")("source");
  handle("setUnrendered")("valid");
  await edit("sam@example.test");
  await handle("submit")();
  await expect.element(summary()).toHaveTextContent("");
  expect(calls).toHaveLength(1);
});

it("switches readonly/hidden presentation without resetting native values, validation or registration", async () => {
  await mountForm();
  const originalField = fieldMounts.get("email")?.[0];
  // The required mark is a decorative glyph without a role.
  expect(document.querySelector("[data-form-mark]")).toHaveTextContent("*");
  await mountForm(<Harness readOnly />);
  await expect.element(emailInput).not.toBeInTheDocument();
  // Required and optional marks guide entry, so read-only display drops them.
  expect(document.querySelector("[data-form-mark]")).toBeNull();
  const valueRegion = page.getByRole("group", { name: /^Email/ });
  await expect.element(valueRegion).toHaveTextContent("sam@example.test");
  await expect.element(page.getByText("record: DEMO")).toBeVisible();
  handle("setEmail")("new@example.test");
  await expect.element(valueRegion).toHaveTextContent("new@example.test");
  // The fallback display shows an empty value as the muted dash and announces Empty instead.
  handle("setEmail")("");
  await expect.element(valueRegion).toMatchTextContent(i18n.t("form.emptyValue"));
  expect(valueRegion.element().querySelector('[aria-hidden="true"]')).toHaveTextContent("—");
  handle("setEmail")("new@example.test");
  await expect.element(valueRegion).toHaveTextContent("new@example.test");
  await mountForm(<Harness readOnly hidden />);
  await expect.element(valueRegion).not.toBeInTheDocument();
  expect(page.getByText("Persistent instructions").elements()).toHaveLength(0);
  expect(handle("registrationCount")()).toBe(3);
  await mountForm(<Harness readOnly fieldReadOnly={false} />);
  await expect.element(emailInput).toHaveValue("new@example.test");
  expect(document.querySelector("[data-form-mark]")).toHaveTextContent("*");
  expect(fieldMounts.get("email")).toHaveLength(1);
  expect(fieldMounts.get("email")?.[0]).toBe(originalField);
  await handle("submit")();
  expect(calls[0]).toStrictEqual({ ...DEFAULTS, email: "new@example.test" });
  expect(calls[0]?.joinedAt).toBeInstanceOf(Date);
});

it("submits and resets the raw complete model through the native form owner", async () => {
  await mountForm();
  await edit("updated@example.test");
  await userEvent.click(submitButton);
  await expect.poll(() => calls).toHaveLength(1);
  expect(calls[0]?.uiNote).toBe("local");
  expect(calls[0]?.hiddenValue).toBe("source");
  expect(calls[0]?.record).toBe("DEMO");
  await userEvent.click(page.getByRole("button", { name: "Reset" }));
  await expect.element(emailInput).toHaveValue(DEFAULTS.email);
});

it("keeps manually configured error severity separate from native validity", async () => {
  await mountForm(<Harness helperType="error" />);
  await expect.element(page.getByText("Check your inbox")).toBeVisible();
  expect(fieldError.elements()).toHaveLength(0);
  await expect.element(emailInput).toHaveAttribute("aria-invalid", "false");
  await handle("submit")();
  expect(calls).toHaveLength(1);
});

it("keeps unknown server paths and references at form level without exposing diagnostics", async () => {
  await mountForm();
  await handle("submit")();
  handle("setFormServer")();
  await expect.element(summary()).toMatchTextContent(i18n.t("errors.validation"));
  await expect.element(summary()).toMatchTextContent("form-reference");
  expect(fieldError.elements()).toHaveLength(0);
  expect(summary()).not.toMatchTextContent("untrusted diagnostic");
});

it("schema validation does not replace the raw model with transformed or stripped output", async () => {
  type Draft = { displayName: string; uiNote?: string };
  const defaultValues: Draft = { displayName: " Sam ", uiNote: "keep in draft" };
  const submitted: Draft[] = [];
  // Optional UI keys permit subset validation without implying payload projection.
  function SchemaHarness() {
    const form = useForm({
      defaultValues,
      validators: { onSubmit: z.object({ displayName: z.string().trim().min(1) }) },
      onSubmit: ({ value }) => {
        submitted.push(value);
      },
    });
    const { TenonFormItem } = useTenonFormFields(form);
    return (
      <TenonForm<Draft> form={form}>
        <TenonFormItem name="displayName" label="Name">
          {({ field, controlProps }) => (
            <Input
              {...controlProps}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
            />
          )}
        </TenonFormItem>
        <button type="submit">Submit</button>
      </TenonForm>
    );
  }
  await mountForm(<SchemaHarness />);
  await userEvent.click(submitButton);
  await expect.poll(() => submitted).toStrictEqual([defaultValues]);
  expect(submitted[0]?.displayName).toBe(" Sam ");
  expect(submitted[0]?.uiNote).toBe("keep in draft");
});

it("preserves zero-valued React feedback and custom React instructions", async () => {
  await mountForm(
    <Harness helperType="error" helperContent={0} instructions={<div>Custom instructions</div>} />,
  );
  await expect.element(emailInput).toHaveAccessibleDescription("Custom instructions 0");
  await expect.element(page.getByText("Custom instructions")).toBeVisible();
  await expect.element(emailInput).toHaveAttribute("aria-invalid", "false");
});
