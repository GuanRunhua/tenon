import { useForm } from "@tanstack/react-form";
import { expect, expectTypeOf, it } from "vite-plus/test";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import type { TenonFormDependencyValues } from "../../types/tenon-form-dependency.types.ts";
import { createTenonFormDependency } from "./tenon-form-dependency.tsx";
import { readDependencySelection } from "./utils/dependency-selection.util.ts";

type Model = {
  address: { country: string } | null;
  items: ({ amount?: number | null; description: string; tags: string[] } | null | undefined)[];
  invoice?: { items: { amount: number }[] | null } | null;
  groups: { items: { amount: number }[] }[];
  other: string;
};
const DEFAULTS: Model = {
  address: { country: "AU" },
  items: [
    { amount: 10, description: "One", tags: [] },
    null,
    undefined,
    { description: "Missing", tags: [] },
  ],
  invoice: null,
  groups: [{ items: [{ amount: 4 }] }],
  other: "Unrelated",
};

// Inline defaults must infer safely without a named model or an annotation at the call site.
function InlineTypeBoundary() {
  const root = useForm({ defaultValues: [{ amount: 10, tags: ["a"] }] });
  const { TenonFormDependency: RootDependency } = useTenonFormFields(root);
  // @ts-expect-error inline inference still rejects missing leaves
  const missing = <RootDependency names={["[*].missing"]}>{() => null}</RootDependency>;
  // @ts-expect-error one wildcard per path, including an inline root model
  const multiple = <RootDependency names={["[*].tags[*]"]}>{() => null}</RootDependency>;
  // @ts-expect-error native array indexes use brackets
  const dotted = <RootDependency names={["0.amount"]}>{() => null}</RootDependency>;
  const conflicting = { debounceMs: 20, throttleMs: 30 };
  const timing = (
    // @ts-expect-error timing modes are exclusive even through a spread
    <RootDependency names={["[*].amount"]} {...conflicting}>
      {() => null}
    </RootDependency>
  );
  const nullable = useForm({
    defaultValues: [{ amount: 10, tags: ["a"] }, null, undefined, { tags: ["b"] }],
  });
  const { TenonFormDependency: NullableDependency } = useTenonFormFields(nullable);
  const nullableSelection = (
    <NullableDependency names={["[*]", "[*].amount", "[*].tags", "[*].tags[0]", "[99].amount"]}>
      {(values) => {
        expectTypeOf(values["[*]"]).toEqualTypeOf<typeof nullable.state.values>();
        expectTypeOf(values["[*].amount"]).toEqualTypeOf<(number | null | undefined)[]>();
        expectTypeOf(values["[*].tags"]).toEqualTypeOf<(string[] | null | undefined)[]>();
        expectTypeOf(values["[*].tags[0]"]).toEqualTypeOf<(string | null | undefined)[]>();
        expectTypeOf(values["[99].amount"]).toEqualTypeOf<number | null | undefined>();
        return null;
      }}
    </NullableDependency>
  );
  const nested = useForm({ defaultValues: { items: [{ amount: 10 }], country: "AU" } });
  const { TenonFormDependency: NestedDependency } = useTenonFormFields(nested);
  return (
    <NestedDependency names={["items[*].amount", "items[99].amount", "country"]}>
      {(values) => {
        expectTypeOf(values["items[*].amount"]).toEqualTypeOf<number[]>();
        expectTypeOf(values["items[99].amount"]).toEqualTypeOf<number | undefined>();
        expectTypeOf(values.country).toEqualTypeOf<string>();
        // @ts-expect-error inline selected values do not expose the unselected array
        const _unselected = values.items;
        return (
          <>
            {missing}
            {multiple}
            {dotted}
            {timing}
            {nullableSelection}
          </>
        );
      }}
    </NestedDependency>
  );
}

// Unknown model parameters retain the public generic relationship without a replacement path engine.
function GenericHarness<Model>({
  values,
  names,
}: {
  values: Model;
  names: readonly (keyof TenonFormDependencyValues<Model> & string)[];
}) {
  const form = useForm({ defaultValues: values });
  const { TenonFormDependency } = useTenonFormFields(form);
  return <TenonFormDependency names={names}>{() => null}</TenonFormDependency>;
}

