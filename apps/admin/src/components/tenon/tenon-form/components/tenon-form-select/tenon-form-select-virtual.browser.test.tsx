import { useForm } from "@tanstack/react-form";
import { queryOptions } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  activeText,
  assignment,
  AssignmentHarness,
  chipTexts,
  closeMenu,
  combobox,
  createPageReads,
  createRoleReads,
  i18n,
  input,
  LEVELS,
  listbox,
  listEndStatusText,
  LONG_PAGE,
  markTexts,
  mount,
  openMenu,
  option,
  optionTexts,
  readOnlyTexts,
  resetSelectHarness,
  scrollList,
  TAGS,
} from "#test/select-form.tsx";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type {
  TenonFormSelectOption,
  TenonFormSelectRenderOptionContext,
  TenonFormSelectSourceParameters,
} from "../../types/tenon-form-fields.types.ts";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";

afterEach(resetSelectHarness);

// A long static list, numbered so each row's text names its position.
const ZONES = Array.from({ length: 120 }, (_, index) => ({
  value: `zone-${index}`,
  label: `Zone ${index}`,
}));
type Schedule = { zone: string | null; zones: string[] };
const SCHEDULE_DEFAULTS: Schedule = { zone: null, zones: [] };
let readSchedule: () => Schedule;
let setZoneVirtual: (virtual: boolean | undefined) => void;
// A single field whose own `virtual` the test can change, and a multiple field that inherits the
// Form and Provider declarations.
function ScheduleHarness({
  providerVirtual,
  formVirtual,
  zoneVirtual,
  zones = ZONES,
}: {
  providerVirtual?: boolean;
  formVirtual?: boolean;
  zoneVirtual?: boolean;
  zones?: readonly TenonFormSelectOption<string>[];
}) {
  const form = useForm({ defaultValues: SCHEDULE_DEFAULTS });
  const [virtual, setVirtual] = useState(zoneVirtual);
  useEffect(() => {
    readSchedule = () => form.state.values;
    setZoneVirtual = setVirtual;
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonFormConfigProvider select={{ virtual: providerVirtual }}>
      <TenonForm form={form} select={{ virtual: formVirtual }}>
        <TenonFormSelect name="zone" label="Zone" options={zones} virtual={virtual} />
        <TenonFormSelect name="zones" label="Zones" multiple options={zones} />
      </TenonForm>
    </TenonFormConfigProvider>
  );
}
// A virtual list renders only the rows near view, each marked with its index.
function rendersVirtualRows() {
  const rows = page.getByRole("option").elements();
  return rows.length > 0 && rows.every((row) => row.hasAttribute("data-index"));
}

it("renders a window of a long virtual list, measures rows, marks the search and keeps the highlighted row rendered", async () => {
  // The first row's label takes two lines.
  const zones = ZONES.map((zone, index) =>
    index === 0
      ? {
          ...zone,
          label: (
            <span>
              Zone 0<br />
              North
            </span>
          ),
          textValue: "Zone 0",
        }
      : zone,
  );
  await mount(<ScheduleHarness zoneVirtual zones={zones} />);
  await openMenu("Zone");
  await expect.poll(rendersVirtualRows).toBe(true);
  expect(optionTexts().length).toBeLessThan(ZONES.length / 4);
  await expect
    .element(option("Zone 0 North"))
    .toHaveAttribute("aria-setsize", String(ZONES.length));
  // The measured two-line row pushes the next one below it.
  await expect
    .poll(() => {
      const [first, second] = page
        .getByRole("option")
        .elements()
        .map((row) => row.getBoundingClientRect());
      return (second?.top ?? 0) - (first?.bottom ?? 0);
    })
    .toBeGreaterThanOrEqual(0);
  await userEvent.keyboard("{ArrowDown}".repeat(40));
  await expect.poll(() => activeText("Zone")).toBe("Zone 39");
  await expect.poll(() => optionTexts().includes("Zone 0North")).toBe(false);
  expect(listbox().scrollTop).toBeGreaterThan(0);
  expect(optionTexts().length).toBeLessThan(ZONES.length / 4);
  // Scrolled away by the wheel, the highlighted row stays rendered for Enter.
  await scrollList(0);
  await expect.poll(() => optionTexts().includes("Zone 0North")).toBe(true);
  expect(activeText("Zone")).toBe("Zone 39");
  // A new search starts again at the first row, which it highlights and marks.
  await scrollList(600);
  await userEvent.fill(combobox("Zone"), "Zone 11");
  await expect.poll(() => optionTexts().slice(0, 2)).toStrictEqual(["Zone 11", "Zone 110"]);
  await expect.poll(() => listbox().scrollTop).toBe(0);
  await expect.poll(() => activeText("Zone")).toBe("Zone 11");
  expect(rendersVirtualRows()).toBe(true);
  expect(
    page
      .getByRole("option")
      .elements()
      .slice(0, 2)
      .map((row) => markTexts(row)),
  ).toStrictEqual([["Zone 11"], ["Zone 11"]]);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readSchedule().zone).toBe("zone-11");
  await expect.element(combobox("Zone")).toHaveAttribute("aria-expanded", "false");
});

