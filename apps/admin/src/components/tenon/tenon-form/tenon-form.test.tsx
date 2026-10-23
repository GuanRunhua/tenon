import { revalidateLogic, useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

// @vitest-environment jsdom
import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import {
  DEFAULT_FORM_PRESENTATION,
  useFormPresentation,
} from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { Input } from "#/components/ui/input.tsx";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import { TENON_ERRORS, TenonRemoteException, VALIDATION_RULES } from "@tenon/exceptions";

import { TenonFormConfigProvider } from "./components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormItemPresentationProps } from "./components/tenon-form-field/tenon-form-field.tsx";
import { useTenonFormConfig } from "./hooks/use-tenon-form-config.ts";
import type { TenonDescriptionConfig, TenonFormConfig } from "./hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "./tenon-form.tsx";
import { resolveDescriptionConfig } from "./utils/description-config.util.ts";
import { getTenonFieldFeedback } from "./utils/form-feedback.util.ts";

type Model = {
  email: string;
  record: string;
  hiddenValue: string;
  unrendered: string;
  uiNote: string;
  joinedAt: Date;
};
const DEFAULTS: Model = {
  email: "sam@example.test",
  record: "DEMO",
  hiddenValue: "source",
  unrendered: "valid",
  uiNote: "local",
  joinedAt: new Date("2026-10-01T00:00:00Z"),
};
const calls: Model[] = [];
const fieldMounts = new Map<string, object[]>();
let root: ReturnType<typeof createRoot> | undefined;
let submit: () => Promise<void>;
let setEmail: (value: string) => void;
let setHidden: (value: string) => void;
let setUnrendered: (value: string) => void;
let setServer: () => void;
let setFormServer: () => void;
let setSummaryName: (value: string) => void;
let setSummarySource: (value: string) => void;
let setSummaryContact: (value: string) => void;
let readSummaryErrorMap: () => unknown;
let registrationCount: () => number;
const i18n = createI18n();

// Drive the real public bound Item and existing Input; no injected production test owner.
function Harness({
  readOnly,
  helperType = "warning",
  helperContent = "Check your inbox",
  instructions = "Persistent instructions",
  hidden = false,
  fieldReadOnly,
  profile = {},
}: {
  readOnly?: boolean;
  helperType?: "info" | "warning" | "error";
  helperContent?: ReactNode;
  instructions?: TenonFormItemPresentationProps["description"];
  hidden?: boolean;
  fieldReadOnly?: boolean;
  profile?: TenonFormConfig;
}) {
  const form = useForm({
    defaultValues: DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: {
      onSubmitAsync: async (): Promise<TenonRemoteException | undefined> => undefined,
      onDynamic: ({ value }) => {
        const fields: { hiddenValue?: string; unrendered?: string } = {};
        if (!value.hiddenValue) {
          fields.hiddenValue = "Hidden value required";
        }
        if (!value.unrendered) {
          fields.unrendered = "Unrendered value required";
        }
        return Object.keys(fields).length > 0
          ? { form: "Review missing values", fields }
          : undefined;
      },
    },
    onSubmit: ({ value }) => {
      calls.push(value);
    },
  });
  useEffect(() => {
    submit = () => form.handleSubmit();
    setEmail = (value) => form.setFieldValue("email", value);
    setHidden = (value) => form.setFieldValue("hiddenValue", value);
    setUnrendered = (value) => form.setFieldValue("unrendered", value);
    setServer = () =>
      form.setFieldMeta("email", (before) => ({
        ...before,
        isTouched: true,
        errorMap: { ...before.errorMap, onServer: { message: "secret remote diagnostic" } },
      }));
    setFormServer = () =>
      form.setErrorMap({
        onSubmit: new TenonRemoteException({
          ...TENON_ERRORS.BAD_REQUEST,
          requestId: "form-reference",
          data: {
            issues: [{ path: ["removed", "contact"], code: VALIDATION_RULES.INVALID_VALUE.code }],
          },
        }),
      });
    registrationCount = () =>
      Object.values(form.fieldInfo).filter((field) => field?.instance).length;
  }, [form]);
  const { TenonFormItem } = useTenonFormFields(form);
  return (
    <TenonForm<Model> form={form} {...profile} readOnly={readOnly}>
      <TenonFormItem
        name="email"
        label="Email"
        required
        hidden={hidden}
        readOnly={fieldReadOnly}
        helperText={{ content: helperContent, type: helperType }}
        description={instructions}
        validators={{
          onChange: ({ value }) => (value ? undefined : "Required email"),
          onBlur: ({ value }) => (value ? undefined : "Required email"),
          onChangeAsync: z.string().refine(async (value) => value !== "taken@example.test"),
        }}
        listeners={{
          onMount: ({ fieldApi }) => {
            const previous = fieldMounts.get("email") ?? [];
            previous.push(fieldApi);
            fieldMounts.set("email", previous);
          },
        }}
      >
        {({ field, controlProps }) => (
          <Input
            {...controlProps}
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
          />
        )}
      </TenonFormItem>
      <TenonFormItem
        name="record"
        label="Record"
        readOnly
        renderReadOnly={({ value, name }) => (
          <strong>
            {name}: {value}
          </strong>
        )}
      >
        {({ field, controlProps }) => (
          <Input
            {...controlProps}
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
          />
        )}
      </TenonFormItem>
      <TenonFormItem name="hiddenValue" label="Hidden source" hidden>
        {() => null}
      </TenonFormItem>
      <button type="submit">Submit</button>
      <button type="reset">Reset</button>
    </TenonForm>
  );
}

// Mount with the real translation owner instead of mocking feedback strings.
async function mount(element: ReactNode = <Harness />) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render(element);
  return container;
}
// Reuse the mounted native instance for parent/configuration transitions.
async function render(element: ReactNode) {
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <PreferenceConfigProvider>{element}</PreferenceConfigProvider>
      </I18nextProvider>,
    ),
  );
}
// Await native validation timers and metadata publication after actual actions.
async function settle(action: () => void | Promise<void>) {
  await act(async () => {
    await action();
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}
// Fail clearly if the editable control unexpectedly disappears.
function input() {
  const element = document.querySelector<HTMLInputElement>('input[name="email"]');
  if (!element) {
    throw new Error("Email input missing");
  }
  return element;
}
// Use the browser setter so React receives a real controlled input event.
async function edit(value: string) {
  const element = input();
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Native value setter missing");
  }
  await settle(() => {
    descriptor.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.focus();
    element.blur();
  });
}
// Observe the visible summary independently of internal metadata.
function summary() {
  return document.querySelector('[data-slot="form-summary"]')?.textContent;
}

const SUMMARY_SCHEMA = z
  .object({
    name: z.string().min(1),
    requestSource: z.string().min(1),
    contact: z.object({ email: z.string().min(1) }),
  })
  .superRefine((value, context) => {
    if (value.name === "root-error") {
      context.addIssue({ code: "custom", message: "Root schema diagnostic", path: [] });
    }
  });

// Match the Demo's native form-level Standard Schema flow, including its duplicated form/field maps.
function SummarySchemaHarness({ isNameRendered = true }: { isNameRendered?: boolean }) {
  const form = useForm({
    defaultValues: { name: "Sam", requestSource: "demo", contact: { email: "valid" } },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: SUMMARY_SCHEMA },
  });
  const { TenonFormItem } = useTenonFormFields(form);
  useEffect(() => {
    submit = () => form.handleSubmit();
    setSummaryName = (value) => form.setFieldValue("name", value);
    setSummarySource = (value) => form.setFieldValue("requestSource", value);
    setSummaryContact = (value) => form.setFieldValue("contact.email", value);
    readSummaryErrorMap = () => form.state.errorMap;
  }, [form]);
  return (
    <TenonForm form={form}>
      {isNameRendered && (
        <TenonFormItem name="name" label="Display name" required>
          {({ field, controlProps }) => (
            <Input
              {...controlProps}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
            />
          )}
        </TenonFormItem>
      )}
      <TenonFormItem name="requestSource" label="Request source" hidden required>
        {() => null}
      </TenonFormItem>
      <button type="submit">Submit</button>
    </TenonForm>
  );
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  calls.length = 0;
  focusSubmissions.length = 0;
  fieldMounts.clear();
  document.body.replaceChildren();
  applyAccountAppearance(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("observes the current row after initially hidden and hide-show transitions", async () => {
  let width = 480;
  const observations = new Map<Element, () => void>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private callback: () => void;
      private targets = new Set<Element>();
      constructor(callback: () => void) {
        this.callback = callback;
      }
      observe(target: Element) {
        this.targets.add(target);
        observations.set(target, this.callback);
      }
      unobserve(target: Element) {
        this.targets.delete(target);
        observations.delete(target);
      }
      disconnect() {
        for (const target of this.targets) {
          observations.delete(target);
        }
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, width, 40),
  );
  await mount(<Harness hidden />);
  await render(<Harness />);
  const firstRow = input().closest("[data-form-field]");
  if (!firstRow) {
    throw new Error("Email row missing");
  }
  expect(observations.has(firstRow)).toBe(true);
  await settle(() => {
    width = 200;
    observations.get(firstRow)?.();
  });
  expect(firstRow.getAttribute("data-form-effective-layout")).toBe("stacked");
  await render(<Harness hidden />);
  expect(observations.has(firstRow)).toBe(false);
  await render(<Harness />);
  const nextRow = input().closest("[data-form-field]");
  if (!nextRow) {
    throw new Error("Reopened email row missing");
  }
  expect(nextRow).not.toBe(firstRow);
  expect(observations.has(nextRow)).toBe(true);
  await settle(() => {
    width = 480;
    observations.get(nextRow)?.();
  });
  expect(nextRow.getAttribute("data-form-effective-layout")).toBe("horizontal");
  expect(fieldMounts.get("email")).toHaveLength(1);
  expect(input().value).toBe(DEFAULTS.email);
});

it("sizes horizontal labels to the widest natural label, capped, with ellipsis beyond the cap", async () => {
  // Label text is 10px or 50px per character and the mark/trigger/colon tail is 20px.
  let characterWidth = 10;
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
    return this.closest(".tenon-form-label-text")
      ? (this.textContent?.length ?? 0) * characterWidth
      : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, 0, this.matches(".tenon-form-label-tail") ? 20 : 900, 40);
  });
  const labelWidths = () =>
    [...document.querySelectorAll<HTMLElement>("[data-form-field]")].map((row) =>
      row.style.getPropertyValue("--form-label-width"),
    );
  await mount(<Harness profile={{ layout: "horizontal" }} />);
  // Email 50 + 20 and Record 60 + 20: every visible row uses the widest label.
  expect(labelWidths()).toStrictEqual(["80px", "80px"]);
  characterWidth = 50;
  await render(<Harness profile={{ layout: "horizontal", hasColon: false }} />);
  expect(labelWidths()).toStrictEqual(["240px", "240px"]);
  expect(input().closest("[data-form-field]")?.getAttribute("data-form-effective-wrap")).toBe(
    "ellipsis",
  );
  await settle(() =>
    applyAccountAppearance({
      id: "form-test",
      isPasswordSetupRequired: false,
      preferences: { ...DEFAULT_APPEARANCE, form: { labelWidth: 160 } },
    }),
  );
  expect(labelWidths()).toStrictEqual(["160px", "160px"]);
  await render(<Harness profile={{ layout: "horizontal", hasColon: false, labelWidth: 144 }} />);
  expect(labelWidths()).toStrictEqual(["144px", "144px"]);
});

