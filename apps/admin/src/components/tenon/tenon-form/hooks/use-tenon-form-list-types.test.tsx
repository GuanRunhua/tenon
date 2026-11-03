// Compiler fixtures exercise the public bound surface; these components are never mounted.
import { useForm } from "@tanstack/react-form";
import type { DeepValue } from "@tanstack/react-form";
import { expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import type { ListFieldName } from "../types/tenon-form-list.types.ts";
import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

type Row = {
  id?: string | number | null;
  description: string;
  amount: number | null;
  active?: boolean | null;
  details?: { note: string | null } | null;
};
type OtherRow = { code: string; quantity: number };
type Model = {
  items: Row[];
  order: { lines: OtherRow[] };
  noId: { title: string; count?: number | null }[];
  optionalArray?: Row[];
  nullableArray: Row[] | null;
  undefinedArray: Row[] | undefined;
  readonlyArray: readonly Row[];
  tuple: [Row, Row];
  optionalTuple: [Row?];
  restTuple: [Row, ...Row[]];
  primitives: string[];
  mixedPrimitive: (Row | string)[];
  unionRows: (Row | OtherRow)[];
  unionArrays: Row[] | OtherRow[];
  nestedArrays: Row[][];
  dates: Date[];
  groups: { items: Row[] }[];
  scalar: number;
  local: { flag: boolean };
};
declare const defaults: Model;
declare const rowValue: Row;
declare function check<Value>(value: Value): void;

// Exact name eligibility guards against unknown or any leakage hidden by assignability checks.
// groups is itself an ordinary object array; only a List below one of its rows is excluded.
type ExpectedNames = "items" | "order.lines" | "noId" | "groups";

// Named models include optional and nullable row members without making the array itself absent.
export function NamedConsumer() {
  const form = useForm({
    defaultValues: defaults,
    onSubmit: ({ value }) => check<Model>(value),
  });
  const { TenonFormList: List, TenonFormItem: Item } = useTenonFormFields(form);
  <List name="items">
    {({ rows, add, readOnly, disabled }) => {
      check<boolean>(readOnly);
      check<boolean>(disabled);
      const added = add({ description: "", amount: null });
      if (added) {
        check<string>(added.key);
        check<number>(added.index);
        check<Row>(added.value);
        check<string | number | null | undefined>(added.value.id);
        // @ts-expect-error result is the exact row, with no quantity member
        check<number>(added.value.quantity);
      }
      add(rowValue);
      // @ts-expect-error add requires all required row members
      add({ description: "" });
      // @ts-expect-error primitive row values are not accepted
      add("row");
      // @ts-expect-error selected row amount retains its nullable number type
      add({ description: "", amount: "3" });
      // @ts-expect-error optional ID retains its own type
      add({ id: false, description: "", amount: 0 });
      const row = rows[0];
      if (row) {
        check<string>(row.key);
        check<number>(row.index);
        check<void>(row.remove());
        check<void>(row.moveTo(1));
        // @ts-expect-error remove returns void, leaving nothing for the caller to await
        check<Promise<void>>(row.remove());
        const amountName = row.getFieldName("amount");
        check<`items[${number}].amount`>(amountName);
        const validAmountName: typeof amountName = "items[3].amount";
        void validAmountName;
        // @ts-expect-error exact path has not widened to every row path
        const wrongAmountName: typeof amountName = "items[3].description";
        void wrongAmountName;
        // @ts-expect-error relative path must exist on the selected row
        row.getFieldName("quantity");
        // @ts-expect-error a full form path is not a relative row path
        row.getFieldName("items[0].amount");
        <Item name={amountName} label="Amount">
          {({ field }) => {
            check<number | null>(field.state.value);
            // @ts-expect-error the Item consumer retains the selected nullable number value
            check<string>(field.state.value);
            return null;
          }}
        </Item>;
        <Item name={row.getFieldName("details.note")} label="Note">
          {({ field }) => {
            check<string | null | undefined>(field.state.value);
            // @ts-expect-error native optional ancestor is not erased
            check<string>(field.state.value);
            return null;
          }}
        </Item>;
        <Item name={row.getFieldName("id")} label="ID">
          {({ field }) => {
            check<string | number | null | undefined>(field.state.value);
            // @ts-expect-error optional ID must not become a required string
            check<string>(field.state.value);
            return null;
          }}
        </Item>;
      }
      // @ts-expect-error no redundant count is added to the accepted render-prop shape
      check<number>(rows.count);
      return null;
    }}
  </List>;
  <List name="items" rowKey="id">
    {() => null}
  </List>;
  <List name="items" rowKey="description">
    {() => null}
  </List>;
  <List name="items" rowKey="amount">
    {() => null}
  </List>;
  <List
    name="items"
    rowKey={(row) => {
      check<Row>(row);
      // @ts-expect-error contextual row does not degrade to any
      check<OtherRow>(row);
      return row.id;
    }}
  >
    {() => null}
  </List>;
  <List name="items" rowKey={() => null}>
    {() => null}
  </List>;
  <List name="items" rowKey={() => undefined}>
    {() => null}
  </List>;
  <List
    name="order.lines"
    label="Lines"
    description="Order lines"
    rowKey={(row) => {
      check<string>(row.code);
      check<number>(row.quantity);
      // @ts-expect-error different selected name does not reuse the first array's row
      check<string>(row.description);
      return row.code;
    }}
  >
    {({ rows, add }) => {
      const added = add({ code: "A", quantity: 0 });
      if (added) {
        check<OtherRow>(added.value);
        // @ts-expect-error result stays specific to this list
        check<Row>(added.value);
      }
      // @ts-expect-error another list's complete row is still the wrong row
      add(rowValue);
      const row = rows[0];
      if (row) {
        const name = row.getFieldName("code");
        check<`order.lines[${number}].code`>(name);
        const valid: typeof name = "order.lines[0].code";
        void valid;
        <Item name={name} label="Code">
          {({ field }) => {
            check<string>(field.state.value);
            return null;
          }}
        </Item>;
      }
      return null;
    }}
  </List>;
  <List name="noId">
    {({ add }) => {
      const added = add({ title: "No ID required" });
      if (added) {
        check<string>(added.value.title);
        check<number | null | undefined>(added.value.count);
        // @ts-expect-error List never injects an id into business values
        check<string>(added.value.id);
      }
      return null;
    }}
  </List>;
  <List name="noId" rowKey="count">
    {() => null}
  </List>;
  // @ts-expect-error direct rowKey must be an eligible primitive identity member
  <List name="items" rowKey="active">
    {() => null}
  </List>;
  // @ts-expect-error rowKey does not take a nested path
  <List name="items" rowKey="details.note">
    {() => null}
  </List>;
  // @ts-expect-error rowKey must exist on the selected row
  <List name="items" rowKey="quantity">
    {() => null}
  </List>;
  // @ts-expect-error nonprimitive row member cannot be a direct identity
  <List name="items" rowKey="details">
    {() => null}
  </List>;
  // @ts-expect-error function rowKey returns only the accepted identity domain
  <List name="items" rowKey={() => false}>
    {() => null}
  </List>;
  // @ts-expect-error absent id is valid by default but not an explicit nonexistent member name
  <List name="noId" rowKey="id">
    {() => null}
  </List>;
  // @ts-expect-error array container must be present
  <List name="optionalArray">{() => null}</List>;
  // @ts-expect-error array container must be nonnullable
  <List name="nullableArray">{() => null}</List>;
  // @ts-expect-error undefined array container is not normalized by List
  <List name="undefinedArray">{() => null}</List>;
  // @ts-expect-error readonly arrays are outside the writable model
  <List name="readonlyArray">{() => null}</List>;
  // @ts-expect-error tuple cardinality cannot support arbitrary add/remove
  <List name="tuple">{() => null}</List>;
  // @ts-expect-error optional tuple is still not an ordinary Row[]
  <List name="optionalTuple">{() => null}</List>;
  // @ts-expect-error required-prefix variadic tuple is not an ordinary Row[]
  <List name="restTuple">{() => null}</List>;
  // @ts-expect-error primitive arrays are deferred
  <List name="primitives">{() => null}</List>;
  // @ts-expect-error mixed primitive/object row union is not homogeneous
  <List name="mixedPrimitive">{() => null}</List>;
  // @ts-expect-error heterogeneous object rows are deferred
  <List name="unionRows">{() => null}</List>;
  // @ts-expect-error union of array shapes is deferred
  <List name="unionArrays">{() => null}</List>;
  // @ts-expect-error array rows are not object-record rows
  <List name="nestedArrays">{() => null}</List>;
  // @ts-expect-error Date rows are not ordinary row objects
  <List name="dates">{() => null}</List>;
  // @ts-expect-error single List layer excludes an array ancestor
  <List name="groups[0].items">{() => null}</List>;
  // @ts-expect-error no scalar List binding
  <List name="scalar">{() => null}</List>;
  // @ts-expect-error no unknown name binding
  <List name="missing">{() => null}</List>;
  // @ts-expect-error native mode is owned by structural List
  <List name="items" mode="value">
    {() => null}
  </List>;
  // @ts-expect-error business values are supplied through Form rather than a List default
  <List name="items" defaultValue={[]}>
    {() => null}
  </List>;
  return null;
}

const rowSchema = z.object({
  id: z.union([z.string(), z.number()]).nullish(),
  description: z.string(),
  amount: z.number().nullable(),
  active: z.boolean().nullish(),
  details: z.object({ note: z.string().nullable() }).nullish(),
});

// Native options preserve contextual values, complete form values and schema validators.
export function NativeOptionsConsumer() {
  const form = useForm({ defaultValues: defaults });
  const { TenonFormList: List } = useTenonFormFields(form);
  <List
    name="items"
    asyncAlways
    asyncDebounceMs={20}
    validators={{
      onChange: ({ value, fieldApi }) => {
        check<Row[]>(value);
        check<Model>(fieldApi.form.state.values);
        check<boolean>(fieldApi.form.state.values.local.flag);
        // @ts-expect-error contextual native validator value has not degraded to any
        check<string>(value);
        // @ts-expect-error complete form model retains unrelated field types
        check<string>(fieldApi.form.state.values.local.flag);
        return value.length ? undefined : "required";
      },
      onBlur: z.array(rowSchema),
      onChangeAsync: async ({ value, fieldApi, signal }) => {
        check<Row[]>(value);
        check<Model>(fieldApi.form.state.values);
        check<AbortSignal>(signal);
        // @ts-expect-error native async validator selected value stays typed
        check<OtherRow[]>(value);
        return undefined;
      },
      onSubmit: ({ value }) => (value.length ? undefined : { message: "required" }),
      onDynamic: ({ value }) => (value[0]?.amount === null ? "amount" : undefined),
      onChangeListenTo: ["local.flag", "order.lines"],
      onBlurListenTo: ["scalar"],
      onChangeAsyncDebounceMs: 10,
    }}
    listeners={{
      onChange: ({ value, fieldApi }) => {
        check<Row[]>(value);
        check<Model>(fieldApi.form.state.values);
        // @ts-expect-error listener contextual value is not any
        check<number>(value);
      },
      onSubmit: ({ value, fieldApi }) => {
        check<Row[]>(value);
        check<boolean>(fieldApi.form.state.values.local.flag);
      },
      onChangeDebounceMs: 10,
    }}
    renderReadOnly={({ value, name }) => {
      check<Row[]>(value);
      check<"items">(name);
      return null;
    }}
  >
    {() => null}
  </List>;
  // @ts-expect-error native listen-to paths remain model paths
  <List name="items" validators={{ onChangeListenTo: ["missing"] }}>
    {() => null}
  </List>;
  return null;
}

// Typed empty defaults supply model information without handwritten List generics or casts.
const emptyDefaults: { rows: Row[]; marker: boolean } = { rows: [], marker: false };
export function EmptyConsumer() {
  const form = useForm({ defaultValues: emptyDefaults });
  const { TenonFormList: List } = useTenonFormFields(form);
  <List name="rows">
    {({ add }) => {
      const added = add({ description: "", amount: null });
      if (added) {
        check<Row>(added.value);
      }
      return null;
    }}
  </List>;
  return null;
}

// Anonymous nonempty defaults exercise the previously sensitive native generic instantiation.
export function AnonymousConsumer() {
  const form = useForm({
    defaultValues: {
      rows: [{ title: "One", amount: 1 }],
      other: false,
      order: { rows: [{ code: "A" }] },
    },
    validators: { onSubmit: ({ value }) => (value.rows.length ? undefined : "required") },
  });
  const { TenonFormList: List, TenonFormItem: Item } = useTenonFormFields(form);
  <List
    name="rows"
    rowKey={(row) => {
      check<string>(row.title);
      check<number>(row.amount);
      // @ts-expect-error anonymous inline defaults retain contextual field types
      check<string>(row.amount);
      return row.title;
    }}
    validators={{
      onChange: ({ value, fieldApi }) => {
        check<{ title: string; amount: number }[]>(value);
        check<boolean>(fieldApi.form.state.values.other);
        return undefined;
      },
    }}
  >
    {({ rows, add }) => {
      const added = add({ title: "Two", amount: 2 });
      if (added) {
        check<number>(added.value.amount);
      }
      // @ts-expect-error anonymous inferred row still requires amount
      add({ title: "Incomplete" });
      const row = rows[0];
      if (row) {
        const name = row.getFieldName("amount");
        <Item name={name} label="Amount">
          {({ field }) => {
            check<number>(field.state.value);
            return null;
          }}
        </Item>;
      }
      return null;
    }}
  </List>;
  <List name="order.rows" rowKey="code">
    {({ add }) => {
      add({ code: "B" });
      return null;
    }}
  </List>;
  return null;
}

const formSchema = z.object({ rows: z.array(rowSchema), token: z.boolean() });
const schemaDefaults: z.infer<typeof formSchema> = { rows: [], token: false };
export function SchemaConsumer() {
  const form = useForm({ defaultValues: schemaDefaults, validators: { onSubmit: formSchema } });
  const { TenonFormList: List } = useTenonFormFields(form);
  <List
    name="rows"
    rowKey="id"
    validators={{
      onChange: ({ value, fieldApi }) => {
        check<Row[]>(value);
        check<boolean>(fieldApi.form.state.values.token);
        return undefined;
      },
    }}
  >
    {({ add }) => {
      add({ description: "", amount: null });
      return null;
    }}
  </List>;
  return null;
}

type NativeOptionalId = DeepValue<Model, `items[${number}].id`>;
declare const optionalId: NativeOptionalId;
export function NativeOptionalIdConsumer() {
  check<string | number | null | undefined>(optionalId);
  // @ts-expect-error native optional ID model retains its absence
  check<string>(optionalId);
}

it("retains the exact first-layer object-array name set", () => {
  expectTypeOf<ListFieldName<Model>>().toEqualTypeOf<ExpectedNames>();
  expectTypeOf<ListFieldName<unknown>>().toEqualTypeOf<never>();
  expectTypeOf<ListFieldName<{ rows: ReturnType<typeof JSON.parse>[] }>>().toEqualTypeOf<never>();
});
