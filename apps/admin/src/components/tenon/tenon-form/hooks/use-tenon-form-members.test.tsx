// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { StrictMode, act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonForm } from "../tenon-form.tsx";
import type * as FieldsModule from "./use-tenon-form-fields.tsx";
import { useTenonForm } from "./use-tenon-form.ts";

const { hookResults } = vi.hoisted(() => ({
  hookResults: new WeakMap<object, Record<string, unknown>>(),
}));

// Records the member record the real hook returns for each form, so attached members can be
// compared with the very functions useTenonForm received.
vi.mock("./use-tenon-form-fields.tsx", async (importOriginal) => {
  const original = await importOriginal<typeof FieldsModule>();
  return {
    ...original,
    useTenonFormFields: (form: Parameters<typeof original.useTenonFormFields>[0]) => {
      const fields = original.useTenonFormFields(form);
      hookResults.set(form, fields);
      return fields;
    },
  };
});

const MEMBER_NAMES = [
  "Item",
  "Input",
  "AutoComplete",
  "Textarea",
  "Checkbox",
  "Switch",
  "Select",
  "NumberInput",
  "TimePicker",
  "Slider",
  "DatePicker",
  "DateRangePicker",
  "Cascader",
  "Upload",
  "CheckboxGroup",
  "RadioGroup",
  "TagInput",
  "TreeSelect",
  "Dependency",
  "List",
] as const;
type MemberName = (typeof MEMBER_NAMES)[number];
type Capture = { form: object; members: unknown[] };

const DEFAULTS = { name: "Sam" };
const i18n = createI18n();
const captures: Capture[] = [];
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  captures.length = 0;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function capture(form: object & Record<MemberName, unknown>) {
  captures.push({ form, members: MEMBER_NAMES.map((name) => form[name]) });
}

function PageForm(_props: { revision: number }) {
  const form = useTenonForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
  capture(form);
  return (
    <TenonForm form={form}>
      <form.Input name="name" label="Name" />
    </TenonForm>
  );
}
function DialogForm(_props: { revision: number }) {
  capture(useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => undefined }));
  return null;
}
function DrawerForm(_props: { revision: number }) {
  capture(useTenonDrawerForm({ defaultValues: DEFAULTS, onSubmit: () => undefined }));
  return null;
}

async function render(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  if (!root) {
    root = createRoot(document.body.appendChild(document.createElement("div")));
  }
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={i18n}>{element}</I18nextProvider>
      </StrictMode>,
    ),
  );
}

it.each([
  ["useTenonForm", PageForm],
  ["useTenonDialogForm", DialogForm],
  ["useTenonDrawerForm", DrawerForm],
])(
  "%s attaches the hook's own members, stable across rerenders and StrictMode",
  async (_creator, Creator) => {
    await render(<Creator revision={1} />);
    await render(<Creator revision={2} />);
    const [first, ...later] = captures;
    if (!first) {
      throw new Error("Form missing");
    }
    // StrictMode renders twice per pass, so two passes capture at least four renders.
    expect(later.length).toBeGreaterThanOrEqual(3);
    const fields = hookResults.get(first.form);
    MEMBER_NAMES.forEach((name, index) => {
      expect(first.members[index]).toBeTypeOf("function");
      expect(first.members[index]).toBe(fields?.[`TenonForm${name}`]);
    });
    for (const { form, members } of later) {
      expect(form).toBe(first.form);
      members.forEach((member, index) => expect(member).toBe(first.members[index]));
    }
  },
);

it("keeps the native form object, so its live state getter survives attachment", async () => {
  const pages: { rename: (name: string) => void; readName: () => string }[] = [];
  function Page() {
    const form = useTenonForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
    useEffect(() => {
      pages.push({
        rename: (name) => form.setFieldValue("name", name),
        readName: () => form.state.values.name,
      });
    }, [form]);
    return (
      <TenonForm form={form}>
        <form.Input name="name" label="Name" />
      </TenonForm>
    );
  }
  await render(<Page />);
  const input = document.querySelector('input[name="name"]');
  expect(input).toBeInstanceOf(HTMLInputElement);
  await act(async () => pages.at(-1)?.rename("Alex"));
  expect(pages.at(-1)?.readName()).toBe("Alex");
  expect(input instanceof HTMLInputElement ? input.value : undefined).toBe("Alex");
});

it("finds none of the short names on a native form, and attachment adds exactly them", async () => {
  const pairs: { native: object; tenon: object }[] = [];
  function Pair() {
    const native = useForm({ defaultValues: DEFAULTS });
    const tenon = useTenonForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
    useEffect(() => {
      pairs.push({ native, tenon });
    }, [native, tenon]);
    return null;
  }
  await render(<Pair />);
  const pair = pairs.at(-1);
  if (!pair) {
    throw new Error("Forms missing");
  }
  expect(MEMBER_NAMES).toHaveLength(20);
  expect(MEMBER_NAMES.filter((name) => name in pair.native)).toStrictEqual([]);
  expect(Object.keys(pair.tenon).filter((key) => !Object.hasOwn(pair.native, key))).toStrictEqual([
    ...MEMBER_NAMES,
  ]);
});