// One native form can regroup its existing fields without changing their value or DOM identity.
function LabelGroupsHarness({ regroup = false, hidden = false, cap = 80 } = {}) {
  const form = useForm({ defaultValues: { first: "one", second: "two", third: "three" } });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} labelWidth="auto" labelWidthMax={cap} hasColon={false}>
      <TenonFormInput name="first" label="One" labelGroup="left" />
      <TenonFormInput
        name="second"
        label="Longest label"
        labelGroup={regroup ? "left" : "right"}
        hidden={hidden}
      />
      <TenonFormInput name="third" label="Three" labelGroup={regroup ? "right" : "left"} />
    </TenonForm>
  );
}

it("isolates automatic label groups and cap while regrouping existing native fields", async () => {
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
    return this.closest(".tenon-form-label-text") ? (this.textContent?.length ?? 0) * 10 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, 0, this.matches(".tenon-form-label-tail") ? 0 : 900, 40);
  });
  const widths = () =>
    [...document.querySelectorAll<HTMLElement>("[data-form-field]")].map((row) =>
      row.style.getPropertyValue("--form-label-width"),
    );
  await mount(<LabelGroupsHarness />);
  expect(widths()).toStrictEqual(["50px", "80px", "50px"]);
  const original = document.querySelector('input[name="first"]');
  if (!(original instanceof HTMLInputElement)) {
    throw new Error("Missing first input");
  }
  original.focus();
  await render(<LabelGroupsHarness regroup cap={160} />);
  expect(widths()).toStrictEqual(["130px", "130px", "50px"]);
  expect(document.querySelector('input[name="first"]')).toBe(original);
  expect(document.activeElement).toBe(original);
  expect(original.value).toBe("one");
  await render(<LabelGroupsHarness regroup hidden cap={160} />);
  expect(widths()).toStrictEqual(["30px", "50px"]);
  await render(<LabelGroupsHarness cap={160} />);
  expect(widths()).toStrictEqual(["50px", "130px", "50px"]);
});

