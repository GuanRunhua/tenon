import { useForm } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";

import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

type Model = {
  person: string;
  nullable: string | null;
  absent?: string | null;
  literal: "Sam";
  number: number;
  branded: string & { readonly id: true };
};
declare const defaults: Model;
declare function assertAssignable<Value>(value: Value): void;

// Production JSX preserves text names, full native callback models and actual Base UI details.
export function AutoCompleteConsumer() {
  const form = useForm({ defaultValues: defaults });
  const { TenonFormAutoComplete: AutoComplete } = useTenonFormFields(form);
  <AutoComplete name="person" label="Person" items={["Sam", "Sarah"]} allowClear />;
  <AutoComplete name="nullable" label="Nullable" items={[]} loading />;
  <AutoComplete
    name="absent"
    label="Absent"
    items={[]}
    validators={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<string | null | undefined>(value);
        assertAssignable<Model>(fieldApi.form.state.values);
        return undefined;
      },
    }}
    slotProps={{
      root: {
        filter: null,
        onValueChange: (value, details) => {
          assertAssignable<string>(value);
          assertAssignable<Event>(details.event);
          details.cancel();
        },
      },
    }}
  />;
  // @ts-expect-error numeric values cannot receive free text
  <AutoComplete name="number" label="Wrong" items={[]} />;
  // @ts-expect-error literal values cannot receive arbitrary text
  <AutoComplete name="literal" label="Wrong" items={[]} />;
  // @ts-expect-error branded values cannot receive arbitrary text
  <AutoComplete name="branded" label="Wrong" items={[]} />;
  // @ts-expect-error suggestions are plain strings, never identity objects
  <AutoComplete name="person" label="Wrong" items={[{ value: "Sam", label: "Sam" }]} />;
  // @ts-expect-error temporal opening policy is not AutoComplete's API
  <AutoComplete name="person" label="Wrong" items={[]} openOnFocus />;
  const rootOverride = { filter: null, value: "owned" };
  // @ts-expect-error native root value ownership is protected through predeclared objects
  <AutoComplete name="person" label="Wrong" items={[]} slotProps={{ root: rootOverride }} />;
  const modeOverride = { mode: "inline", submitOnItemClick: true } as const;
  // @ts-expect-error list mode and selection submission are owned
  <AutoComplete name="person" label="Wrong" items={[]} slotProps={{ root: modeOverride }} />;
  const inputOverride = { name: "other", onChange: () => undefined };
  // @ts-expect-error identity/value channel belongs to the native member
  <AutoComplete name="person" label="Wrong" items={[]} slotProps={{ control: inputOverride }} />;
  return null;
}
export function InlineAutoCompleteConsumer() {
  const form = useForm({ defaultValues: { person: "Sam", other: true } });
  const { TenonFormAutoComplete: AutoComplete } = useTenonFormFields(form);
  <AutoComplete
    name="person"
    label="Person"
    items={[]}
    listeners={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<string>(value);
        assertAssignable<boolean>(fieldApi.form.state.values.other);
      },
    }}
  />;
  return null;
}
it("retains the production AutoComplete consumer fixtures", () =>
  expect(AutoCompleteConsumer).toBeTypeOf("function"));