it("renders and highlights a virtual list's first enabled match beyond its first window", async () => {
  // The first 40 zones are disabled, so a search matching every zone highlights Zone 40.
  const zones = ZONES.map((zone, index) => ({ ...zone, disabled: index < 40 }));
  await mount(<ScheduleHarness zoneVirtual zones={zones} />);
  await openMenu("Zone");
  await expect.poll(rendersVirtualRows).toBe(true);
  expect(optionTexts()).not.toContain("Zone 40");
  await userEvent.fill(combobox("Zone"), "zone");
  await expect.poll(() => activeText("Zone")).toBe("Zone 40");
  expect(optionTexts().length).toBeLessThan(ZONES.length / 4);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readSchedule().zone).toBe("zone-40");
});

it("keeps a virtual list at the top after a search that briefly matched nothing", async () => {
  await mount(<ScheduleHarness zoneVirtual />);
  await openMenu("Zone");
  await expect.poll(rendersVirtualRows).toBe(true);
  await scrollList(600);
  await expect.poll(() => optionTexts().includes("Zone 0")).toBe(false);
  await userEvent.fill(combobox("Zone"), "zz");
  await expect.poll(optionTexts).toHaveLength(0);
  await userEvent.fill(combobox("Zone"), "");
  await expect.poll(() => optionTexts().slice(0, 2)).toStrictEqual(["Zone 0", "Zone 1"]);
  expect(listbox().scrollTop).toBe(0);
});

it("wraps to the far end of a virtual list and chooses several far rows in a multiple field", async () => {
  await mount(<ScheduleHarness formVirtual />);
  await openMenu("Zones");
  await expect.poll(rendersVirtualRows).toBe(true);
  // Arrow keys wrap from the first row to the last, which renders for the highlight.
  await userEvent.keyboard("{ArrowDown}{ArrowUp}{ArrowUp}");
  await expect.poll(() => activeText("Zones")).toBe("Zone 119");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readSchedule().zones).toStrictEqual(["zone-119"]);
  await userEvent.keyboard("{ArrowUp}");
  await expect.poll(() => activeText("Zones")).toBe("Zone 118");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readSchedule().zones).toStrictEqual(["zone-119", "zone-118"]);
  expect(chipTexts()).toStrictEqual(["Zone 119", "Zone 118"]);
  await expect.element(combobox("Zones")).toHaveAttribute("aria-expanded", "true");
});

it("takes a field's virtual over the Form's from the menu's next opening", async () => {
  async function rendersVirtually(label: string) {
    await openMenu(label);
    await expect.poll(optionTexts).not.toHaveLength(0);
    const isVirtual = rendersVirtualRows();
    await closeMenu(label);
    return isVirtual;
  }
  await mount(<ScheduleHarness providerVirtual formVirtual={false} zoneVirtual />);
  expect(await rendersVirtually("Zones")).toBe(false);
  expect(await rendersVirtually("Zone")).toBe(true);
  // An open menu keeps its rows when the declaration changes; the next opening takes it.
  await openMenu("Zone");
  setZoneVirtual(false);
  await expect.poll(rendersVirtualRows).toBe(true);
  await closeMenu("Zone");
  expect(await rendersVirtually("Zone")).toBe(false);
});

