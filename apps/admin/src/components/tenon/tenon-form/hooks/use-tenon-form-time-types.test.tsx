import { useForm } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";

import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

type Model = {
  time: string | null;
  optional?: string | null;
  required: string;
  literal: "09:00";
  branded: string & { readonly clock: true };
  other: number;
};
declare const defaults: Model;
declare function assertAssignable<Value>(value: Value): void;

// These JSX cases also compile against the emitted hook declaration in the consumer check.
export function TimeConsumer() {
  const form = useForm({ defaultValues: defaults });
  const { TenonFormTimePicker: Time } = useTenonFormFields(form);
  <Time
    name="time"
    label="Time"
    allowClear
    precision="second"
    openOnFocus={false}
    open={false}
    defaultOpen
    onOpenChange={(open) => assertAssignable<boolean>(open)}
    validators={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<string | null>(value);
        assertAssignable<Model>(fieldApi.form.state.values);
        return undefined;
      },
    }}
  />;
  <Time name="optional" label="Optional" allowClear />;
  <Time name="required" label="Required" />;
  <Time
    name="time"
    label="Slot"
    slotProps={{ control: { autoComplete: "off", className: "clock" } }}
  />;
  // @ts-expect-error other value kinds are not writable clocks
  <Time name="other" label="Wrong" />;
  // @ts-expect-error arbitrary clock writes cannot recreate a literal
  <Time name="literal" label="Wrong" />;
  // @ts-expect-error arbitrary clock writes cannot recreate a brand
  <Time name="branded" label="Wrong" />;
  // @ts-expect-error explicit clear writes null
  <Time name="required" label="Wrong" allowClear />;
  const owned = { value: "owned", onFocus: () => undefined };
  // @ts-expect-error managed slots remain forbidden through predeclared objects
  <Time name="time" label="Wrong" slotProps={{ control: owned }} />;
  return null;
}
export function InlineTimeConsumer() {
  const form = useForm({ defaultValues: { clock: "09:00", other: 1 } });
  const { TenonFormTimePicker: Time } = useTenonFormFields(form);
  <Time
    name="clock"
    label="Clock"
    listeners={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<string>(value);
        assertAssignable<number>(fieldApi.form.state.values.other);
      },
    }}
  />;
  return null;
}
it("retains the production TimePicker consumer fixtures", () =>
  expect(TimeConsumer).toBeTypeOf("function"));