it("counts a label-inline-end description trigger when deciding whether an inline row stacks", async () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    // The tail holds the mark, the 28px description trigger and the colon after the label text.
    if (this.matches(".tenon-form-label-tail")) {
      return new DOMRect(0, 0, 28, 28);
    }
    if (this.matches("[data-form-mark], [data-form-colon-mark]")) {
      return new DOMRect(0, 0, 0, 0);
    }
    // jsdom's 16px font gives a 208px control minimum: 220 fits without the trigger, not with it.
    return new DOMRect(0, 0, 220, 40);
  });
  await mount(
    <Harness
      profile={{ layout: "inline" }}
      instructions={{ content: "Inline explanation", type: "tooltip" }}
    />,
  );
  expect(input().closest("[data-form-field]")?.getAttribute("data-form-effective-layout")).toBe(
    "stacked",
  );
});

it("names the actual description dialog and retains its persistent explanation", async () => {
  await mount(<Harness instructions={{ content: "Persistent explanation", type: "tooltip" }} />);
  const trigger = document.querySelector<HTMLButtonElement>('button[data-slot="popover-trigger"]');
  if (!trigger) {
    throw new Error("Description trigger missing");
  }
  await settle(() => trigger.click());
  const popupId = trigger.getAttribute("aria-controls");
  const popup = popupId ? document.getElementById(popupId) : null;
  expect(popup?.getAttribute("role")).toBe("dialog");
  expect(popup?.getAttribute("aria-label")).toBe(trigger.getAttribute("aria-label"));
  expect(popup?.textContent).toBe("Persistent explanation");
});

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
  await mount(<RootArrayHarness />);
  const button = document.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!button) {
    throw new Error("Submit missing");
  }
  await settle(() => button.click());
  expect(summary()).toContain("Review title");
  expect(summary()).toContain("Review date");
});