it("pages a virtual async list near its end and keeps the Retry row last and reachable", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} virtual />);
  await openMenu("Reviewers");
  const firstPage = LONG_PAGE.slice(0, 10);
  pages.answer(firstPage, 2);
  await expect.poll(rendersVirtualRows).toBe(true);
  // Ten 36px rows and the padding leave 116px to scroll; nothing loads until 48px remain.
  await scrollList(30);
  expect(pages.pages()).toStrictEqual([1]);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.loadingOptions"));
  pages.fail();
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsFailed"));
  await expect.poll(() => optionTexts().at(-1)).toBe(i18n.t("form.retry"));
  // Arrow keys reach the Retry row after the last option; Enter reads the failed page again.
  await scrollList(0);
  await userEvent.keyboard("{ArrowDown}".repeat(firstPage.length + 1));
  await expect.poll(() => activeText("Reviewers")).toBe(i18n.t("form.retry"));
  await userEvent.keyboard("{Enter}");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 2]);
  expect(assignment.read().reviewerIds).toStrictEqual([]);
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "true");
  pages.answer(["Role 10", "Role 11"], null);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.endOfOptions"));
  expect(optionTexts()).not.toContain(i18n.t("form.retry"));
  await scrollList("end");
  await userEvent.click(option("Role 11"));
  await expect.poll(() => assignment.read().reviewerIds).toStrictEqual(["r-role 11"]);
});

type Basket = { fruit: string | null; fruits: string[] };
const BASKET_DEFAULTS: Basket = { fruit: null, fruits: [] };
const FRUITS = [
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "mango", label: <em>Mango</em>, textValue: "Mango" },
  // Lowercasing "İ" adds a combining dot, so positions in the lowercased text would shift.
  { value: "istanbul", label: "İstanbul" },
];
let readBasket: () => Basket;
// A single and a multiple static field over the same string and rich labels; the single one takes
// an optional row renderer.
function BasketHarness({
  initial = BASKET_DEFAULTS,
  readOnly,
  renderOption,
}: {
  initial?: Basket;
  readOnly?: boolean;
  renderOption?: (
    option: TenonFormSelectOption<string>,
    context: TenonFormSelectRenderOptionContext,
  ) => ReactNode;
}) {
  const form = useForm({ defaultValues: initial });
  useEffect(() => {
    readBasket = () => form.state.values;
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormSelect name="fruit" label="Fruit" options={FRUITS} renderOption={renderOption} />
      <TenonFormSelect name="fruits" label="Fruits" multiple options={FRUITS} />
    </TenonForm>
  );
}

it("marks the static search in string rows only, never in tags, the input text or read-only display", async () => {
  const { unmount } = await mount(<BasketHarness />);
  await openMenu("Fruits");
  expect(markTexts()).toStrictEqual([]);
  await userEvent.fill(combobox("Fruits"), "AN");
  await expect.poll(optionTexts).toStrictEqual(["Banana", "Mango", "İstanbul"]);
  // A string label keeps its own letters in each mark; a rich label without renderOption renders
  // as given.
  expect(markTexts(option("Banana").element())).toStrictEqual(["an", "an"]);
  expect(markTexts(option("Mango").element())).toStrictEqual([]);
  expect(option("Mango").element().querySelector("em")?.textContent).toBe("Mango");
  await userEvent.click(option("Banana"));
  // The multiple menu stays open on the same search: its rows keep their marks, the tag has none.
  await expect.poll(chipTexts).toStrictEqual(["Banana"]);
  await expect.element(combobox("Fruits")).toHaveAttribute("aria-expanded", "true");
  expect(markTexts(option("Banana").element())).toStrictEqual(["an", "an"]);
  expect(markTexts(input("Fruits").closest(".tenon-form-select") ?? undefined)).toStrictEqual([]);
  // Clearing the search removes every mark.
  await userEvent.fill(combobox("Fruits"), "");
  await expect.poll(optionTexts).toHaveLength(FRUITS.length);
  expect(markTexts()).toStrictEqual([]);
  await closeMenu("Fruits");
  await openMenu("Fruit");
  await userEvent.fill(combobox("Fruit"), "ban");
  await userEvent.click(option("Banana"));
  await expect.element(combobox("Fruit")).toHaveValue("Banana");
  expect(markTexts(input("Fruit").closest(".tenon-form-select") ?? undefined)).toStrictEqual([]);
  await unmount();
  await mount(
    <BasketHarness readOnly initial={{ fruit: "banana", fruits: ["banana", "mango"] }} />,
  );
  expect(readOnlyTexts()).toStrictEqual(["Banana", "BananaMango"]);
  expect(markTexts()).toStrictEqual([]);
});

it("marks the search an async list's rows answer, never text still waiting to settle", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  roles.answer();
  await expect.poll(optionTexts).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  expect(markTexts()).toStrictEqual([]);
  // While typing waits to settle the old rows are gone, so nothing is marked for the new text.
  await userEvent.fill(combobox("Role"), "au");
  await expect.poll(optionTexts).toHaveLength(0);
  expect(markTexts()).toStrictEqual([]);
  await expect.poll(roles.searches).toStrictEqual(["", "au"]);
  roles.answer();
  await expect.poll(() => markTexts(option("Auditor").query() ?? undefined)).toStrictEqual(["Au"]);
  // Spaces around the typed text keep the settled search, its rows and their marks.
  await userEvent.fill(combobox("Role"), " au ");
  expect(optionTexts()).toStrictEqual(["Auditor"]);
  expect(markTexts(option("Auditor").element())).toStrictEqual(["Au"]);
  // A longer search hides the marked rows until its own rows arrive, marked for it.
  await userEvent.fill(combobox("Role"), "aud");
  await expect.poll(() => markTexts()).toStrictEqual([]);
  await expect.poll(roles.searches).toStrictEqual(["", "au", "aud"]);
  roles.answer();
  await expect.poll(() => markTexts(option("Auditor").query() ?? undefined)).toStrictEqual(["Aud"]);
});

