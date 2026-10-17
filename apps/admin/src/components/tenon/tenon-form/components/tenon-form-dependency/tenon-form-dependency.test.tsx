// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import type {
  TenonFormDependencyTiming,
  TenonFormDependencyValues,
} from "../../types/tenon-form-dependency.types.ts";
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
let root: ReturnType<typeof createRoot> | undefined;
let setAmount: (amount: number) => void;
let setOther: (value: string) => void;
let timedSetAmount: (value: number) => void;
let readFieldCount: () => number;
let boundMember: unknown;
let setDescription: (description: string) => void;
let setCountry: (country: string) => void;
const publications: Pick<TenonFormDependencyValues<Model>, "items[*].amount">[] = [];

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

// Exercise JSX inference on the real hook rather than a declared component signature.
function Harness() {
  const form = useForm({ defaultValues: DEFAULTS });
  const { TenonFormDependency } = useTenonFormFields(form);
  useEffect(() => {
    setAmount = (amount) => form.setFieldValue("items[0].amount", amount);
    setDescription = (description) => form.setFieldValue("items[0].description", description);
    setCountry = (country) => form.setFieldValue("address.country", country);
  }, [form]);
  return (
    <TenonFormDependency
      names={[
        "address.country",
        "items[*].amount",
        "invoice.items[*].amount",
        "groups[0].items[*].amount",
        "items[99].amount",
      ]}
    >
      {(values) => {
        expectTypeOf(values["address.country"]).toEqualTypeOf<string | null>();
        expectTypeOf(values["items[*].amount"]).toEqualTypeOf<(number | null | undefined)[]>();
        expectTypeOf(values["invoice.items[*].amount"]).toEqualTypeOf<number[]>();
        expectTypeOf(values["groups[0].items[*].amount"]).toEqualTypeOf<number[]>();
        expectTypeOf(values["items[99].amount"]).toEqualTypeOf<number | null | undefined>();
        publications.push(values);
        return <output>{String(values["items[*].amount"][0])}</output>;
      }}
    </TenonFormDependency>
  );
}

// Root-array models use the actual bound hook and infer whole rows, leaves and indexed tails.
function RootArrayHarness() {
  const form = useForm({ defaultValues: [{ amount: 10, tags: ["a"] }] });
  const { TenonFormDependency } = useTenonFormFields(form);
  useEffect(() => {
    setAmount = (amount) => form.setFieldValue("[0].amount", amount);
  }, [form]);
  return (
    <TenonFormDependency names={["[*]", "[*].amount", "[*].tags[0]", "[99].amount"]}>
      {(values) => {
        expectTypeOf(values["[*]"]).toEqualTypeOf<{ amount: number; tags: string[] }[]>();
        expectTypeOf(values["[*].amount"]).toEqualTypeOf<number[]>();
        expectTypeOf(values["[*].tags[0]"]).toEqualTypeOf<(string | undefined)[]>();
        expectTypeOf(values["[99].amount"]).toEqualTypeOf<number | undefined>();
        // @ts-expect-error an automatically inferred numeric projection is not a string array
        const _wrong: string[] = values["[*].amount"];
        // @ts-expect-error only requested keys are exposed
        const _unselected = values["[*].tags"];
        return <output>{JSON.stringify(values["[*].amount"])}</output>;
      }}
    </TenonFormDependency>
  );
}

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

// Re-render the actual bound component with changed caller configuration and fresh inline names.
function TimingHarness({
  timing = {},
  alternate = false,
  replacement = false,
}: {
  timing?: TenonFormDependencyTiming;
  alternate?: boolean;
  replacement?: boolean;
}) {
  const primary = useForm({ defaultValues: DEFAULTS });
  const secondary = useForm({ defaultValues: { ...DEFAULTS, other: "Replacement" } });
  const form = replacement ? secondary : primary;
  const { TenonFormDependency } = useTenonFormFields(form);
  useEffect(() => {
    boundMember = TenonFormDependency;
    setOther = (value) => form.setFieldValue("other", value);
    timedSetAmount = (value) => form.setFieldValue("items[0].amount", value);
    readFieldCount = () =>
      Object.values(form.fieldInfo).filter(
        (info) => info !== undefined && info.instance !== null && info.instance !== undefined,
      ).length;
  }, [form, TenonFormDependency]);
  const names = alternate ? (["other"] as const) : (["items[*].amount"] as const);
  return (
    <TenonFormDependency names={names} {...timing}>
      {(values) => <output>{JSON.stringify(values)}</output>}
    </TenonFormDependency>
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

it("publishes selected native writes without registering a field or adding a DOM wrapper", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<Harness />));
  expect(container.children).toHaveLength(1);
  expect(container.firstElementChild?.tagName).toBe("OUTPUT");
  const initial = publications.at(-1);
  await act(async () => setDescription("Changed"));
  expect(publications.at(-1)).toBe(initial);
  await act(async () => setAmount(25));
  expect(container.textContent).toBe("25");
  expect(publications.at(-1)).not.toBe(initial);
});