it("keeps native form schema field errors in their own visible helper or single hidden summary", async () => {
  await mount(<SummarySchemaHarness />);
  await settle(() => setSummaryName(""));
  await settle(submit);
  expect(readSummaryErrorMap()).toMatchObject({ onDynamic: { name: [{ path: ["name"] }] } });
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe(
    i18n.t("validation.required"),
  );
  expect(summary()).toBe("");

  await settle(() => {
    setSummaryName("Sam");
    setSummarySource("");
  });
  await settle(submit);
  expect(document.querySelector('[data-slot="field-error"]')).toBeNull();
  expect(document.querySelectorAll('[data-slot="form-summary"] li')).toHaveLength(1);
  expect(summary()).toContain(`Request source: ${i18n.t("validation.required")}`);
});

it("summarizes a nested unrendered schema field once using its native path key", async () => {
  await mount(<SummarySchemaHarness />);
  await settle(() => setSummaryContact(""));
  await settle(submit);
  expect(readSummaryErrorMap()).toMatchObject({
    onDynamic: { "contact.email": [{ path: ["contact", "email"] }] },
  });
  expect(document.querySelectorAll('[data-slot="form-summary"] li')).toHaveLength(1);
  expect(summary()).toContain(`contact.email: ${i18n.t("validation.required")}`);
});

it("keeps a previously rendered field's label for its summary row after it unmounts", async () => {
  await mount(<SummarySchemaHarness />);
  await render(<SummarySchemaHarness isNameRendered={false} />);
  await settle(() => setSummaryName(""));
  await settle(submit);
  expect(document.querySelectorAll('[data-slot="form-summary"] li')).toHaveLength(1);
  expect(summary()).toContain(`Display name: ${i18n.t("validation.required")}`);
});

it("preserves true pathless schema errors as one root message without an empty-name field row", async () => {
  await mount(<SummarySchemaHarness />);
  await settle(() => setSummaryName("root-error"));
  await settle(submit);
  expect(readSummaryErrorMap()).toMatchObject({ onDynamic: { "": [{ path: [] }] } });
  const rows = document.querySelectorAll('[data-slot="form-summary"] li');
  expect(rows).toHaveLength(1);
  expect(rows[0]?.textContent).toBe(i18n.t("validation.invalid"));
  expect(summary()).not.toContain("Root schema diagnostic");
});

it("preserves one registration, model, input and focus across config and ambient appearance changes", async () => {
  await mount();
  const original = input();
  await edit("invalid-but-owned");
  original.focus();
  await render(<Harness profile={{ layout: "inline", size: "large", hasColon: false }} />);
  await settle(() =>
    applyAccountAppearance({
      id: "form-test",
      isPasswordSetupRequired: false,
      preferences: { ...DEFAULT_APPEARANCE, form: { layout: "vertical", labelWidth: 144 } },
    }),
  );
  expect(input()).toBe(original);
  expect(original.value).toBe("invalid-but-owned");
  expect(document.activeElement).toBe(original);
  expect(fieldMounts.get("email")).toHaveLength(1);
  expect(registrationCount()).toBe(3);
});

it("uses native local/schema validation, one helper channel and persistent description", async () => {
  await mount();
  await edit("");
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe("Required email");
  expect(document.querySelector('[data-slot="field-description"]')?.textContent).toBe(
    "Persistent instructions",
  );
  expect(input().getAttribute("aria-invalid")).toBe("true");
  expect(document.querySelector('[data-slot="field-helper"]')).toBeNull();
  await edit("taken@example.test");
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe(
    i18n.t("validation.invalid"),
  );
  await edit("valid@example.test");
  expect(document.querySelector('[data-slot="field-error"]')).toBeNull();
  expect(document.querySelector('[data-slot="field-helper"]')?.textContent).toBe(
    "Check your inbox",
  );
  expect(input().getAttribute("aria-invalid")).toBe("false");
  // Description and helper only: aria-required carries requiredness without a repeated phrase.
  const describedIds = input().getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(describedIds).toHaveLength(2);
  for (const id of describedIds) {
    expect(document.getElementById(id)).not.toBeNull();
  }
  expect(input().getAttribute("aria-required")).toBe("true");
  expect(
    [...document.querySelectorAll(".sr-only")].map((element) => element.textContent),
  ).not.toContain(i18n.t("form.required"));
  expect(document.querySelector('label[for="' + input().id + '"]')).not.toBeNull();
});