it("lets renderOption render a row's content with the trimmed search and the same highlight", async () => {
  const searches: string[] = [];
  await mount(
    <BasketHarness
      renderOption={(option, { search, highlight }) => {
        searches.push(search);
        const text = typeof option.label === "string" ? option.label : (option.textValue ?? "");
        return (
          <span data-fruit-row="">
            {highlight(text)} <small>{highlight(option.value)}</small>
          </span>
        );
      }}
    />,
  );
  await openMenu("Fruit");
  expect(new Set(searches)).toStrictEqual(new Set([""]));
  expect(markTexts()).toStrictEqual([]);
  await userEvent.fill(combobox("Fruit"), "  AN ");
  await expect.poll(() => searches.at(-1)).toBe("AN");
  // Every label kind goes through the renderer, rich ones included, and highlight follows the
  // automatic rule, including no marks where lowercasing changes a text's length.
  await expect
    .poll(optionTexts)
    .toStrictEqual(["Banana banana", "Mango mango", "İstanbul istanbul"]);
  expect(markTexts(option("Banana banana").element())).toStrictEqual(["an", "an", "an", "an"]);
  expect(markTexts(option("Mango mango").element())).toStrictEqual(["an", "an"]);
  expect(markTexts(option("İstanbul istanbul").element())).toStrictEqual(["an"]);
  // Tenon keeps the row element and its selection; the input shows the option text.
  const row = option("Mango mango").element();
  expect(row.getAttribute("data-slot")).toBe("combobox-item");
  expect(row.querySelector("[data-fruit-row]")).not.toBeNull();
  await userEvent.click(row);
  await expect.poll(() => readBasket().fruit).toBe("mango");
  await expect.element(combobox("Fruit")).toHaveValue("Mango");
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  await openMenu("Fruit");
  await expect.element(option("Mango mango")).toHaveAttribute("aria-selected", "true");
});

it("hands renderOption the fields an option adds, which the row shows with the same marks", async () => {
  function OriginHarness() {
    const form = useForm({ defaultValues: BASKET_DEFAULTS });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormSelect
          name="fruit"
          label="Fruit"
          options={[
            { value: "banana", label: "Banana", origin: "Ecuador" },
            { value: "cherry", label: "Cherry", origin: "Turkey" },
          ]}
          renderOption={(option, { highlight }) => (
            <span>
              {highlight(option.label)} <small>{highlight(option.origin)}</small>
            </span>
          )}
        />
      </TenonForm>
    );
  }
  await mount(<OriginHarness />);
  await openMenu("Fruit");
  expect(optionTexts()).toStrictEqual(["Banana Ecuador", "Cherry Turkey"]);
  // The search filters by the label; the added field shows in the row and takes the same marks.
  await userEvent.fill(combobox("Fruit"), "a");
  await expect.poll(optionTexts).toStrictEqual(["Banana Ecuador"]);
  const origin = option("Banana Ecuador").element().querySelector("small");
  expect(origin?.textContent).toBe("Ecuador");
  expect(origin && markTexts(origin)).toStrictEqual(["a"]);
  expect(markTexts(option("Banana Ecuador").element())).toStrictEqual(["a", "a", "a", "a"]);
});