it("renders and updates a root-array projection through the actual bound member", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RootArrayHarness />));
  expect(container.textContent).toBe("[10]");
  await act(async () => setAmount(25));
  expect(container.textContent).toBe("[25]");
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

it("retains an equal projected list when another selected exact value publishes", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<Harness />));
  const initialSnapshot = publications.at(-1);
  expect(initialSnapshot).toBeDefined();
  const initialProjection = initialSnapshot?.["items[*].amount"];
  await act(async () => setCountry("SG"));
  expect(publications.at(-1)).not.toBe(initialSnapshot);
  expect(publications.at(-1)?.["items[*].amount"]).toBe(initialProjection);
  await act(async () => setAmount(25));
  expect(publications.at(-1)?.["items[*].amount"]).not.toBe(initialProjection);
});

it("keeps equivalent inline names, immediately replaces real configuration and retires pending work", async () => {
  vi.useFakeTimers();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<TimingHarness timing={{ debounceMs: 100 }} />));
  const member = boundMember;
  expect(readFieldCount()).toBe(0);
  await act(async () => timedSetAmount(45));
  await act(async () => vi.advanceTimersByTime(60));
  await act(async () => root?.render(<TimingHarness timing={{ debounceMs: 100 }} />));
  expect(boundMember).toBe(member);
  expect(container.textContent).toContain("[10,null,null,null]");
  await act(async () => vi.advanceTimersByTime(40));
  expect(container.textContent).toContain("[45,null,null,null]");
  await act(async () => timedSetAmount(99));
  await act(async () => root?.render(<TimingHarness timing={{ throttleMs: 250 }} alternate />));
  expect(container.textContent).toBe('{"other":"Unrelated"}');
  await act(async () => vi.runAllTimers());
  expect(container.textContent).toBe('{"other":"Unrelated"}');
  await act(async () => setOther("Leading"));
  expect(container.textContent).toBe('{"other":"Leading"}');
  await act(async () => setOther("Pending"));
  await act(async () => root?.render(<TimingHarness timing={{ debounceMs: 0 }} alternate />));
  expect(container.textContent).toBe('{"other":"Pending"}');
  await act(async () => setOther("Realtime"));
  expect(container.textContent).toBe('{"other":"Realtime"}');
});

it("immediately switches form instances and cancels their retired pending publication", async () => {
  vi.useFakeTimers();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<TimingHarness timing={{ debounceMs: 100 }} alternate />));
  await act(async () => setOther("Old pending"));
  await act(async () =>
    root?.render(<TimingHarness timing={{ debounceMs: 100 }} alternate replacement />),
  );
  expect(container.textContent).toBe('{"other":"Replacement"}');
  await act(async () => vi.runAllTimers());
  expect(container.textContent).toBe('{"other":"Replacement"}');
  await act(async () => setOther("New pending"));
  await act(async () =>
    root?.render(<TimingHarness timing={{ debounceMs: 250 }} alternate replacement />),
  );
  expect(container.textContent).toBe('{"other":"New pending"}');
});

it.each([{ debounceMs: 100 }, { throttleMs: 100 }])(
  "cancels %o on StrictMode cleanup and unmount without flushing a delayed value",
  async (timing) => {
    vi.useFakeTimers();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root?.render(
        <StrictMode>
          <TimingHarness timing={timing} alternate />
        </StrictMode>,
      ),
    );
    await act(async () => setOther("Latest"));
    await act(async () => vi.advanceTimersByTime(100));
    expect(container.textContent).toBe('{"other":"Latest"}');
    await act(async () => setOther("Never published"));
    await act(async () => root?.unmount());
    root = undefined;
    await act(async () => vi.runAllTimers());
    expect(container.textContent).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  },
);

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  publications.length = 0;
  document.body.replaceChildren();
});