it("clears a stale server field error on a relevant change while retaining failing local validation", async () => {
  await mount();
  await settle(() => setServer());
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe(
    i18n.t("validation.invalid"),
  );
  expect(document.body.textContent).not.toContain("secret remote diagnostic");
  await edit("");
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe("Required email");
  await edit("sam@example.test");
  expect(document.querySelector('[data-slot="field-error"]')).toBeNull();
});

it("keeps hidden and unrendered errors at form level without duplicating a visible helper", async () => {
  await mount();
  await settle(() => {
    setHidden("");
    setUnrendered("");
  });
  await settle(submit);
  await edit("");
  expect(summary()).toContain("Hidden source: Hidden value required");
  expect(summary()).toContain("unrendered: Unrendered value required");
  expect(summary()).toContain("Review missing values");
  expect(summary()).not.toContain("Required email");
  expect(document.querySelector('input[name="hiddenValue"]')).toBeNull();
  expect(registrationCount()).toBe(3);
  expect(calls).toHaveLength(0);
  await settle(() => {
    setHidden("source");
    setUnrendered("valid");
  });
  await edit("sam@example.test");
  await settle(submit);
  expect(summary()).toBe("");
  expect(calls).toHaveLength(1);
});

it("switches readonly/hidden presentation without resetting native values, validation or registration", async () => {
  await mount();
  const originalField = fieldMounts.get("email")?.[0];
  expect(document.querySelector("[data-form-mark]")?.textContent).toBe("*");
  await render(<Harness readOnly />);
  expect(document.querySelector('input[name="email"]')).toBeNull();
  expect(document.body.textContent).toContain("sam@example.test");
  // Required and optional marks guide entry, so read-only display drops them.
  expect(document.querySelector("[data-form-mark]")).toBeNull();
  const valueRegion = document.querySelector(".tenon-form-read-only");
  expect(valueRegion?.getAttribute("role")).toBe("group");
  expect(
    document.getElementById(valueRegion?.getAttribute("aria-labelledby") ?? "")?.textContent,
  ).toContain("Email");
  expect(document.body.textContent).toContain("record: DEMO");
  await settle(() => setEmail("new@example.test"));
  expect(document.body.textContent).toContain("new@example.test");
  // The fallback display shows an empty value as the muted dash and announces Empty instead.
  await settle(() => setEmail(""));
  const emptyRegion = document.querySelector(".tenon-form-read-only");
  expect(emptyRegion?.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
  expect(emptyRegion?.querySelector(".sr-only")?.textContent).toBe(i18n.t("form.emptyValue"));
  await settle(() => setEmail("new@example.test"));
  await render(<Harness readOnly hidden />);
  expect(document.body.textContent).not.toContain("Persistent instructions");
  expect(registrationCount()).toBe(3);
  await render(<Harness readOnly fieldReadOnly={false} />);
  expect(input().value).toBe("new@example.test");
  expect(document.querySelector("[data-form-mark]")?.textContent).toBe("*");
  expect(fieldMounts.get("email")).toHaveLength(1);
  expect(fieldMounts.get("email")?.[0]).toBe(originalField);
  await settle(submit);
  expect(calls[0]).toStrictEqual({ ...DEFAULTS, email: "new@example.test" });
  expect(calls[0]?.joinedAt).toBeInstanceOf(Date);
});

it("submits and resets the raw complete model through the native form owner", async () => {
  await mount();
  await edit("updated@example.test");
  const button = document.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!button) {
    throw new Error("Submit missing");
  }
  await settle(() => button.click());
  expect(calls[0]?.uiNote).toBe("local");
  expect(calls[0]?.hiddenValue).toBe("source");
  expect(calls[0]?.record).toBe("DEMO");
  const reset = document.querySelector<HTMLButtonElement>('button[type="reset"]');
  if (!reset) {
    throw new Error("Reset missing");
  }
  await settle(() => reset.click());
  expect(input().value).toBe(DEFAULTS.email);
});

// Read ambient configuration through its production consumer hook.
function ConfigConsumer() {
  const config = useTenonFormConfig();
  return <output>{JSON.stringify(config)}</output>;
}
// Read the legacy profile through its own production hook.
function LegacyConfigConsumer() {
  return <output>{JSON.stringify(useFormPresentation())}</output>;
}
it("uses the shadcn control scale for Tenon while legacy presentation keeps its own", async () => {
  // Read the custom property each scope writes; jsdom does not compute layout heights.
  const height = (element: Element | null | undefined) =>
    element instanceof HTMLElement ? element.style.getPropertyValue("--form-control-height") : null;
  await mount(
    <>
      <Harness />
      <FormPresentation data-legacy="" />
    </>,
  );
  expect(height(document.querySelector("form"))).toBe("2rem");
  expect(height(input().closest("[data-form-field]"))).toBe("2rem");
  expect(height(document.querySelector("[data-legacy]"))).toBe("2.5rem");
  await render(<Harness profile={{ size: "small" }} />);
  expect(height(document.querySelector("form"))).toBe("1.75rem");
  await render(<Harness profile={{ size: "large" }} />);
  expect(height(document.querySelector("form"))).toBe("2.25rem");
});

