// Compiler fixtures for the members a Tenon form carries under short names; never mounted.
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import type { ReactFormExtendedApi } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { TenonDrawerForm } from "#/components/tenon/tenon-drawer-form/tenon-drawer-form.tsx";
import type { TenonConfigInput } from "#/lib/types/tenon-config.types.ts";

import { TenonForm } from "../tenon-form.tsx";
import type { TenonManagedSubmitMeta } from "../types/tenon-form-feedback.types.ts";
import type { TenonFormMembers } from "../types/tenon-form-members.types.ts";
import type { TenonFormUploadAttachment } from "../types/tenon-form-upload.types.ts";
import { useTenonFormFields } from "./use-tenon-form-fields.tsx";
import { useTenonForm } from "./use-tenon-form.ts";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;
type Assert<Value extends true> = Value;
declare function check<Value>(value: Value): void;

type Profile = {
  name: string;
  email: string;
  age: number | null;
  role: string | null;
  agree: boolean;
  lines: { id?: number; product: string; quantity: number | null }[];
};
declare const profile: Profile;
const profileSchema = z.object({
  name: z.string().min(1),
  email: z.email(),
  age: z.number().nullable(),
  role: z.string().nullable(),
  agree: z.boolean(),
  lines: z.array(
    z.object({ id: z.number().optional(), product: z.string(), quantity: z.number().nullable() }),
  ),
});

// A page form: inferred model, validators, server metadata and every member kind used here.
function useProfileForm() {
  return useTenonForm({
    defaultValues: profile,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: profileSchema },
    onSubmitMeta: { source: "page" as const },
    errorFields: { INVALID_PASSWORD: "email" },
    onSubmit: ({ value, meta }) => {
      check<Profile>(value);
      check<"page" | undefined>(meta.data?.source);
    },
  });
}
// A child section is typed by the page hook's return, as the order-lines Demo does.
type ProfileForm = ReturnType<typeof useProfileForm>;

export function ProfilePage() {
  const form = useProfileForm();
  const name = useSelector(form.store, (state) => state.values.name);
  check<string>(name);
  return (
    <TenonForm form={form}>
      <form.Input
        name="name"
        label="Name"
        validators={{
          onBlur: ({ value, fieldApi }) => {
            check<string>(value);
            check<Profile>(fieldApi.form.state.values);
            return undefined;
          },
        }}
      />
      <form.Input name="email" label="Email" type="email" />
      <form.NumberInput name="age" label="Age" decimalScale={0} />
      <form.Select
        name="role"
        label="Role"
        options={[{ label: "Admin", value: "admin" }]}
        allowClear
      />
      <form.Checkbox name="agree" label="Agree" />
      <form.Dependency names={["age", "agree"]}>
        {(values) => {
          check<number | null>(values.age);
          check<boolean>(values.agree);
          return null;
        }}
      </form.Dependency>
      <form.List name="lines" label="Lines">
        {({ rows, add }) => (
          <>
            {rows.map((row) => (
              <Line key={row.key} form={form} name={row.getFieldName("product")} />
            ))}
            {void add({ product: "", quantity: null })}
          </>
        )}
      </form.List>
      <form.Item name="email" label="Custom">
        {({ field }) => {
          check<string>(field.state.value);
          return null;
        }}
      </form.Item>
      {/* @ts-expect-error the field validity option is kit-internal */}
      <form.Item name="email" label="Internal" validity={undefined}>
        {() => null}
      </form.Item>
      {/* native members stay reachable */}
      <form.Field name="age">
        {(field) => {
          check<number | null>(field.state.value);
          return null;
        }}
      </form.Field>
      {/* @ts-expect-error Input accepts only string fields */}
      <form.Input name="age" label="Wrong kind" />
      {/* @ts-expect-error unknown names are rejected */}
      <form.Input name="missing" label="Unknown" />
      {/* @ts-expect-error NumberInput rejects a string field */}
      <form.NumberInput name="name" label="Wrong" />
      <form.Input
        name="name"
        label="Wrong validator"
        validators={{
          // @ts-expect-error the validator value is the string field, not a number
          onBlur: ({ value }: { value: number }) => (value > 1 ? undefined : "small"),
        }}
      />
      <form.List name="lines">
        {({ add }) => {
          // @ts-expect-error add requires every required row member
          add({ product: "" });
          return null;
        }}
      </form.List>
      {/* @ts-expect-error List accepts only object-array fields */}
      <form.List name="name">{() => null}</form.List>
      <form.Submit variant="outline">Save</form.Submit>
      {/* @ts-expect-error the submit button's type stays submit */}
      <form.Submit type="button">Save</form.Submit>
    </TenonForm>
  );
}

function Line({ form, name }: { form: ProfileForm; name: `lines[${number}].product` }) {
  return <form.Input name={name} label="Product" />;
}