type Shapes = {
  status: "open" | "closed";
  level: 0 | 1 | 2;
  nullableLevel: 0 | 1 | null;
  tags: string[];
  pair: [string, string];
  address: { city: string };
};
const SHAPES: Shapes = {
  status: "open",
  level: 0,
  nullableLevel: null,
  tags: [],
  pair: ["a", "b"],
  address: { city: "Sydney" },
};

it("rejects invalid options, blank option text and illegal counts as configuration errors", async () => {
  function Invalid({ scene }: { scene: "duplicate" | "blank" | "count" }) {
    const form = useForm({ defaultValues: SHAPES });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        {scene === "duplicate" && (
          <TenonFormSelect
            name="status"
            label="Status"
            options={[
              { value: "open", label: "Open" },
              { value: "open", label: "Also open" },
            ]}
          />
        )}
        {scene === "blank" && (
          <TenonFormSelect
            name="status"
            label="Status"
            options={[{ value: "open", label: <b>Open</b>, textValue: " " }]}
          />
        )}
        {scene === "count" && (
          <TenonFormSelect name="tags" label="Tags" multiple options={TAGS} maxTagCount={-1} />
        )}
      </TenonForm>
    );
  }
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(mount(<Invalid scene="duplicate" />)).rejects.toThrow("repeat the value");
  await expect(mount(<Invalid scene="blank" />)).rejects.toThrow("nonblank");
  await expect(mount(<Invalid scene="count" />)).rejects.toThrow(RangeError);
});