it("keeps Tenon and legacy FormPresentation scopes independent in both directions", async () => {
  const container = await mount(
    <FormPresentation profile={{ layout: "inline" }}>
      <TenonFormConfigProvider hasColon={false}>
        <ConfigConsumer />
        <LegacyConfigConsumer />
      </TenonFormConfigProvider>
    </FormPresentation>,
  );
  const [tenon, legacy] = [...container.querySelectorAll("output")].map((output): unknown =>
    JSON.parse(output.textContent ?? "null"),
  );
  expect(tenon).toMatchObject({ layout: DEFAULT_FORM_PRESENTATION.layout, hasColon: false });
  expect(legacy).toMatchObject({ layout: "inline", hasColon: DEFAULT_FORM_PRESENTATION.hasColon });
});
it("has no provider DOM and preserves sparse, default-equal, false, zero and undefined intent", async () => {
  applyAccountAppearance({
    id: "form-config-test",
    isPasswordSetupRequired: false,
    preferences: {
      ...DEFAULT_APPEARANCE,
      form: { layout: "inline", hasColon: false, labelWidth: 144 },
    },
  });
  const container = await mount(
    <TenonFormConfigProvider layout="vertical" labelWidth={0} readOnly select={{ virtual: true }}>
      <TenonFormConfigProvider
        layout={undefined}
        hasColon
        readOnly={false}
        select={{ virtual: false }}
      >
        <ConfigConsumer />
      </TenonFormConfigProvider>
    </TenonFormConfigProvider>,
  );
  expect(container.children).toHaveLength(1);
  const config: unknown = JSON.parse(container.textContent ?? "null");
  expect(config).toMatchObject({
    layout: "vertical",
    labelWidth: 0,
    hasColon: true,
    readOnly: false,
    select: { virtual: false },
  });
});

it.each([
  { type: "text", position: "label-block-end" },
  { type: "text", position: "control-block-end" },
  { type: "tooltip", position: "label-inline-end" },
  { type: "tooltip", position: "control-inline-end" },
] satisfies TenonDescriptionConfig[])("keeps the $type position $position", (description) => {
  expect(resolveDescriptionConfig(undefined, description)).toStrictEqual(description);
});

it("resolves description kinds independently and rejects incompatible explicit configuration", () => {
  expect(
    resolveDescriptionConfig({ type: "text", position: "label-block-end" }, { type: "tooltip" }),
  ).toStrictEqual({ type: "tooltip", position: "label-inline-end" });
  expect(
    resolveDescriptionConfig({ type: "tooltip", position: "control-inline-end" }, { type: "text" }),
  ).toStrictEqual({ type: "text", position: "control-block-end" });
  expect(
    resolveDescriptionConfig({ type: "tooltip", position: "control-inline-end" }, undefined),
  ).toStrictEqual({ type: "tooltip", position: "control-inline-end" });
});

it("lets a declared description position select its kind beneath an inherited tooltip", async () => {
  await mount(
    <Harness
      profile={{ description: { type: "tooltip" } }}
      instructions={{ content: "Below label", position: "label-block-end" }}
    />,
  );
  expect(
    document.querySelector('.tenon-form-label-region [data-slot="field-description"]')?.textContent,
  ).toBe("Below label");
  expect(
    resolveDescriptionConfig(
      { type: "tooltip", position: "control-inline-end" },
      { position: "control-block-end" },
    ),
  ).toStrictEqual({ type: "text", position: "control-block-end" });
});

it("renders authored local strings and translates remote diagnostics independently", () => {
  const remote = new TenonRemoteException({ ...TENON_ERRORS.PASSWORD_REUSED });
  expect(
    getTenonFieldFeedback({ onBlur: "Authored rule", onServer: [remote] }, i18n.t),
  ).toStrictEqual(["Authored rule", i18n.t("errors.passwordReused")]);
  expect(
    getTenonFieldFeedback(
      { onServer: new TenonRemoteException({ ...TENON_ERRORS.EMAIL_TAKEN }) },
      i18n.t,
    ),
  ).toStrictEqual([i18n.t("errors.emailTaken")]);
  expect(getTenonFieldFeedback({ onServer: "secret" }, i18n.t)).toStrictEqual([
    i18n.t("validation.invalid"),
  ]);
});

it("keeps manually configured error severity separate from native validity", async () => {
  await mount(<Harness helperType="error" />);
  const helper = document.querySelector('[data-slot="field-helper"]');
  expect(helper?.textContent).toBe("Check your inbox");
  expect(helper?.className).toContain("text-destructive");
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(input().getAttribute("aria-invalid")).toBe("false");
  await settle(submit);
  expect(calls).toHaveLength(1);
});