type Settings = {
  nickname: string;
  bio: string;
  active: boolean;
  time: string | null;
  budget: number;
  budgetRange: [number, number];
  birthday: Date | null;
  period: { from: Date | null; to: Date | null };
  region: string | null;
  file: TenonFormUploadAttachment | null;
  channels: string[];
  plan: string | null;
  tags: string[];
  unit: string | null;
};
declare const settings: Settings;
declare const attachment: TenonFormUploadAttachment;

// The members the profile page does not use bind their own value kinds on the same form.
export function SettingsPage() {
  const form = useTenonForm({ defaultValues: settings, onSubmit: () => undefined });
  return (
    <TenonForm form={form} size="xl">
      <form.AutoComplete name="nickname" label="Nickname" items={["Sam"]} allowClear />
      <form.Textarea name="bio" label="Bio" rows={3} />
      <form.Switch name="active" label="Active" />
      <form.TimePicker name="time" label="Time" allowClear />
      <form.Slider name="budget" label="Budget" min={0} max={10} />
      <form.Slider name="budgetRange" label="Budget range" range />
      <form.DatePicker name="birthday" label="Birthday" allowClear />
      <form.DateRangePicker name="period" label="Period" showTime />
      <form.Cascader
        name="region"
        label="Region"
        allowClear
        options={[{ value: "syd", label: "Sydney" }]}
      />
      <form.Upload name="file" label="File" allowClear upload={async () => attachment} />
      <form.CheckboxGroup
        name="channels"
        label="Channels"
        options={[{ value: "email", label: "Email" }]}
      />
      <form.RadioGroup name="plan" label="Plan" options={[{ value: "free", label: "Free" }]} />
      <form.TagInput name="tags" label="Tags" />
      <form.TreeSelect name="unit" label="Unit" treeData={[{ key: "syd", title: "Sydney" }]} />
    </TenonForm>
  );
}

// Only code declares xl: the root configuration and personal preferences keep their three sizes.
// @ts-expect-error the root form configuration has no xl size
const rootFormConfig: TenonConfigInput["form"] = { size: "xl" };
void rootFormConfig;

// Overlay forms carry their container brand; attaching members must keep it accepted.
export function RenameDialog({ id, current }: { id: string; current: string }) {
  const form = useTenonDialogForm({
    defaultValues: { id, name: current },
    onSubmit: ({ value }) => check<string>(value.name),
  });
  return (
    <TenonDialogForm form={form} title="Rename">
      <form.Input name="name" label="Name" required />
      {/* @ts-expect-error the dialog model has no email */}
      <form.Input name="email" label="Email" />
    </TenonDialogForm>
  );
}

export function RenameDrawer({ current }: { current: string }) {
  const form = useTenonDrawerForm({
    defaultValues: { name: current },
    onSubmit: ({ value }) => check<string>(value.name),
  });
  return (
    <TenonDrawerForm form={form} title="Rename">
      <form.Input name="name" label="Name" required />
    </TenonDrawerForm>
  );
}

// A plain native form keeps the hook.
export function PlainForm() {
  const form = useForm({ defaultValues: { title: "" } });
  const { TenonFormInput, TenonFormItem } = useTenonFormFields(form);
  return (
    <>
      <TenonFormInput name="title" label="Title" />
      {/* @ts-expect-error the field validity option is kit-internal */}
      <TenonFormItem name="title" label="Internal" validity={undefined}>
        {() => null}
      </TenonFormItem>
    </>
  );
}

// The attached form still satisfies the hook, so kit internals that receive it keep working.
export function HookOnAttached() {
  const form = useTenonForm({ defaultValues: { title: "" }, onSubmit: () => undefined });
  const { TenonFormInput } = useTenonFormFields(form);
  return <TenonFormInput name="title" label="Title" />;
}

// Object.assign would silently overwrite a native form property that took one of the short names.
type NativeForm = ReactFormExtendedApi<
  Profile,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  TenonManagedSubmitMeta<undefined>
>;
type Members = TenonFormMembers<
  Profile,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  TenonManagedSubmitMeta<undefined>
>;
const noClash: Assert<Equal<Extract<keyof NativeForm, keyof Members>, never>> = true;
const memberNames: Assert<
  Equal<
    keyof Members,
    | "Item"
    | "Input"
    | "AutoComplete"
    | "Textarea"
    | "Checkbox"
    | "Switch"
    | "Select"
    | "NumberInput"
    | "TimePicker"
    | "Slider"
    | "DatePicker"
    | "DateRangePicker"
    | "Cascader"
    | "Upload"
    | "CheckboxGroup"
    | "RadioGroup"
    | "TagInput"
    | "TreeSelect"
    | "Dependency"
    | "List"
    | "Submit"
  >
> = true;
// Every member the hook returns has a short name, so a member added to the hook reaches the form.
type Fields = ReturnType<
  typeof useTenonFormFields<
    Profile,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    TenonManagedSubmitMeta<undefined>
  >
>;
const hookParity: Assert<Equal<keyof Fields, `TenonForm${keyof Members}`>> = true;
void [noClash, memberNames, hookParity];

it("retains the attached-member consumer fixtures", () =>
  expect(ProfilePage).toBeTypeOf("function"));
