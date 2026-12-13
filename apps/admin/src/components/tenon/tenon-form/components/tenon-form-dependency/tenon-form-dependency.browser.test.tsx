import { useForm } from "@tanstack/react-form";
import { StrictMode, useEffect } from "react";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import type {
  TenonFormDependencyTiming,
  TenonFormDependencyValues,
} from "../../types/tenon-form-dependency.types.ts";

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
let setAmount: (amount: number) => void;
let setOther: (value: string) => void;
let timedSetAmount: (value: number) => void;
let readFieldCount: () => number;
let boundMember: unknown;
let setDescription: (description: string) => void;
let setCountry: (country: string) => void;
const publications: Pick<TenonFormDependencyValues<Model>, "items[*].amount">[] = [];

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

it("publishes selected native writes without registering a field or adding a DOM wrapper", async () => {
  const screen = await render(<Harness />);
  expect(screen.container.children).toHaveLength(1);
  expect(screen.container.firstElementChild?.tagName).toBe("OUTPUT");
  const initial = publications.at(-1);
  setDescription("Changed");
  // A rerender runs the callback with the current snapshot, so a new snapshot would show here.
  await screen.rerender(<Harness />);
  expect(publications.at(-1)).toBe(initial);
  setAmount(25);
  await expect.poll(() => screen.container.textContent).toBe("25");
  expect(publications.at(-1)).not.toBe(initial);
});

it("renders and updates a root-array projection through the actual bound member", async () => {
  const screen = await render(<RootArrayHarness />);
  expect(screen.container.textContent).toBe("[10]");
  setAmount(25);
  await expect.poll(() => screen.container.textContent).toBe("[25]");
});

it("retains an equal projected list when another selected exact value publishes", async () => {
  await render(<Harness />);
  const initialSnapshot = publications.at(-1);
  expect(initialSnapshot).toBeDefined();
  const initialProjection = initialSnapshot?.["items[*].amount"];
  setCountry("SG");
  await expect.poll(() => publications.at(-1)).not.toBe(initialSnapshot);
  expect(publications.at(-1)?.["items[*].amount"]).toBe(initialProjection);
  setAmount(25);
  await expect.poll(() => publications.at(-1)?.["items[*].amount"]).not.toBe(initialProjection);
});

// The dependency publishes through useSyncExternalStore, which React commits in a microtask, so an
// async clock step has already rendered whatever its timers published.
it("keeps equivalent inline names, immediately replaces real configuration and retires pending work", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const screen = await render(<TimingHarness timing={{ debounceMs: 100 }} />);
  const text = () => screen.container.textContent;
  const member = boundMember;
  expect(readFieldCount()).toBe(0);
  timedSetAmount(45);
  await vi.advanceTimersByTimeAsync(60);
  await screen.rerender(<TimingHarness timing={{ debounceMs: 100 }} />);
  expect(boundMember).toBe(member);
  expect(text()).toBe('{"items[*].amount":[10,null,null,null]}');
  await vi.advanceTimersByTimeAsync(40);
  expect(text()).toBe('{"items[*].amount":[45,null,null,null]}');
  timedSetAmount(99);
  await screen.rerender(<TimingHarness timing={{ throttleMs: 250 }} alternate />);
  expect(text()).toBe('{"other":"Unrelated"}');
  await vi.runAllTimersAsync();
  expect(text()).toBe('{"other":"Unrelated"}');
  setOther("Leading");
  // Rendering again without moving the clock shows only what published without a timer.
  await screen.rerender(<TimingHarness timing={{ throttleMs: 250 }} alternate />);
  expect(text()).toBe('{"other":"Leading"}');
  setOther("Pending");
  await screen.rerender(<TimingHarness timing={{ debounceMs: 0 }} alternate />);
  expect(text()).toBe('{"other":"Pending"}');
  setOther("Realtime");
  await screen.rerender(<TimingHarness timing={{ debounceMs: 0 }} alternate />);
  expect(text()).toBe('{"other":"Realtime"}');
});

it("immediately switches form instances and cancels their retired pending publication", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const screen = await render(<TimingHarness timing={{ debounceMs: 100 }} alternate />);
  const text = () => screen.container.textContent;
  setOther("Old pending");
  await screen.rerender(<TimingHarness timing={{ debounceMs: 100 }} alternate replacement />);
  expect(text()).toBe('{"other":"Replacement"}');
  await vi.runAllTimersAsync();
  expect(text()).toBe('{"other":"Replacement"}');
  setOther("New pending");
  await screen.rerender(<TimingHarness timing={{ debounceMs: 250 }} alternate replacement />);
  expect(text()).toBe('{"other":"New pending"}');
});

it.each([{ debounceMs: 100 }, { throttleMs: 100 }])(
  "cancels %o on StrictMode cleanup and unmount without flushing a delayed value",
  async (timing) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const screen = await render(
      <StrictMode>
        <TimingHarness timing={timing} alternate />
      </StrictMode>,
    );
    setOther("Latest");
    await vi.advanceTimersByTimeAsync(100);
    expect(screen.container.textContent).toBe('{"other":"Latest"}');
    setOther("Never published");
    // TanStack Form's devtools throttle may hold a timer of its own, depending on real elapsed time,
    // so count only that unmount cancels the member's one.
    const scheduled = vi.getTimerCount();
    await screen.unmount();
    expect(vi.getTimerCount()).toBe(scheduled - 1);
    await vi.runAllTimersAsync();
    expect(screen.container.textContent).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  },
);

afterEach(() => {
  vi.useRealTimers();
  publications.length = 0;
});
