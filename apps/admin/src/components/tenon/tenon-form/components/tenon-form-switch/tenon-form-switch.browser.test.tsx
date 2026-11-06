import type { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useForm } from "@tanstack/react-form";
import { createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import type { TenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormSwitchProps } from "../../types/tenon-form-fields.types.ts";

type Preferences = {
  isNotifying: boolean;
  isDigest?: boolean;
  isPaused: boolean | null;
  mustStayOn: true;
  channel: string;
};
const DEFAULTS: Preferences = {
  isNotifying: false,
  isPaused: null,
  mustStayOn: true,
  channel: "email",
};
const i18n = createI18n();
let readValues: () => Preferences;
let resetForm: () => void;

// Drive the public member on a real native form, capturing only its own public API.
function Harness({
  readOnly,
  size,
  control,
}: {
  readOnly?: boolean;
  size?: TenonFormConfig["size"];
  control?: NonNullable<TenonFormSwitchProps["slotProps"]>["control"];
}) {
  const form = useForm({ defaultValues: DEFAULTS });
  useEffect(() => {
    readValues = () => form.state.values;
    resetForm = () => form.reset();
  }, [form]);
  const { TenonFormSwitch } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly} size={size}>
      <TenonFormSwitch name="isNotifying" label="Notifications" slotProps={{ control }}>
        Email me updates
      </TenonFormSwitch>
      <TenonFormSwitch name="isDigest" label="Digest" size="large" />
      <TenonFormSwitch name="isPaused" label="Paused" />
    </TenonForm>
  );
}

// Mount with the real translation owner instead of mocking strings.
function mount(element: ReactNode) {
  return render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}
// The field label starts each switch's accessible name.
const notifications = page.getByRole("switch", { name: /^Notifications/ });
const digest = page.getByRole("switch", { name: "Digest", exact: true });
const paused = page.getByRole("switch", { name: "Paused", exact: true });
// The drawn track width: 32px for the default Switch, 24px for the small one at the 16px root.
function trackWidth(element: Element) {
  return element.getBoundingClientRect().width;
}
// Read every read-only display in field order; the display has no role, so only its class reaches it.
function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map(
    (region) => region.textContent,
  );
}

afterEach(async () => {
  await i18n.changeLanguage("en");
});

it("writes only booleans from pointer and keyboard and keeps absent or null values until toggled", async () => {
  await mount(<Harness />);
  await expect.element(digest).not.toBeChecked();
  expect(readValues()).toStrictEqual(DEFAULTS);
  await userEvent.click(digest);
  await userEvent.click(paused);
  expect(readValues()).toStrictEqual({ ...DEFAULTS, isDigest: true, isPaused: true });
  // Back from Paused past Digest to Notifications, then Space.
  await userEvent.tab({ shift: true });
  await userEvent.tab({ shift: true });
  await expect.element(notifications).toHaveFocus();
  await userEvent.keyboard(" ");
  await expect.element(notifications).toBeChecked();
  expect(readValues().isNotifying).toBe(true);
  resetForm();
  await expect.element(notifications).not.toBeChecked();
  expect(readValues()).toStrictEqual(DEFAULTS);
});

it("toggles from its inline text, which joins the field label in the accessible name", async () => {
  await mount(<Harness />);
  await expect.element(notifications).toHaveAccessibleName("Notifications Email me updates");
  await userEvent.click(page.getByText("Email me updates", { exact: true }));
  await expect.element(notifications).toBeChecked();
  expect(readValues().isNotifying).toBe(true);
});

it("uses the small Switch only in small fields", async () => {
  const screen = await mount(<Harness />);
  await expect.element(notifications).toBeVisible();
  expect(trackWidth(notifications.element())).toBe(32);
  await screen.unmount();
  await mount(<Harness size="small" />);
  await expect.element(notifications).toBeVisible();
  expect(trackWidth(notifications.element())).toBe(24);
  // A field that declares its own size keeps the default Switch inside a small form.
  expect(trackWidth(digest.element())).toBe(32);
});

it("honours a caller cancellation and forwards ref, class name and blur over an untyped slot", async () => {
  const calls: boolean[] = [];
  const ref = createRef<HTMLElement>();
  const onBlur = vi.fn<() => void>();
  // A widened object is not checked for owned keys, so runtime precedence must protect them.
  const control = {
    checked: true,
    size: "sm",
    className: "caller-class",
    ref,
    onBlur,
    onCheckedChange: (checked: boolean, eventDetails: SwitchPrimitive.Root.ChangeEventDetails) => {
      calls.push(checked);
      eventDetails.cancel();
    },
  };
  await mount(<Harness control={control} />);
  await expect.element(notifications).not.toBeChecked();
  const element = notifications.element();
  expect(trackWidth(element)).toBe(32);
  await expect.element(notifications).toHaveClass("caller-class");
  expect(ref.current).toBe(element);
  await userEvent.click(notifications);
  expect(calls).toStrictEqual([true]);
  await expect.element(notifications).not.toBeChecked();
  expect(readValues().isNotifying).toBe(false);
  onBlur.mockClear();
  await userEvent.tab();
  await expect.element(digest).toHaveFocus();
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("shows localized On, Off and a dash when read-only, and renderReadOnly replaces them", async () => {
  const screen = await mount(<Harness readOnly />);
  await expect.element(page.getByText("Off", { exact: true })).toBeVisible();
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual(["Off", empty, empty]);
  await screen.unmount();
  await i18n.changeLanguage("zh-CN");
  // An On answer in Chinese beside a page-supplied display for an absent value.
  function ChinesePage() {
    const form = useForm({ defaultValues: { ...DEFAULTS, isNotifying: true } });
    const { TenonFormSwitch } = useTenonFormFields(form);
    return (
      <TenonForm form={form} readOnly>
        <TenonFormSwitch name="isNotifying" label="通知" />
        <TenonFormSwitch name="isDigest" label="摘要" renderReadOnly={() => "跟随账户"} />
      </TenonForm>
    );
  }
  await mount(<ChinesePage />);
  await expect.element(page.getByText("跟随账户", { exact: true })).toBeVisible();
  expect(readOnlyTexts()).toStrictEqual(["开启", "跟随账户"]);
});

it("accepts only boolean paths of the model that can take both values", async () => {
  let typeCases: ReactNode;
  // Each invalid element exists only for the compiler; none of them renders.
  function TypeCases() {
    const form = useForm({ defaultValues: DEFAULTS });
    const { TenonFormSwitch } = useTenonFormFields(form);
    const cases = (
      <>
        {/* @ts-expect-error -- A string leaf is not a boolean name. */}
        <TenonFormSwitch name="channel" label="Channel" />
        {/* @ts-expect-error -- A true-only leaf cannot take false. */}
        <TenonFormSwitch name="mustStayOn" label="Always on" />
        <TenonFormSwitch
          name="isNotifying"
          label="Notify"
          // @ts-expect-error -- The field size selects the Switch size.
          slotProps={{ control: { size: "sm" } }}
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