// Compile negative public calls without mounting invalid JSX.
function TypeBoundary() {
  const form = useForm({ defaultValues: DEFAULTS });
  const { TenonFormDependency } = useTenonFormFields(form);
  const object = (
    // @ts-expect-error objects do not support an array wildcard
    <TenonFormDependency names={["address[*].country"]}>{() => null}</TenonFormDependency>
  );
  const multiple = (
    // @ts-expect-error a dependency has at most one wildcard
    <TenonFormDependency names={["groups[*].items[*].amount"]}>{() => null}</TenonFormDependency>
  );
  const missing = (
    // @ts-expect-error leaves must exist in the native model
    <TenonFormDependency names={["items[*].missing"]}>{() => null}</TenonFormDependency>
  );
  // @ts-expect-error native numeric indices use bracket syntax
  const dotted = <TenonFormDependency names={["items.0.amount"]}>{() => null}</TenonFormDependency>;
  const conflicting = { debounceMs: 20, throttleMs: 30 };
  const timing = (
    // @ts-expect-error timing modes remain exclusive through a spread
    <TenonFormDependency names={["other"]} {...conflicting}>
      {() => null}
    </TenonFormDependency>
  );
  const selected = (
    <TenonFormDependency names={["other"]}>
      {(values) => {
        // @ts-expect-error the callback exposes only selected keys
        return values.items;
      }}
    </TenonFormDependency>
  );
  return (
    <>
      {object}
      {multiple}
      {missing}
      {dotted}
      {timing}
      {selected}
      <GenericHarness values={DEFAULTS} names={["other"] as const} />
    </>
  );
}

// Native null ancestors and absent indices retain their exact values and projected positions.
it("reads raw exact references and ordered single-wildcard projections", () => {
  const selection = readDependencySelection(DEFAULTS, [
    "items",
    "items[*].amount",
    "items[*].tags[0]",
    "invoice.items[*].amount",
    "items[99].amount",
  ]);
  expect(selection.items).toBe(DEFAULTS.items);
  expect(selection["items[*].amount"]).toStrictEqual([10, null, undefined, undefined]);
  expect(selection["items[*].tags[0]"]).toStrictEqual([undefined, null, undefined, undefined]);
  expect(selection["invoice.items[*].amount"]).toStrictEqual([]);
  expect(selection).toHaveProperty("items[99].amount", undefined);
  const nullable: Model = { ...DEFAULTS, address: null };
  expect(readDependencySelection(nullable, ["address.country"])).toStrictEqual({
    "address.country": null,
  });
  expect(TypeBoundary).toBeTypeOf("function");
  expect(InlineTypeBoundary).toBeTypeOf("function");
});

it("keeps empty and duplicate names precise, including dense missing array positions", () => {
  expect(readDependencySelection(DEFAULTS, [])).toStrictEqual({});
  expect(Object.keys(readDependencySelection(DEFAULTS, ["other", "other"]))).toStrictEqual([
    "other",
  ]);
  const sparseItems: Model["items"] = [];
  sparseItems.length = 2;
  const sparse: Model = { ...DEFAULTS, items: sparseItems };
  const projection = readDependencySelection(sparse, ["items[*].amount"])["items[*].amount"];
  expect(projection).toStrictEqual([undefined, undefined]);
  expect(Object.hasOwn(projection, 0)).toBe(true);
});

it("rejects invalid timing values before creating a subscription", () => {
  const member = createTenonFormDependency({
    store: { state: { values: { value: 1 } }, subscribe: () => ({ unsubscribe: () => undefined }) },
  });
  for (const milliseconds of [NaN, Infinity, -1]) {
    expect(() =>
      member({ names: ["value"], children: () => null, debounceMs: milliseconds }),
    ).toThrow("finite nonnegative");
  }
  expect(() =>
    member({
      names: ["value"],
      children: () => null,
      // @ts-expect-error JavaScript null is not a valid timing value
      throttleMs: null,
    }),
  ).toThrow("finite nonnegative");
});

it("preserves root-array raw rows, nulls, missing leaves and indexed-tail positions", () => {
  const model: ({ amount?: number | null; tags: string[] } | null | undefined)[] = [
    { amount: 10, tags: ["a"] },
    null,
    undefined,
    { tags: [] },
  ];
  const values = readDependencySelection(model, ["[*]", "[*].amount", "[*].tags[0]"]);
  expect(values["[*]"][0]).toBe(model[0]);
  expect(values["[*]"]).toStrictEqual(model);
  expect(values["[*].amount"]).toStrictEqual([10, null, undefined, undefined]);
  expect(values["[*].tags[0]"]).toStrictEqual(["a", null, undefined, undefined]);
  const arrays = readDependencySelection(model, ["[*].tags"])["[*].tags"];
  expect(arrays).toStrictEqual([["a"], null, undefined, []]);
  expect(arrays[0]).toBe(model[0]?.tags);
  expectTypeOf(values["[*].amount"]).toEqualTypeOf<(number | null | undefined)[]>();
});