it("keeps plain and info helper text in the description colour and colours only warnings and errors", async () => {
  function HelperPage() {
    const form = useForm({ defaultValues: { plain: "", info: "", warning: "", error: "" } });
    const { TenonFormItem } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormItem name="plain" label="Plain" helperText="Plain guidance">
          {() => null}
        </TenonFormItem>
        <TenonFormItem name="info" label="Info" helperText={{ content: "Info", type: "info" }}>
          {() => null}
        </TenonFormItem>
        <TenonFormItem
          name="warning"
          label="Warning"
          helperText={{ content: "Warning", type: "warning" }}
        >
          {() => null}
        </TenonFormItem>
        <TenonFormItem name="error" label="Error" helperText={{ content: "Error", type: "error" }}>
          {() => null}
        </TenonFormItem>
      </TenonForm>
    );
  }
  await mount(<HelperPage />);
  const tones = ["text-muted-foreground", "text-info", "text-warning", "text-destructive"];
  const helpers = [...document.querySelectorAll('[data-slot="field-helper"]')];
  expect(
    helpers.map((helper) => tones.filter((tone) => helper.classList.contains(tone))),
  ).toStrictEqual([
    ["text-muted-foreground"],
    ["text-muted-foreground"],
    ["text-warning"],
    ["text-destructive"],
  ]);
});

it("rejects dynamically incompatible description pairs without silently changing them", () => {
  const configuration = { type: "text", position: "label-block-end" } satisfies Parameters<
    typeof resolveDescriptionConfig
  >[1];
  Reflect.set(configuration, "position", "control-inline-end");
  expect(() => resolveDescriptionConfig(undefined, configuration)).toThrow(TypeError);
});

it("keeps unknown server paths and references at form level without exposing diagnostics", async () => {
  await mount();
  await settle(submit);
  await settle(() => setFormServer());
  expect(summary()).toContain(i18n.t("errors.validation"));
  expect(document.querySelector('[data-slot="field-error"]')).toBeNull();
  expect(summary()).toContain("form-reference");
  expect(summary()).not.toContain("untrusted diagnostic");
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
  await mount(<SchemaHarness />);
  const button = document.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!button) {
    throw new Error("Submit missing");
  }
  await settle(() => button.click());
  expect(submitted).toStrictEqual([defaultValues]);
  expect(submitted[0]?.displayName).toBe(" Sam ");
  expect(submitted[0]?.uiNote).toBe("keep in draft");
});

it("preserves zero-valued React feedback and custom React instructions", async () => {
  await mount(
    <Harness helperType="error" helperContent={0} instructions={<div>Custom instructions</div>} />,
  );
  expect(document.querySelector('[data-slot="field-helper"]')?.textContent).toBe("0");
  expect(document.querySelector('[data-slot="field-description"] div')?.textContent).toBe(
    "Custom instructions",
  );
  expect(input().getAttribute("aria-invalid")).toBe("false");
});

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
let replaceFocusValues: (values: FocusModel) => void;
let submitFocusForm: () => Promise<void>;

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
    replaceFocusValues = (values) => form.reset(values);
    submitFocusForm = () => form.handleSubmit();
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
const focusSubmissions: FocusModel[] = [];
// Find a control through the field label that names it.
function controlNamed(label: string) {
  for (const element of document.querySelectorAll("[aria-labelledby]")) {
    const labelId = element.getAttribute("aria-labelledby")?.split(" ")[0] ?? "";
    if (
      element.getAttribute("aria-hidden") !== "true" &&
      element.tagName !== "DIV" &&
      document.getElementById(labelId)?.textContent === label
    ) {
      return element;
    }
  }
  throw new Error(`Control ${label} missing`);
}
// Press the submit button with focus on it, as a pointer or keyboard user does.
async function pressSave() {
  const button = document.querySelector('button[type="submit"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("Save missing");
  }
  await settle(() => {
    button.focus();
    button.click();
  });
  return button;
}
function focusSummary() {
  return document.querySelector('[data-slot="form-summary"]');
}

it("focuses the first invalid control of every member after a failed submit through the form", async () => {
  await mount(
    <QueryClientProvider client={new QueryClient()}>
      <FocusHarness />
    </QueryClientProvider>,
  );
  const steps: [Partial<FocusModel>, string, string][] = [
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
    await act(async () => replaceFocusValues(values));
    await pressSave();
    const control = controlNamed(label);
    expect(document.activeElement).toBe(control);
    expect(control.getAttribute("role") ?? control.tagName).toBe(kind);
    expect(control.getAttribute("aria-invalid")).toBe("true");
    // The hidden code's summary row could take focus too; a visible control comes first.
    expect(focusSummary()?.getAttribute("tabindex")).toBe("-1");
  }
  expect(focusSubmissions).toHaveLength(0);
  // A successful submit leaves focus where it was.
  await act(async () => replaceFocusValues(FOCUS_VALID));
  const button = await pressSave();
  expect(focusSubmissions).toHaveLength(1);
  expect(document.activeElement).toBe(button);
});

