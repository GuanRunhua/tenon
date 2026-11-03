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
import type { TenonFormInputProps } from "../../types/tenon-form-fields.types.ts";

type Profile = {
  name: string;
  nickname: string | null;
  bio?: string;
  password: string;
  role: "admin" | "member";
  code?: string & { readonly brand: "code" };
  isEnabled: boolean;
  address: { city: string };
};
const DEFAULTS: Profile = {
  name: "Sam",
  nickname: null,
  password: "",
  role: "admin",
  isEnabled: true,
  address: { city: "Sydney" },
};
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
let readValues: () => Profile;
let resetForm: () => void;
let setNickname: (value: string | null) => void;
let countRegistrations: () => number;

// The page form hook whose return type types a form section in another file.
function useProfileForm() {
  return useForm({ defaultValues: DEFAULTS });
}
type ProfileForm = ReturnType<typeof useProfileForm>;
// A form section in another file receives the typed form and binds its own members.
function AddressSection({ form }: { form: ProfileForm }) {
  const { TenonFormInput } = useTenonFormFields(form);
  return <TenonFormInput name="address.city" label="City" />;
}

// Drive the public members on a real native form, capturing only its own public API.
function Harness({
  readOnly,
  control,
}: {
  readOnly?: boolean;
  control?: NonNullable<TenonFormInputProps["slotProps"]>["control"];
}) {
  const form = useProfileForm();
  useEffect(() => {
    readValues = () => form.state.values;
    resetForm = () => form.reset();
    setNickname = (value) => form.setFieldValue("nickname", value);
    countRegistrations = () =>
      Object.values(form.fieldInfo).filter((field) => field?.instance).length;
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormInput
        name="name"
        label="Name"
        required
        type="email"
        placeholder="name@example.test"
        autoComplete="email"
        maxLength={40}
        autoFocus
        slotProps={{ control }}
      />
      <TenonFormInput name="nickname" label="Nickname" />
      <TenonFormInput name="bio" label="Bio" />
      <TenonFormInput name="password" label="Password" type="password" />
      <AddressSection form={form} />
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
function input(name: string) {
  const element = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
// Use the browser setter so React receives a real controlled input event.
async function typeText(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Native value setter missing");
  }
  await act(async () => {
    descriptor.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
// Read every default or custom read-only display in field order, including screen-reader text.
function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map(
    (region) => region.textContent,
  );
}
// Read the decorative symbols that assistive technology skips.
function hiddenSymbols() {
  return [...document.querySelectorAll('.tenon-form-read-only [aria-hidden="true"]')];
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("writes typed text unchanged and keeps declared null or absent values until an edit", async () => {
  await mount(<Harness />);
  expect(countRegistrations()).toBe(5);
  expect(input("nickname").value).toBe("");
  expect(input("bio").value).toBe("");
  expect(readValues()).toStrictEqual(DEFAULTS);
  // A text input keeps spaces and numeric-looking text; email inputs sanitize natively.
  await typeText(input("nickname"), "  42 ");
  expect(readValues().nickname).toBe("  42 ");
  await typeText(input("name"), "");
  expect(readValues().name).toBe("");
  await typeText(input("bio"), "Writer");
  expect(readValues()).toMatchObject({ nickname: "  42 ", bio: "Writer" });
  await act(async () => resetForm());
  expect(readValues()).toStrictEqual(DEFAULTS);
  expect(input("nickname").value).toBe("");
  await act(async () => setNickname("Programmatic"));
  expect(input("nickname").value).toBe("Programmatic");
  await act(async () => setNickname(null));
  expect(input("nickname").value).toBe("");
  expect(readValues().nickname).toBeNull();
  expect(countRegistrations()).toBe(5);
});

it("passes top-level attributes and keeps Tenon's binding over an untyped control slot", async () => {
  const ref = createRef<HTMLInputElement>();
  const order: string[] = [];
  // A widened object is not checked for owned keys, so runtime precedence must protect them.
  const control = {
    id: "spoofed-id",
    name: "spoofed-name",
    value: "spoofed-value",
    defaultValue: "spoofed-default",
    "aria-invalid": true,
    "aria-labelledby": "spoofed-label",
    className: "caller-class",
    ref,
    onChange: () => order.push(`caller:${readValues().name}`),
    onBlur: () => order.push("caller-blur"),
  };
  await mount(<Harness control={control} />);
  const element = input("name");
  const label = document.getElementById(element.getAttribute("aria-labelledby") ?? "");
  expect(element.id).not.toBe("spoofed-id");
  expect(label?.textContent).toContain("Name");
  expect(label?.getAttribute("for")).toBe(element.id);
  expect(element.getAttribute("aria-invalid")).toBe("false");
  expect(element.value).toBe("Sam");
  expect(element.className).toContain("caller-class");
  expect(ref.current).toBe(element);
  expect(element.type).toBe("email");
  expect(element.placeholder).toBe("name@example.test");
  expect(element.autocomplete).toBe("email");
  expect(element.maxLength).toBe(40);
  expect(element.required).toBe(true);
  expect(document.activeElement).toBe(element);
  await typeText(element, "Sam B");
  expect(order).toStrictEqual(["caller:Sam"]);
  expect(readValues().name).toBe("Sam B");
  await act(async () => {
    element.focus();
    element.blur();
  });
  expect(order).toStrictEqual(["caller:Sam", "caller-blur"]);
});

it("keeps native validators and listeners top-level with the field value type", async () => {
  const heard: string[] = [];
  // Field validation and value observation go through the native options, not a member onChange.
  function ValidatedPage() {
    const form = useProfileForm();
    const { TenonFormInput } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormInput
          name="name"
          label="Name"
          validators={{
            onChange: ({ value }) => (value.trim() === "" ? "Name is blank" : undefined),
          }}
          listeners={{
            onChange: ({ value }) => {
              heard.push(value);
            },
          }}
        />
      </TenonForm>
    );
  }
  await mount(<ValidatedPage />);
  await typeText(input("name"), " ");
  expect(heard).toStrictEqual([" "]);
  expect(input("name").getAttribute("aria-invalid")).toBe("true");
  expect(document.querySelector('[data-slot="field-error"]')?.textContent).toBe("Name is blank");
  await typeText(input("name"), "Sam B");
  expect(heard).toStrictEqual([" ", "Sam B"]);
  expect(input("name").getAttribute("aria-invalid")).toBe("false");
});

it("shows entered text, a fixed password mask and a dash for empty values when read-only", async () => {
  await mount(<Harness readOnly />);
  expect(document.querySelector("input")).toBeNull();
  // The muted dash is decoration; assistive technology hears the translated Empty instead.
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual(["Sam", empty, empty, empty, "Sydney"]);
  expect(hiddenSymbols().map((symbol) => symbol.textContent)).toStrictEqual(["—", "—", "—"]);
  expect(
    hiddenSymbols().every((symbol) => symbol.classList.contains("text-muted-foreground")),
  ).toBe(true);
  await act(async () => root?.unmount());
  // A set password and a page-supplied read-only display.
  function PasswordPage({ password }: { password: string }) {
    const form = useForm({ defaultValues: { ...DEFAULTS, password } });
    const { TenonFormInput } = useTenonFormFields(form);
    return (
      <TenonForm form={form} readOnly>
        <TenonFormInput name="password" label="Password" type="password" />
        <TenonFormInput
          name="name"
          label="Name"
          renderReadOnly={({ value, name }) => `${name}=${value.toUpperCase()}`}
        />
      </TenonForm>
    );
  }
  await mount(<PasswordPage password="Demo-only" />);
  // The mask is decoration too; it announces that a password is set.
  expect(readOnlyTexts()).toStrictEqual([`••••••••${i18n.t("form.passwordSet")}`, "name=SAM"]);
  expect(hiddenSymbols().map((symbol) => symbol.textContent)).toStrictEqual(["••••••••"]);
});

// A password member with whichever visibility and control props a case passes.
function PasswordPage(
  props: Pick<TenonFormInputProps, "passwordVisible" | "onPasswordVisibleChange" | "slotProps">,
) {
  const form = useProfileForm();
  useEffect(() => {
    readValues = () => form.state.values;
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormInput
        name="password"
        label="Password"
        type="password"
        required
        autoComplete="new-password"
        {...props}
      />
    </TenonForm>
  );
}
// The visibility button beside a password input.
function eye() {
  const element = document.querySelector<HTMLButtonElement>(
    '[data-form-field] button[type="button"]',
  );
  if (!element) {
    throw new Error("Eye button missing");
  }
  return element;
}

it("reveals a password with the same binding, associations and control slot", async () => {
  const ref = createRef<HTMLInputElement>();
  const onBlur = vi.fn<() => void>();
  await mount(
    <PasswordPage
      slotProps={{ control: { ref, enterKeyHint: "go", className: "caller-class", onBlur } }}
    />,
  );
  const element = input("password");
  const label = document.getElementById(element.getAttribute("aria-labelledby") ?? "");
  expect(label?.getAttribute("for")).toBe(element.id);
  expect(element.type).toBe("password");
  expect(element.required).toBe(true);
  expect(element.autocomplete).toBe("new-password");
  expect(element.getAttribute("enterkeyhint")).toBe("go");
  expect(element.className).toContain("caller-class");
  expect(ref.current).toBe(element);
  await typeText(element, "Secret 1");
  expect(readValues().password).toBe("Secret 1");
  expect(eye().getAttribute("aria-label")).toBe("Show password");
  await act(async () => eye().click());
  // The same input stays mounted and keeps its text.
  expect(input("password")).toBe(element);
  expect(element.type).toBe("text");
  expect(element.value).toBe("Secret 1");
  expect(eye().getAttribute("aria-label")).toBe("Hide password");
  await act(async () => {
    element.focus();
    element.blur();
  });
  expect(onBlur).toHaveBeenCalledOnce();
});

it("keeps password visibility controllable by the page", async () => {
  const change = vi.fn<(isVisible: boolean) => void>();
  await mount(<PasswordPage passwordVisible onPasswordVisibleChange={change} />);
  expect(input("password").type).toBe("text");
  await act(async () => eye().click());
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  expect(input("password").type).toBe("text");
});

it("gives an ordinary text input no visibility button", async () => {
  await mount(<Harness />);
  expect(input("nickname").closest("[data-form-field]")?.querySelector("button")).toBeNull();
  expect(input("password").closest("[data-form-field]")?.querySelector("button")).not.toBeNull();
});

it("accepts only plain string paths of the model, including in a section typed by the form hook", async () => {
  let typeCases: ReactNode;
  // Each invalid element exists only for the compiler; none of them renders.
  function TypeCases() {
    const form = useProfileForm();
    const { TenonFormInput } = useTenonFormFields(form);
    const cases = (
      <>
        {/* @ts-expect-error -- A boolean leaf is not a text name. */}
        <TenonFormInput name="isEnabled" label="Enabled" />
        {/* @ts-expect-error -- A literal union cannot accept arbitrary typed text. */}
        <TenonFormInput name="role" label="Role" />
        {/* @ts-expect-error -- A branded string cannot accept arbitrary typed text. */}
        <TenonFormInput name="code" label="Code" />
        {/* @ts-expect-error -- The path is outside the model. */}
        <TenonFormInput name="address.street" label="Street" />
        {/* @ts-expect-error -- Tenon owns the control value. */}
        <TenonFormInput name="name" label="Name" slotProps={{ control: { value: "x" } }} />
        {/* @ts-expect-error -- Placeholder is a top-level prop, not a slot prop. */}
        <TenonFormInput name="name" label="Name" slotProps={{ control: { placeholder: "x" } }} />
        {/* @ts-expect-error -- Numbers belong to NumberInput. */}
        <TenonFormInput name="name" label="Name" type="number" />
        {/* @ts-expect-error -- Other input attributes go through the control slot. */}
        <TenonFormInput name="password" label="Password" type="password" enterKeyHint="go" />
      </>
    );
    useEffect(() => {
      typeCases = cases;
    });
    return (
      <TenonForm form={form}>
        <AddressSection form={form} />
      </TenonForm>
    );
  }
  await mount(<TypeCases />);
  expect(typeCases).toBeDefined();
  expect(input("address.city").value).toBe("Sydney");
});
