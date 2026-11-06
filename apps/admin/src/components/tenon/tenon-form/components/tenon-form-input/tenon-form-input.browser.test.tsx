import { useForm } from "@tanstack/react-form";
import { createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
function mount(element: ReactNode) {
  return render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}
// Text inputs by their label; a password input has no textbox role, so it is found by label.
const name = page.getByRole("textbox", { name: /^Name/ });
const nickname = page.getByRole("textbox", { name: "Nickname", exact: true });
const bio = page.getByRole("textbox", { name: "Bio", exact: true });
const city = page.getByRole("textbox", { name: "City", exact: true });
const password = page.getByLabelText(/^Password/);
// Read every default or custom read-only display in field order, including screen-reader text.
// The display has no role, so only its class reaches it.
function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map(
    (region) => region.textContent,
  );
}
// Read the decorative symbols that assistive technology skips, which no locator reaches.
function hiddenSymbols() {
  return [...document.querySelectorAll('.tenon-form-read-only [aria-hidden="true"]')];
}

it("writes typed text unchanged and keeps declared null or absent values until an edit", async () => {
  await mount(<Harness />);
  expect(countRegistrations()).toBe(5);
  await expect.element(nickname).toHaveValue("");
  await expect.element(bio).toHaveValue("");
  expect(readValues()).toStrictEqual(DEFAULTS);
  // A text input keeps spaces and numeric-looking text; email inputs sanitize natively.
  await userEvent.fill(nickname, "  42 ");
  expect(readValues().nickname).toBe("  42 ");
  await userEvent.fill(name, "");
  expect(readValues().name).toBe("");
  await userEvent.fill(bio, "Writer");
  expect(readValues()).toMatchObject({ nickname: "  42 ", bio: "Writer" });
  resetForm();
  await expect.element(nickname).toHaveValue("");
  expect(readValues()).toStrictEqual(DEFAULTS);
  setNickname("Programmatic");
  await expect.element(nickname).toHaveValue("Programmatic");
  setNickname(null);
  await expect.element(nickname).toHaveValue("");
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
  // The label still names the input, so Tenon's id and association won over the spoofed ones.
  await expect.element(name).toHaveAttribute("name", "name");
  const element = name.element();
  expect(element.id).not.toBe("spoofed-id");
  const label = page.getByText("Name", { exact: true }).element().closest("label");
  expect(label?.getAttribute("for")).toBe(element.id);
  await expect.element(name).toHaveAttribute("aria-invalid", "false");
  await expect.element(name).toHaveValue("Sam");
  await expect.element(name).toHaveClass("caller-class");
  expect(ref.current).toBe(element);
  await expect.element(name).toHaveAttribute("type", "email");
  await expect.element(name).toHaveAttribute("placeholder", "name@example.test");
  await expect.element(name).toHaveAttribute("autocomplete", "email");
  await expect.element(name).toHaveAttribute("maxlength", "40");
  await expect.element(name).toBeRequired();
  await expect.element(name).toHaveFocus();
  await userEvent.fill(name, "Sam B");
  expect(order).toStrictEqual(["caller:Sam"]);
  expect(readValues().name).toBe("Sam B");
  await userEvent.tab();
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
  await userEvent.fill(name, " ");
  expect(heard).toStrictEqual([" "]);
  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await expect.element(name).toHaveAccessibleDescription("Name is blank");
  await userEvent.fill(name, "Sam B");
  expect(heard).toStrictEqual([" ", "Sam B"]);
  await expect.element(name).toHaveAttribute("aria-invalid", "false");
});

it("shows entered text, a fixed password mask and a dash for empty values when read-only", async () => {
  const screen = await mount(<Harness readOnly />);
  await expect.element(page.getByText("Sydney", { exact: true })).toBeVisible();
  expect(screen.container.querySelector("input")).toBeNull();
  // The muted dash is decoration; assistive technology hears the translated Empty instead.
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual(["Sam", empty, empty, empty, "Sydney"]);
  expect(hiddenSymbols().map((symbol) => symbol.textContent)).toStrictEqual(["—", "—", "—"]);
  await screen.unmount();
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
  await expect.element(page.getByText("name=SAM", { exact: true })).toBeVisible();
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
const show = page.getByRole("button", { name: "Show password", exact: true });
const hide = page.getByRole("button", { name: "Hide password", exact: true });

it("reveals a password with the same binding, associations and control slot", async () => {
  const ref = createRef<HTMLInputElement>();
  const onBlur = vi.fn<() => void>();
  await mount(
    <PasswordPage
      slotProps={{ control: { ref, enterKeyHint: "go", className: "caller-class", onBlur } }}
    />,
  );
  const element = password.element();
  const label = page.getByText("Password", { exact: true }).element().closest("label");
  expect(label?.getAttribute("for")).toBe(element.id);
  await expect.element(password).toHaveAttribute("type", "password");
  await expect.element(password).toBeRequired();
  await expect.element(password).toHaveAttribute("autocomplete", "new-password");
  await expect.element(password).toHaveAttribute("enterkeyhint", "go");
  await expect.element(password).toHaveClass("caller-class");
  expect(ref.current).toBe(element);
  await userEvent.fill(password, "Secret 1");
  expect(readValues().password).toBe("Secret 1");
  await userEvent.click(show);
  // The same input stays mounted and keeps its text.
  await expect.element(hide).toBeVisible();
  expect(password.element()).toBe(element);
  await expect.element(password).toHaveAttribute("type", "text");
  await expect.element(password).toHaveValue("Secret 1");
  // Count only the blur of leaving the input, whatever the button press did to focus.
  onBlur.mockClear();
  await userEvent.click(password);
  await userEvent.tab();
  expect(onBlur).toHaveBeenCalledOnce();
});

it("keeps password visibility controllable by the page", async () => {
  const change = vi.fn<(isVisible: boolean) => void>();
  await mount(<PasswordPage passwordVisible onPasswordVisibleChange={change} />);
  await expect.element(password).toHaveAttribute("type", "text");
  await userEvent.click(hide);
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  await expect.element(password).toHaveAttribute("type", "text");
});

it("gives an ordinary text input no visibility button", async () => {
  await mount(<Harness />);
  await expect.element(nickname).toBeVisible();
  // The form's only button is the password's eye, inside the password's own field.
  expect(page.getByRole("button").elements()).toHaveLength(1);
  const field = password.element().closest("[data-form-field]");
  expect(field?.contains(show.element())).toBe(true);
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
  await expect.element(city).toHaveValue("Sydney");
  expect(typeCases).toBeDefined();
});