it("types names, option values and added fields, the data owner, the mode and the control slot from the model", async () => {
  let typeCases: ReactNode;
  // Each invalid element exists only for the compiler; none of them renders.
  function TypeCases() {
    const form = useForm({ defaultValues: SHAPES });
    const { TenonFormSelect } = useTenonFormFields(form);
    const source = {
      getQueryOptions: ({ search, pageParam }: TenonFormSelectSourceParameters<number>) =>
        queryOptions({
          queryKey: ["select-type-cases", search, pageParam],
          queryFn: () => Promise.resolve(["open" as const]),
        }),
      transform: (values: "open"[]) => ({
        options: values.map((value) => ({ value, label: value })),
        nextPageParam: null,
      }),
    };
    const widenedSource = {
      ...source,
      transform: (values: string[]) => ({
        options: values.map((value) => ({ value, label: value })),
        nextPageParam: null,
      }),
    };
    const widenedSwatchSource = {
      ...source,
      transform: (values: string[]) => ({
        options: values.map((value) => ({ value, label: value, swatch: `#${value}` })),
        nextPageParam: null,
      }),
    };
    // A predeclared object escapes excess-property checks, so owned keys are typed never.
    const ownedValue = { value: "open" as const };
    const cases = (
      <>
        {/* @ts-expect-error -- An object leaf is not a Select name. */}
        <TenonFormSelect name="address" label="Address" options={[]} />
        {/* @ts-expect-error -- A tuple cannot take a selection of any length. */}
        <TenonFormSelect name="pair" label="Pair" multiple options={[]} />
        {/* @ts-expect-error -- The path is outside the model. */}
        <TenonFormSelect name="missing" label="Missing" options={[]} />
        <TenonFormSelect
          name="status"
          label="Status"
          // @ts-expect-error -- "archived" is not one of the field's values.
          options={[{ value: "archived", label: "Archived" }]}
        />
        <TenonFormSelect
          name="level"
          label="Level"
          // @ts-expect-error -- A number field takes number options, never their text.
          options={[{ value: "1", label: "One" }]}
        />
        <TenonFormSelect
          name="status"
          label="Status"
          // @ts-expect-error -- A rich label needs its own text.
          options={[{ value: "open", label: <b>Open</b> }]}
        />
        {/* @ts-expect-error -- A source's option values must be the field's values too. */}
        <TenonFormSelect name="status" label="Status" source={widenedSource} />
        {/* @ts-expect-error -- Options and a source are exclusive. */}
        <TenonFormSelect name="status" label="Status" options={[]} source={source} />
        {/* @ts-expect-error -- multiple needs an array leaf. */}
        <TenonFormSelect name="status" label="Status" multiple options={[]} />
        {/* @ts-expect-error -- An array leaf needs multiple. */}
        <TenonFormSelect name="tags" label="Tags" options={[]} />
        {/* @ts-expect-error -- A field whose model has no null cannot clear. */}
        <TenonFormSelect name="status" label="Status" allowClear options={[]} />
        {/* @ts-expect-error -- Tag counts belong to multiple fields. */}
        <TenonFormSelect name="status" label="Status" maxTagCount={2} options={[]} />
        <TenonFormSelect
          name="status"
          label="Status"
          options={[]}
          // @ts-expect-error -- Tenon owns the value.
          slotProps={{ control: ownedValue }}
        />
        <TenonFormSelect
          name="tags"
          label="Tags"
          multiple
          options={[]}
          // @ts-expect-error -- Tenon owns filtering.
          slotProps={{ control: { filter: null } }}
        />
        <TenonFormSelect
          name="status"
          label="Status"
          options={[]}
          // @ts-expect-error -- Tenon owns virtualization; the field takes `virtual`.
          slotProps={{ control: { virtualized: true } }}
        />
        <TenonFormSelect
          name="status"
          label="Status"
          options={[]}
          // @ts-expect-error -- A typed search highlights its first row through hover.
          slotProps={{ control: { highlightItemOnHover: false } }}
        />
        <TenonFormSelect name="status" label="Status" source={source} />
        <TenonFormSelect name="nullableLevel" label="Level" allowClear options={[]} />
        <TenonFormSelect
          name="status"
          label="Status"
          options={[]}
          slotProps={{
            control: {
              autoHighlight: true,
              onValueChange: (value) =>
                expectTypeOf(value).toEqualTypeOf<"open" | "closed" | null>(),
            },
          }}
        />
        <TenonFormSelect
          name="tags"
          label="Tags"
          multiple
          options={[]}
          slotProps={{
            control: { onValueChange: (value) => expectTypeOf(value).toEqualTypeOf<string[]>() },
          }}
        />
        <TenonFormSelect
          name="level"
          label="Level"
          options={LEVELS}
          renderOption={(option, { search, highlight }) => {
            expectTypeOf(option.value).toEqualTypeOf<0 | 1 | 2>();
            expectTypeOf(search).toEqualTypeOf<string>();
            return highlight(search);
          }}
        />
        <TenonFormSelect
          name="tags"
          label="Tags"
          multiple
          source={widenedSource}
          renderOption={(option) => expectTypeOf(option.value).toEqualTypeOf<string>()}
        />
        <TenonFormSelect
          name="status"
          label="Status"
          options={[]}
          // @ts-expect-error -- A renderer for other option values cannot render this field's rows.
          renderOption={(option: TenonFormSelectOption<number>) => option.value}
        />
        {/* Inline values stay literal, so a literal-union field's options can add fields, which
            renderOption reads with their literal types. */}
        <TenonFormSelect
          name="status"
          label="Status"
          options={[
            { value: "open", label: "Open", hint: "Takes replies" },
            { value: "closed", label: "Closed", hint: "Read only" },
          ]}
          renderOption={(option) => {
            expectTypeOf(option.value).toEqualTypeOf<"open" | "closed">();
            expectTypeOf(option.hint).toEqualTypeOf<"Takes replies" | "Read only">();
            // @ts-expect-error -- The options add no such field.
            return option.owner;
          }}
        />
        <TenonFormSelect
          name="tags"
          label="Tags"
          multiple
          source={{
            getQueryOptions: ({ search, pageParam }: TenonFormSelectSourceParameters<number>) =>
              queryOptions({
                queryKey: ["select-type-cases", "swatches", search, pageParam],
                queryFn: () => Promise.resolve(["red"]),
              }),
            transform: (tags) => ({
              options: tags.map((tag) => ({ value: tag, label: tag, swatch: `#${tag}` })),
              nextPageParam: null,
            }),
          }}
          renderOption={(option) => {
            expectTypeOf(option.value).toEqualTypeOf<string>();
            expectTypeOf(option.swatch).toEqualTypeOf<string>();
            // @ts-expect-error -- The transform adds no such field.
            return option.owner;
          }}
        />
        <TenonFormSelect
          name="status"
          label="Status"
          // @ts-expect-error -- Added fields leave the value typed: "archived" is not a field value.
          options={[{ value: "archived", label: "Archived", hint: "Gone" }]}
        />
        {/* @ts-expect-error -- A source's added fields leave its values typed too. */}
        <TenonFormSelect name="status" label="Status" source={widenedSwatchSource} />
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
