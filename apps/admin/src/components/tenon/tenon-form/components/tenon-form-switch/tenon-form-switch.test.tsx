// @vitest-environment jsdom
import type { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useForm } from "@tanstack/react-form";
import { act, createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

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
let root: ReturnType<typeof createRoot> | undefined;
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
async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// Find a switch by the field label that starts its accessible name.
function switchControl(label: string) {
  for (const element of document.querySelectorAll<HTMLElement>('[role="switch"]')) {
    const [labelId = ""] = (element.getAttribute("aria-labelledby") ?? "").split(" ");
    if (document.getElementById(labelId)?.textContent?.includes(label)) {
      return element;
    }
  }
  throw new Error(`Switch ${label} missing`);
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

it("writes only booleans from pointer and keyboard and keeps absent or null values until toggled", async () => {
  await mount(<Harness />);
  expect(readValues()).toStrictEqual(DEFAULTS);
  expect(switchControl("Digest").getAttribute("aria-checked")).toBe("false");
  await click(switchControl("Digest"));
  await click(switchControl("Paused"));
  expect(readValues()).toStrictEqual({ ...DEFAULTS, isDigest: true, isPaused: true });
  const element = switchControl("Notifications");
  await act(async () => {
    element.focus();
    element.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    element.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));
  });
  expect(readValues().isNotifying).toBe(true);
  await act(async () => resetForm());
  expect(readValues()).toStrictEqual(DEFAULTS);
});

it("toggles from its inline text, which joins the field label in the accessible name", async () => {
  await mount(<Harness />);
  const element = switchControl("Notifications");
  const names = (element.getAttribute("aria-labelledby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent);
  expect(names).toStrictEqual(["Notifications", "Email me updates"]);
  const text = [...document.querySelectorAll<HTMLElement>("label")].find(
    (label) => label.textContent === "Email me updates",
  );
  if (!text) {
    throw new Error("Inline text missing");
  }
  await click(text);
  expect(readValues().isNotifying).toBe(true);
});

it("uses the small Switch only in small fields", async () => {
  await mount(<Harness />);
  expect(switchControl("Notifications").getAttribute("data-size")).toBe("default");
  await act(async () => root?.unmount());
  await mount(<Harness size="small" />);
  expect(switchControl("Notifications").getAttribute("data-size")).toBe("sm");
  expect(switchControl("Digest").getAttribute("data-size")).toBe("default");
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
  const element = switchControl("Notifications");
  expect(element.getAttribute("aria-checked")).toBe("false");
  expect(element.getAttribute("data-size")).toBe("default");
  expect(element.className).toContain("caller-class");
  expect(ref.current).toBe(element);
  await click(element);
  expect(calls).toStrictEqual([true]);
  expect(readValues().isNotifying).toBe(false);
  await act(async () => {
    element.focus();
    element.blur();
  });
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("shows localized On, Off and a dash when read-only, and renderReadOnly replaces them", async () => {
  const texts = () =>
    [...document.querySelectorAll(".tenon-form-read-only")].map((region) => region.textContent);
  await mount(<Harness readOnly />);
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(texts()).toStrictEqual(["Off", empty, empty]);
  await act(async () => root?.unmount());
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
  expect(texts()).toStrictEqual(["开启", "跟随账户"]);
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
  expect(typeCases).toBeDefined();
});