it("focuses the summary when only hidden or root issues remain, and never for page-code submits", async () => {
  await mount(
    <QueryClientProvider client={new QueryClient()}>
      <FocusHarness />
    </QueryClientProvider>,
  );
  const summary = focusSummary();
  expect(summary?.hasAttribute("tabindex")).toBe(false);
  // A hidden field's issue stays in the summary; the field is never revealed.
  await act(async () => replaceFocusValues({ ...FOCUS_VALID, code: "" }));
  await pressSave();
  expect(summary?.textContent).toContain("Code: Code required");
  expect(summary?.getAttribute("tabindex")).toBe("-1");
  expect(document.activeElement).toBe(summary);
  expect(document.querySelector('[name="code"]')).toBeNull();
  // A root issue alone also leads to the summary.
  await act(async () => replaceFocusValues({ ...FOCUS_VALID, title: "root" }));
  await pressSave();
  expect(summary?.textContent).toContain("Root failure");
  expect(document.activeElement).toBe(summary);
  // Page code that submits by itself owns focus.
  await act(async () => replaceFocusValues(FOCUS_INVALID));
  const button = document.querySelector('button[type="submit"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("Save missing");
  }
  await settle(async () => {
    button.focus();
    await submitFocusForm();
  });
  expect(controlNamed("Title").getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(button);
});

it("focuses the field whose unfinished number blocked the submit", async () => {
  await mount(
    <QueryClientProvider client={new QueryClient()}>
      <FocusHarness />
    </QueryClientProvider>,
  );
  await act(async () => replaceFocusValues(FOCUS_VALID));
  const amount = controlNamed("Amount");
  if (!(amount instanceof HTMLInputElement)) {
    throw new Error("Amount input missing");
  }
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    amount.focus();
    descriptor?.set?.call(amount, "-");
    amount.setSelectionRange(1, 1);
    amount.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle(() => amount.form?.requestSubmit());
  expect(focusSubmissions).toHaveLength(0);
  expect(amount.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(amount);
  expect(amount.value).toBe("-");
});

it("asks for a visible focus and scrolls the target's whole field row, or the summary, into view", async () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  const scrollIntoView = vi.fn<HTMLElement["scrollIntoView"]>();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
  const focus = vi.spyOn(HTMLElement.prototype, "focus");
  try {
    await mount(
      <QueryClientProvider client={new QueryClient()}>
        <FocusHarness />
      </QueryClientProvider>,
    );
    // After a pointer submit a checkbox shows no focus indicator unless the move asks for one.
    await act(async () => replaceFocusValues({ ...FOCUS_VALID, isAccepted: false }));
    await pressSave();
    const terms = controlNamed("Terms");
    expect(document.activeElement).toBe(terms);
    expect(focus.mock.contexts.at(-1)).toBe(terms);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true, focusVisible: true });
    // The row scrolls, label and error included, not just the control.
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(terms.closest("[data-form-field]"));
    // The summary takes the same focus and scroll.
    await act(async () => replaceFocusValues({ ...FOCUS_VALID, code: "" }));
    await pressSave();
    const summary = focusSummary();
    expect(document.activeElement).toBe(summary);
    expect(focus.mock.contexts.at(-1)).toBe(summary);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true, focusVisible: true });
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(summary);
  } finally {
    if (original) {
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", original);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  }
});

it("leaf-merges Cascader search without losing explicit false or sibling configuration", async () => {
  const container = await mount(
    <TenonFormConfigProvider cascader={{ showSearch: false }} select={{ virtual: true }}>
      <TenonFormConfigProvider cascader={{ showSearch: undefined }}>
        <ConfigConsumer />
      </TenonFormConfigProvider>
    </TenonFormConfigProvider>,
  );
  expect(JSON.parse(container.textContent ?? "null")).toMatchObject({
    cascader: { showSearch: false },
    select: { virtual: true },
  });
});

// A caller's function ref on the semantic form, across a parent render with a new label.
function RefHarness({
  formRef,
  label,
}: {
  formRef: (element: HTMLFormElement | null) => void;
  label: string;
}) {
  const form = useForm({ defaultValues: { email: "" } });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} ref={formRef}>
      <TenonFormInput name="email" label={label} />
    </TenonForm>
  );
}

it("attaches a caller's function ref once across renders", async () => {
  const formRef = vi.fn<(element: HTMLFormElement | null) => void>();
  await mount(<RefHarness formRef={formRef} label="Email" />);
  await render(<RefHarness formRef={formRef} label="Work email" />);
  expect(formRef).toHaveBeenCalledOnce();
  expect(formRef.mock.calls[0]?.[0]).toBeInstanceOf(HTMLFormElement);
});
