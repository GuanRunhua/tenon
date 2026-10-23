// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  queryOptions,
} from "@tanstack/react-query";
import { act, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import {
  afterEach,
  beforeEach,
  expect,
  expectTypeOf,
  it,
  onTestFinished,
  vi,
} from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type {
  TenonFormSelectOption,
  TenonFormSelectRenderOptionContext,
  TenonFormSelectSourceParameters,
} from "../../types/tenon-form-fields.types.ts";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";

type Profile = {
  city: string | null;
  level: 0 | 1 | 2;
  isPublic: boolean | null;
  code: string;
  tags: string[];
};
const DEFAULTS: Profile = { city: null, level: 0, isPublic: false, code: "", tags: [] };
const CITIES = [
  { value: "syd", label: "Sydney" },
  { value: "mel", label: "Melbourne" },
  { value: "bne", label: "Brisbane" },
  { value: "akl", label: "Auckland", disabled: true },
];
const LEVELS = [
  { value: 0, label: "Low" },
  { value: 1, label: "Medium" },
  { value: 2, label: "High" },
] as const;
const VISIBILITY = [
  { value: false, label: "Private" },
  { value: true, label: "Public" },
];
const CODES = [
  { value: "", label: "Unassigned" },
  { value: "a", label: "Alpha" },
];
const TAGS = ["red", "orange", "yellow", "green", "blue", "indigo"].map((tag) => ({
  value: tag,
  label: tag.toUpperCase(),
}));
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
let readValues: () => Profile;
let setCity: (city: string | null) => void;
let setTags: (tags: string[]) => void;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  await i18n.changeLanguage("en");
  vi.unstubAllGlobals();
});

// Mount with the real translation owner and a fresh Query cache instead of mocks.
async function mount(element: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>
      </I18nextProvider>,
    ),
  );
  return queryClient;
}
// Find a field's combobox input through the field label that names it.
function combobox(label: string) {
  for (const element of document.querySelectorAll<HTMLInputElement>('input[role="combobox"]')) {
    const labelId = element.getAttribute("aria-labelledby") ?? "";
    if (document.getElementById(labelId)?.textContent === label) {
      return element;
    }
  }
  throw new Error(`Combobox ${label} missing`);
}
function options() {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}
function optionTexts() {
  return options().map((item) => item.textContent);
}
function option(text: string) {
  const match = options().find((item) => item.textContent === text);
  if (!match) {
    throw new Error(`Option ${text} missing`);
  }
  return match;
}
// Base UI pads a live region's first mutation with a word joiner so it is announced.
function readStatus(region: Element | null | undefined) {
  return region?.textContent?.replaceAll("⁠", "") ?? "";
}
// The menu's first live region, above the rows.
function statusText() {
  return readStatus(document.querySelector('[data-slot="combobox-content"] [role="status"]'));
}
// A field's live region for its selected names, beside the control.
function nameStatusText(input: HTMLInputElement) {
  return readStatus(input.closest(".tenon-form-select")?.querySelector('[role="status"]'));
}
// The menu's last live region, below the scrolling rows, for later pages and the end.
function listEndStatus() {
  return [...document.querySelectorAll('[data-slot="combobox-content"] [role="status"]')].at(-1);
}
function listEndStatusText() {
  return readStatus(listEndStatus());
}
// The menu's live regions: the status above the rows, the Empty part and the status below them.
function menuStatuses() {
  return [...document.querySelectorAll('[data-slot="combobox-content"] [role="status"]')];
}
// How long the Loading inside an element waits before it shows, or null when it holds none. jsdom
// runs no CSS animation, so the reveal's class and delay variable stand for it.
function loadingDelay(element: Element | null | undefined) {
  const loading = element?.querySelector<HTMLElement>(".animate-loading-reveal");
  return loading ? loading.style.getPropertyValue("--loading-delay") : null;
}
// jsdom computes no accessible names: join the names of the elements aria-labelledby points at,
// each its aria-label or else its text, as an element naming itself does; else the aria-label.
function accessibleName(element: Element | null | undefined) {
  const ids = element?.getAttribute("aria-labelledby");
  if (ids) {
    return ids
      .split(" ")
      .map((id) => {
        const part = document.getElementById(id);
        return part?.getAttribute("aria-label") ?? part?.textContent ?? "";
      })
      .join(" ");
  }
  return element?.getAttribute("aria-label") ?? "";
}
function clearButton(name: string) {
  return [...document.querySelectorAll('[data-slot="combobox-clear"]')].find(
    (button) => accessibleName(button) === name,
  );
}
// jsdom has no layout. Give elements a list's geometry, with the rows' full height, the visible
// height and a scroll offset the test moves, so the list's near-end check sees a scrolling list.
function mockListGeometry(scrollHeight: number, clientHeight: number) {
  let scrollTop = 0;
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(() => scrollHeight);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(() => clientHeight);
  vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(() => scrollTop);
  return {
    async scrollTo(top: number) {
      scrollTop = top;
      await act(async () =>
        document.querySelector('[role="listbox"]')?.dispatchEvent(new Event("scroll")),
      );
    },
  };
}
async function press(element: Element, key: string) {
  await act(async () =>
    element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
  );
}
// A pointer press on the input opens its menu, as Base UI listens for mousedown.
async function pressInput(input: HTMLInputElement) {
  await act(async () => {
    input.focus();
    input.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
}
async function openMenu(input: HTMLInputElement) {
  await pressInput(input);
  expect(input.getAttribute("aria-expanded")).toBe("true");
}
// Typed text arrives as a native input event with an input type, as a keyboard produces.
async function type(input: HTMLInputElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}
// Run an action and let Query's and the resolver's follow-up tasks finish.
async function settle(action: () => void) {
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}
async function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Clickable element missing");
  }
  await act(async () => element.click());
}

function StaticHarness({ readOnly }: { readOnly?: boolean }) {
  const form = useForm({ defaultValues: DEFAULTS });
  // Capture the native form's public API for assertions and programmatic writes.
  useEffect(() => {
    readValues = () => form.state.values;
    setCity = (city) => form.setFieldValue("city", city);
    setTags = (tags) => form.setFieldValue("tags", tags);
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormSelect name="city" label="City" options={CITIES} allowClear placeholder="Pick" />
      <TenonFormSelect name="level" label="Level" options={LEVELS} />
      <TenonFormSelect name="isPublic" label="Visibility" options={VISIBILITY} />
      <TenonFormSelect name="code" label="Code" options={CODES} />
      <TenonFormSelect name="tags" label="Tags" multiple options={TAGS} allowClear />
    </TenonForm>
  );
}

it("filters static options by trimmed, case-insensitive text in original order and writes the chosen value", async () => {
  await mount(<StaticHarness />);
  const input = combobox("City");
  expect(input.value).toBe("");
  expect(input.placeholder).toBe("Pick");
  await openMenu(input);
  expect(options().map((item) => item.textContent)).toStrictEqual([
    "Sydney",
    "Melbourne",
    "Brisbane",
    "Auckland",
  ]);
  await type(input, "  BR ");
  expect(options().map((item) => item.textContent)).toStrictEqual(["Brisbane"]);
  await type(input, "e");
  expect(options().map((item) => item.textContent)).toStrictEqual([
    "Sydney",
    "Melbourne",
    "Brisbane",
  ]);
  await type(input, "zz");
  expect(options()).toHaveLength(0);
  expect(statusText()).toBe("");
  expect(document.querySelector('[data-slot="combobox-empty"]')?.textContent).toBe(
    i18n.t("form.noMatchingOptions"),
  );
  await type(input, "mel");
  await click(option("Melbourne"));
  expect(readValues().city).toBe("mel");
  expect(input.getAttribute("aria-expanded")).toBe("false");
  expect(input.value).toBe("Melbourne");
});

it("keeps 0, false and an empty string as real values in display, choice and clear", async () => {
  await mount(<StaticHarness />);
  expect(combobox("Level").value).toBe("Low");
  expect(combobox("Visibility").value).toBe("Private");
  expect(combobox("Code").value).toBe("Unassigned");
  await openMenu(combobox("Level"));
  expect(option("Low").getAttribute("aria-selected")).toBe("true");
  await click(option("High"));
  await openMenu(combobox("Visibility"));
  await click(option("Public"));
  await openMenu(combobox("Code"));
  await click(option("Alpha"));
  expect(readValues()).toStrictEqual({ ...DEFAULTS, level: 2, isPublic: true, code: "a" });
  await openMenu(combobox("Level"));
  await click(option("Low"));
  await openMenu(combobox("Code"));
  await click(option("Unassigned"));
  expect(readValues()).toMatchObject({ level: 0, code: "" });
  // Only a clearable field shows Clear, which writes null.
  expect(document.querySelectorAll('[data-slot="combobox-clear"]')).toHaveLength(0);
  await openMenu(combobox("City"));
  await click(option("Sydney"));
  expect(document.querySelectorAll('[data-slot="combobox-clear"]')).toHaveLength(1);
  const clear = clearButton(`${i18n.t("form.clear")} City`);
  await click(clear);
  expect(readValues().city).toBeNull();
  expect(combobox("City").value).toBe("");
});

type Crew = { city: string | null; team: string | null; tags: string[] };
const CREW: Crew = { city: "syd", team: "core", tags: ["red"] };

it("keeps the chevron beside a set value's Clear and names each Clear after its field", async () => {
  function CrewHarness() {
    const form = useForm({ defaultValues: CREW });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormSelect name="city" label="City" options={CITIES} allowClear />
        <TenonFormSelect
          name="team"
          label={
            <span>
              Team <em>lead</em>
            </span>
          }
          options={[{ value: "core", label: "Core" }]}
          allowClear
        />
        <TenonFormSelect name="tags" label="" multiple options={TAGS} allowClear />
      </TenonForm>
    );
  }
  await mount(<CrewHarness />);
  // Clear comes first and the chevron stays, each with its own name.
  const cityAddon = clearButton(`${i18n.t("form.clear")} City`)?.parentElement;
  const cityButtons = [...(cityAddon?.querySelectorAll("button") ?? [])];
  expect(cityButtons.map((button) => accessibleName(button))).toStrictEqual([
    `${i18n.t("form.clear")} City`,
    "City",
  ]);
  expect(cityButtons[1]?.className).not.toContain("hidden");
  // A rich label keeps its text in the name, and a field without a label falls back.
  expect(clearButton(`${i18n.t("form.clear")} Team lead`)).toBeDefined();
  const unlabelled = clearButton(i18n.t("form.clearSelection"));
  expect(unlabelled?.hasAttribute("aria-labelledby")).toBe(false);
  expect(document.querySelectorAll('[data-slot="combobox-clear"]')).toHaveLength(3);
  // Tab reaches the input and Clear; the chevron, named like the input, serves pointers only.
  const [cityClear, cityChevron] = cityButtons;
  expect(cityClear?.tabIndex).toBe(0);
  expect(cityChevron?.tabIndex).toBe(-1);
  // The multiple Clear is the same Tab stop, button size and Quiet Grey icon as the single one.
  expect(unlabelled instanceof HTMLElement && unlabelled.tabIndex).toBe(0);
  expect(unlabelled?.getAttribute("data-size")).toBe(cityClear?.getAttribute("data-size"));
  expect(unlabelled?.className).toContain("text-muted-foreground");
  expect(cityClear?.closest('[data-slot="input-group-addon"]')?.className).toContain(
    "text-muted-foreground",
  );
});

// The buttons at the end of a field's control, Clear before the chevron: a single field's addon or
// a multiple field's group after its tags.
function endButtons(input: HTMLInputElement) {
  const end = input.parentElement?.querySelector(
    '[data-slot="input-group-addon"], [data-select-actions]',
  );
  return [...(end?.querySelectorAll("button") ?? [])];
}

it("gives a multiple field the single field's chevron after Clear, outside the Tab order", async () => {
  await mount(<StaticHarness />);
  await act(async () => setTags(["red"]));
  const tags = combobox("Tags");
  expect(endButtons(tags).map((button) => accessibleName(button))).toStrictEqual([
    `${i18n.t("form.clear")} Tags`,
    "Tags",
  ]);
  const chevron = endButtons(tags).at(-1);
  const cityChevron = endButtons(combobox("City")).at(-1);
  expect(chevron?.tabIndex).toBe(-1);
  expect(chevron?.className).toBe(cityChevron?.className);
  expect(chevron?.getAttribute("data-size")).toBe(cityChevron?.getAttribute("data-size"));
  // A pointer press opens the menu, which Base UI does a frame after the press moves focus.
  await act(async () => {
    chevron?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  expect(tags.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(tags);
  await press(tags, "Escape");
  // Without a value there is no Clear, and the chevron still ends the box.
  await act(async () => setTags([]));
  expect(endButtons(tags).map((button) => accessibleName(button))).toStrictEqual(["Tags"]);
});

it("never clears on Escape or by deleting the typed text, and a disabled option cannot be chosen", async () => {
  await mount(<StaticHarness />);
  await act(async () => setCity("syd"));
  const input = combobox("City");
  expect(input.value).toBe("Sydney");
  // A closed Escape would clear the selection natively.
  await press(input, "Escape");
  expect(readValues().city).toBe("syd");
  expect(input.value).toBe("Sydney");
  await openMenu(input);
  await type(input, "");
  expect(readValues().city).toBe("syd");
  await click(option("Auckland"));
  expect(readValues().city).toBe("syd");
  await press(input, "Escape");
  expect(input.getAttribute("aria-expanded")).toBe("false");
  await press(input, "Escape");
  expect(readValues().city).toBe("syd");
  const tags = combobox("Tags");
  await act(async () => setTags(["red"]));
  await press(tags, "Escape");
  expect(readValues().tags).toStrictEqual(["red"]);
});

// Press Enter and report whether its default action, the form's implicit submission, was
// prevented; jsdom itself never submits on a dispatched key.
async function pressEnter(element: Element) {
  const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => element.dispatchEvent(event));
  return event.defaultPrevented;
}

it("keeps an open menu's Enter from submitting or closing until it presses a row", async () => {
  await mount(<StaticHarness />);
  const city = combobox("City");
  // Freshly opened, no row is highlighted.
  await openMenu(city);
  expect(await pressEnter(city)).toBe(true);
  expect(city.getAttribute("aria-expanded")).toBe("true");
  // A search that matches nothing.
  await type(city, "zz");
  expect(await pressEnter(city)).toBe(true);
  expect(city.getAttribute("aria-expanded")).toBe("true");
  expect(readValues().city).toBeNull();
  // A highlighted row still takes Enter as its press; typing highlights the first match.
  await type(city, "mel");
  expect(await pressEnter(city)).toBe(true);
  expect(readValues().city).toBe("mel");
  expect(city.getAttribute("aria-expanded")).toBe("false");
  // A closed menu leaves Enter to submit the form, as other inputs do.
  expect(await pressEnter(city)).toBe(false);
  const tags = combobox("Tags");
  await openMenu(tags);
  await type(tags, "zz");
  expect(await pressEnter(tags)).toBe(true);
  expect(tags.getAttribute("aria-expanded")).toBe("true");
  expect(readValues().tags).toStrictEqual([]);
  await press(tags, "Escape");
  expect(await pressEnter(tags)).toBe(false);
});

type Trip = { from: string | null; stops: string[] };
// The first port is disabled, so a search matching it highlights the next row.
const PORTS = [
  { value: "akl", label: "Auckland", disabled: true },
  { value: "adl", label: "Adelaide" },
  { value: "bne", label: "Brisbane" },
  { value: "cbr", label: "Canberra" },
];
let readTrip: () => Trip;
function TripHarness({ initial = { from: null, stops: [] } }: { initial?: Trip }) {
  const form = useForm({ defaultValues: initial });
  useEffect(() => {
    readTrip = () => form.state.values;
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormSelect name="from" label="From" options={PORTS} />
      <TenonFormSelect name="stops" label="Stops" multiple options={PORTS} />
    </TenonForm>
  );
}

it("highlights a typed static search's first enabled row, which Enter picks and the arrow keys leave", async () => {
  await mount(<TripHarness />);
  const from = combobox("From");
  await openMenu(from);
  expect(activeOption(from)).toBeNull();
  // The disabled first match is skipped.
  await type(from, "a");
  expect(optionTexts()).toStrictEqual(["Auckland", "Adelaide", "Brisbane", "Canberra"]);
  expect(activeOption(from)?.textContent).toBe("Adelaide");
  // Each change of the search highlights the first enabled row of its matches, and the arrow keys
  // move on from there.
  await type(from, "an");
  expect(optionTexts()).toStrictEqual(["Auckland", "Brisbane", "Canberra"]);
  expect(activeOption(from)?.textContent).toBe("Brisbane");
  await press(from, "ArrowDown");
  expect(activeOption(from)?.textContent).toBe("Canberra");
  await press(from, "ArrowUp");
  expect(activeOption(from)?.textContent).toBe("Brisbane");
  expect(await pressEnter(from)).toBe(true);
  expect(readTrip().from).toBe("bne");
  expect(from.getAttribute("aria-expanded")).toBe("false");
  // A multiple field picks it too and keeps its menu open on the same search.
  const stops = combobox("Stops");
  await openMenu(stops);
  await type(stops, "an");
  expect(activeOption(stops)?.textContent).toBe("Brisbane");
  expect(await pressEnter(stops)).toBe(true);
  expect(readTrip().stops).toStrictEqual(["bne"]);
  expect(stops.getAttribute("aria-expanded")).toBe("true");
  expect(stops.value).toBe("an");
});

it("highlights nothing for an empty search, so its Enter changes nothing and submits nothing", async () => {
  const initial: Trip = { from: "adl", stops: ["bne"] };
  await mount(<TripHarness initial={initial} />);
  for (const label of ["From", "Stops"]) {
    const input = combobox(label);
    await openMenu(input);
    expect(activeOption(input)).toBeNull();
    expect(await pressEnter(input)).toBe(true);
    expect(input.getAttribute("aria-expanded")).toBe("true");
    await press(input, "Escape");
  }
  // A search of spaces is empty too.
  const from = combobox("From");
  await openMenu(from);
  await type(from, "  ");
  expect(activeOption(from)).toBeNull();
  expect(await pressEnter(from)).toBe(true);
  expect(readTrip()).toStrictEqual(initial);
});

type Palette = { colours: string[]; favourite: string | null };
let readPalette: () => Palette;
// A multiple field with a smaller tag count and a selection limit, plus a single field whose slot
// callbacks record and cancel.
function PaletteHarness({
  initial,
  control,
}: {
  initial: Palette;
  control?: { onValueChange: (value: string | null) => boolean };
}) {
  const form = useForm({ defaultValues: initial });
  useEffect(() => {
    readPalette = () => form.state.values;
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormSelect
        name="colours"
        label="Colours"
        multiple
        options={TAGS}
        maxTagCount={2}
        maxSelectedCount={4}
        allowClear
      />
      <TenonFormSelect
        name="favourite"
        label="Favourite"
        options={TAGS}
        slotProps={{
          control: {
            onValueChange: (value, eventDetails) => {
              if (control && !control.onValueChange(value)) {
                eventDetails.cancel();
              }
            },
          },
        }}
      />
    </TenonForm>
  );
}
// The text each tag shows, without the visually hidden text a loading name adds for screen readers.
function chipTexts() {
  return [...document.querySelectorAll('[data-slot="combobox-chip"]')].map((chip) => {
    const shown = chip.cloneNode(true);
    if (shown instanceof Element) {
      for (const hidden of shown.querySelectorAll(".sr-only")) {
        hidden.remove();
      }
    }
    return shown.textContent;
  });
}
function overflowTrigger() {
  return document.querySelector<HTMLButtonElement>('[data-slot="popover-trigger"]');
}

it("shows maxTagCount tags, folds the rest into +n and removes folded values in model order", async () => {
  await mount(
    <PaletteHarness initial={{ colours: ["red", "blue", "green", "orange"], favourite: null }} />,
  );
  expect(chipTexts()).toStrictEqual(["RED", "BLUE"]);
  const trigger = overflowTrigger();
  expect(trigger?.textContent).toBe("+2");
  // Its name leads with the field label.
  expect(accessibleName(trigger)).toBe(`Colours ${i18n.t("form.moreSelected", { count: 2 })}`);
  // Opening the list never opens the option menu.
  await click(trigger);
  expect(combobox("Colours").getAttribute("aria-expanded")).toBe("false");
  const rows = () =>
    [...document.querySelectorAll('[data-slot="popover-content"] li')].map(
      (row) => row.textContent,
    );
  expect(rows()).toStrictEqual(["GREEN", "ORANGE"]);
  const removeGreen = document.querySelector(
    `[aria-label="${i18n.t("form.removeValue", { name: "GREEN" })}"]`,
  );
  await click(removeGreen);
  expect(readPalette().colours).toStrictEqual(["red", "blue", "orange"]);
  expect(rows()).toStrictEqual(["ORANGE"]);
  expect(overflowTrigger()?.textContent).toBe("+1");
  await click(
    document.querySelector(`[aria-label="${i18n.t("form.removeValue", { name: "ORANGE" })}"]`),
  );
  expect(readPalette().colours).toStrictEqual(["red", "blue"]);
  expect(overflowTrigger()).toBeNull();
  expect(document.activeElement).toBe(combobox("Colours"));
  // A visible tag removes through its own button.
  await click(
    document.querySelector(
      `[data-slot="combobox-chip-remove"][aria-label="${i18n.t("form.removeValue", { name: "RED" })}"]`,
    ),
  );
  expect(readPalette().colours).toStrictEqual(["blue"]);
});

it("keeps a filtered multiple menu open, blocks additions at maxSelectedCount and clears to []", async () => {
  await mount(
    <PaletteHarness
      initial={{ colours: ["red", "blue", "green", "orange", "yellow"], favourite: null }}
    />,
  );
  const input = combobox("Colours");
  await openMenu(input);
  // Above the limit, existing values stay and only selected rows remain available.
  expect(option("INDIGO").hasAttribute("data-disabled")).toBe(true);
  expect(option("RED").hasAttribute("data-disabled")).toBe(false);
  await click(option("INDIGO"));
  expect(readPalette().colours).toHaveLength(5);
  await click(option("RED"));
  await click(option("YELLOW"));
  expect(readPalette().colours).toStrictEqual(["blue", "green", "orange"]);
  await type(input, "in");
  expect(options().map((item) => item.textContent)).toStrictEqual(["INDIGO"]);
  await click(option("INDIGO"));
  expect(readPalette().colours).toStrictEqual(["blue", "green", "orange", "indigo"]);
  expect(input.getAttribute("aria-expanded")).toBe("true");
  expect(input.value).toBe("in");
  await press(input, "Escape");
  expect(input.getAttribute("aria-expanded")).toBe("false");
  // Closing clears the search but keeps the selection, so reopening lists every option.
  expect(input.value).toBe("");
  await openMenu(input);
  expect(options()).toHaveLength(TAGS.length);
  await press(input, "Escape");
  await click(clearButton(`${i18n.t("form.clear")} Colours`));
  expect(readPalette().colours).toStrictEqual([]);
});

it("runs the slot's change first and keeps the model when it cancels", async () => {
  const calls: (string | null)[] = [];
  let isAllowed = false;
  await mount(
    <PaletteHarness
      initial={{ colours: [], favourite: null }}
      control={{
        onValueChange: (value) => {
          calls.push(value);
          return isAllowed;
        },
      }}
    />,
  );
  const input = combobox("Favourite");
  await openMenu(input);
  await click(option("GREEN"));
  expect(calls).toStrictEqual(["green"]);
  expect(readPalette().favourite).toBeNull();
  isAllowed = true;
  await openMenu(input);
  await click(option("GREEN"));
  expect(calls).toStrictEqual(["green", "green"]);
  expect(readPalette().favourite).toBe("green");
});

type Ticket = {
  status: "open" | "closed";
  owner?: string;
  labels: string[];
  team: string | null;
};
// Pick-only, read-only and disabled scenes over one model.
function TicketHarness({
  initial,
  readOnly,
  disabled,
  renderOwner,
}: {
  initial: Ticket;
  readOnly?: boolean;
  disabled?: boolean;
  renderOwner?: (value: string | undefined) => ReactNode;
}) {
  const form = useForm({ defaultValues: initial });
  useEffect(() => {
    readTicket = () => form.state.values;
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly} disabled={disabled}>
      <TenonFormSelect
        name="status"
        label="Status"
        showSearch={false}
        options={[
          { value: "open", label: "Open" },
          { value: "closed", label: <strong>Closed</strong>, textValue: "Closed" },
        ]}
      />
      <TenonFormSelect
        name="owner"
        label="Owner"
        options={[{ value: "sam", label: "Sam" }]}
        renderReadOnly={renderOwner ? ({ value }) => renderOwner(value) : undefined}
      />
      <TenonFormSelect name="labels" label="Labels" multiple options={TAGS} />
      <TenonFormSelect name="team" label="Team" options={[{ value: "core", label: "Core" }]} />
    </TenonForm>
  );
}
let readTicket: () => Ticket;
// The text each read-only region shows, without its names' live region.
function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map((region) => {
    const shown = region.cloneNode(true);
    if (shown instanceof Element) {
      shown.querySelector('[role="status"]')?.remove();
    }
    return shown.textContent;
  });
}

it("turns search off for a pick-only field while keyboard browsing still selects", async () => {
  await mount(<TicketHarness initial={{ status: "open", labels: [], team: null }} />);
  const input = combobox("Status");
  expect(input.readOnly).toBe(true);
  expect(input.value).toBe("Open");
  await openMenu(input);
  await type(input, "zzz");
  expect(options().map((item) => item.textContent)).toStrictEqual(["Open", "Closed"]);
  // Arrow keys move from the selected row to the next one.
  await press(input, "ArrowDown");
  expect(input.getAttribute("aria-activedescendant")).toBe(option("Closed").id);
  await press(input, "Enter");
  expect(readTicket().status).toBe("closed");
  // A rich label shows its text in the single input.
  expect(input.value).toBe("Closed");
  // A declared undefined stays absent until the user chooses.
  expect(readTicket()).not.toHaveProperty("owner");
});

// Tab moves focus into the input without a press; jsdom has no Tab navigation, so focus() stands
// for it.
async function focusByKeyboard(input: HTMLInputElement) {
  await act(async () => input.focus());
}
// A mouse press on the input. The browser focuses an unfocused input as mousedown's default action
// and then places the caret where the press lands, or selects the text a drag covers, before
// mouseup and click; jsdom runs no default action, so the press applies them as `selection`.
async function pressInputText(input: HTMLInputElement, selection: [number, number]) {
  await act(async () => {
    input.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    if (input.dispatchEvent(mouseDown)) {
      input.focus();
      input.setSelectionRange(...selection);
    }
    input.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    input.click();
  });
}
// A typed key replaces the input's selected text, or inserts at the caret, as a keyboard does.
async function typeOverSelection(input: HTMLInputElement, text: string) {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  await type(input, `${input.value.slice(0, start)}${text}${input.value.slice(end)}`);
}
function selectionOf(input: HTMLInputElement) {
  return [input.selectionStart, input.selectionEnd];
}

it("selects a searchable single field's text on keyboard focus, so typing searches from the start", async () => {
  await mount(<TripHarness initial={{ from: "adl", stops: [] }} />);
  const from = combobox("From");
  await focusByKeyboard(from);
  expect(selectionOf(from)).toStrictEqual([0, "Adelaide".length]);
  expect(from.value).toBe("Adelaide");
  expect(readTrip().from).toBe("adl");
  // Typing replaces the label and searches only the typed text, whose first enabled match is
  // highlighted and marked; Enter picks it.
  await typeOverSelection(from, "b");
  expect(from.value).toBe("b");
  expect(optionTexts()).toStrictEqual(["Brisbane", "Canberra"]);
  expect(activeOption(from)?.textContent).toBe("Brisbane");
  expect(markTexts(option("Brisbane"))).toStrictEqual(["B", "b"]);
  expect(await pressEnter(from)).toBe(true);
  expect(readTrip().from).toBe("bne");
  expect(from.value).toBe("Brisbane");
  // Coming back from another window is no new focus: the input stayed the page's focused element,
  // so the caret stays where it was.
  from.setSelectionRange(3, 3);
  await act(async () => {
    from.dispatchEvent(new FocusEvent("blur"));
    from.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    from.dispatchEvent(new FocusEvent("focus"));
    from.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  });
  expect(selectionOf(from)).toStrictEqual([3, 3]);
});

it("selects a single field's text at the press that focuses it, and later presses and arrow keys edit as usual", async () => {
  await mount(<TripHarness initial={{ from: "adl", stops: [] }} />);
  const from = combobox("From");
  // The press opens the menu, and once it clicks the whole text replaces the caret it placed.
  await pressInputText(from, [3, 3]);
  expect(from.getAttribute("aria-expanded")).toBe("true");
  expect(selectionOf(from)).toStrictEqual([0, "Adelaide".length]);
  expect(readTrip().from).toBe("adl");
  // Deleting the selected text edits the search, never the value, and closing without a choice
  // shows the label again.
  await typeOverSelection(from, "");
  expect(from.value).toBe("");
  expect(readTrip().from).toBe("adl");
  await press(from, "Escape");
  expect(from.getAttribute("aria-expanded")).toBe("false");
  expect(from.value).toBe("Adelaide");
  // A later press on the focused input keeps the caret where it lands.
  await pressInputText(from, [5, 5]);
  expect(from.getAttribute("aria-expanded")).toBe("true");
  expect(selectionOf(from)).toStrictEqual([5, 5]);
  // The arrow keys keep their native caret movement, which collapses a selection.
  for (const key of ["ArrowLeft", "ArrowRight"]) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    await act(async () => from.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
  }
  // After focus leaves, a press that drags over part of the text keeps that selection.
  await act(async () => from.blur());
  await pressInputText(from, [2, 5]);
  expect(selectionOf(from)).toStrictEqual([2, 5]);
  expect(readTrip().from).toBe("adl");
});

it("leaves the text of multiple and pick-only fields unselected on focus", async () => {
  const select = vi.spyOn(HTMLInputElement.prototype, "select");
  await mount(<TicketHarness initial={{ status: "open", labels: ["red"], team: null }} />);
  const status = combobox("Status");
  await focusByKeyboard(status);
  expect(status.selectionStart).toBe(status.selectionEnd);
  await act(async () => status.blur());
  await pressInputText(status, [2, 2]);
  expect(selectionOf(status)).toStrictEqual([2, 2]);
  const labels = combobox("Labels");
  await focusByKeyboard(labels);
  await act(async () => labels.blur());
  await pressInputText(labels, [0, 0]);
  expect(select).not.toHaveBeenCalled();
  expect(readTicket()).toMatchObject({ status: "open", labels: ["red"] });
});

it("shows labels, tags with an inspect-only +n and the muted dash when read-only", async () => {
  await mount(
    <TicketHarness
      readOnly
      initial={{ status: "closed", labels: ["red", "blue", "green", "orange"], team: null }}
    />,
  );
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual(["Closed", empty, "REDBLUEGREEN+1", empty]);
  expect(document.querySelector(".tenon-form-read-only strong")?.textContent).toBe("Closed");
  expect(accessibleName(overflowTrigger())).toBe(
    `Labels ${i18n.t("form.moreSelected", { count: 1 })}`,
  );
  await click(overflowTrigger());
  expect(
    [...document.querySelectorAll('[data-slot="popover-content"] li')].map(
      (row) => row.textContent,
    ),
  ).toStrictEqual(["ORANGE"]);
  expect(document.querySelectorAll('[data-slot="popover-content"] button')).toHaveLength(0);
  await act(async () => root?.unmount());
  await i18n.changeLanguage("zh-CN");
  await mount(
    <TicketHarness
      readOnly
      initial={{ status: "open", owner: "sam", labels: [], team: null }}
      renderOwner={(value) => `负责人：${value ?? "无"}`}
    />,
  );
  expect(readOnlyTexts()).toStrictEqual([
    "Open",
    "负责人：sam",
    `—${i18n.t("form.emptyValue")}`,
    `—${i18n.t("form.emptyValue")}`,
  ]);
});

it("disables editing, removal and the +n list", async () => {
  await mount(
    <TicketHarness
      disabled
      initial={{ status: "open", labels: ["red", "blue", "green", "orange"], team: null }}
    />,
  );
  expect(combobox("Status").disabled).toBe(true);
  expect(combobox("Labels").disabled).toBe(true);
  expect(overflowTrigger()?.disabled).toBe(true);
  await click(overflowTrigger());
  expect(document.querySelector('[data-slot="popover-content"]')).toBeNull();
  await pressInput(combobox("Labels"));
  expect(combobox("Labels").getAttribute("aria-expanded")).toBe("false");
  expect(options()).toHaveLength(0);
  expect(readTicket().labels).toHaveLength(4);
});

it("hides Clear and tag removal while disabled, as read-only display does", async () => {
  const initial: Profile = { ...DEFAULTS, city: "syd", tags: ["red", "blue"] };
  function ClearableHarness({ disabled }: { disabled: boolean }) {
    const form = useForm({ defaultValues: initial });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form} disabled={disabled}>
        <TenonFormSelect name="city" label="City" options={CITIES} allowClear />
        <TenonFormSelect name="tags" label="Tags" multiple options={TAGS} allowClear />
      </TenonForm>
    );
  }
  const removers = () => document.querySelectorAll('[data-slot="combobox-chip-remove"]');
  const clears = () => document.querySelectorAll('[data-slot="combobox-clear"]');
  // Each field keeps its chevron, disabled with the field.
  const chevronsDisabled = () =>
    ["City", "Tags"].map((label) => endButtons(combobox(label)).at(-1)?.disabled);
  await mount(<ClearableHarness disabled={false} />);
  expect(clears()).toHaveLength(2);
  expect(removers()).toHaveLength(2);
  expect(chevronsDisabled()).toStrictEqual([false, false]);
  await act(async () => root?.unmount());
  await mount(<ClearableHarness disabled />);
  expect(clears()).toHaveLength(0);
  expect(removers()).toHaveLength(0);
  expect(chevronsDisabled()).toStrictEqual([true, true]);
  expect(chipTexts()).toStrictEqual(["RED", "BLUE"]);
  expect(combobox("City").value).toBe("Sydney");
});

type Assignment = { roleId: string | null; reviewerIds: string[]; note: string };
// A missing next page number ends the list.
type RolePage = {
  items: { id: string; name: string }[];
  next?: number | null;
  truncated?: boolean;
};
const ROLES = [
  { id: "r-admin", name: "Administrator" },
  { id: "r-editor", name: "Editor" },
  { id: "r-auditor", name: "Auditor" },
];
let readAssignment: () => Assignment;
let setNote: (note: string) => void;
let setReviewers: (ids: string[]) => void;
// A page the test settles by hand, recording each search the source read.
function createRoleReads() {
  const reads: {
    search: string;
    resolve: (page: RolePage) => void;
    reject: (error: Error) => void;
  }[] = [];
  return {
    reads,
    read: (search: string) =>
      new Promise<RolePage>((resolve, reject) => {
        reads.push({ search, resolve, reject });
      }),
    searches: () => reads.map((read) => read.search),
    // Settle the latest read with the roles matching its search; Query notifies observers on a
    // later task, so the update waits for it.
    async answer(index = reads.length - 1) {
      const read = reads[index];
      if (!read) {
        throw new Error("No pending read");
      }
      await settle(() =>
        read.resolve({
          items: ROLES.filter((role) =>
            role.name.toLowerCase().includes(read.search.toLowerCase()),
          ),
        }),
      );
    },
    async fail(index = reads.length - 1) {
      await settle(() => reads[index]?.reject(new Error("offline")));
    },
  };
}
// The source is rebuilt inline on every render, as a page usually writes it, and numbers its pages
// from 1.
function AssignmentHarness({
  read,
  initial = { roleId: null, reviewerIds: [], note: "" },
  resolveNames,
  readOnly,
  enabled,
  virtual,
}: {
  read: (search: string, page: number) => Promise<RolePage>;
  initial?: Assignment;
  resolveNames?: (ids: string[]) => Promise<{ value: string; label: string }[]>;
  readOnly?: boolean;
  enabled?: boolean | (() => boolean);
  virtual?: boolean;
}) {
  const form = useForm({ defaultValues: initial });
  useEffect(() => {
    readAssignment = () => form.state.values;
    setNote = (note) => form.setFieldValue("note", note);
    setReviewers = (ids) => form.setFieldValue("reviewerIds", ids);
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  const source = {
    getQueryOptions: ({ search, pageParam }: TenonFormSelectSourceParameters<number>) =>
      queryOptions({
        queryKey: ["select-test-roles", search, pageParam ?? 1],
        queryFn: () => read(search, pageParam ?? 1),
        // The module APIs keep the previous page while the next loads; Select must not show it.
        placeholderData: keepPreviousData,
        enabled,
      }),
    transform: (page: RolePage) => ({
      options: page.items.map((role) => ({ value: role.id, label: role.name })),
      nextPageParam: page.next ?? null,
      isTruncated: page.truncated,
    }),
  };
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormSelect name="roleId" label="Role" source={source} allowClear virtual={virtual} />
      <TenonFormSelect
        name="reviewerIds"
        label="Reviewers"
        multiple
        source={source}
        selectedOptions={resolveNames}
        virtual={virtual}
      />
      <form.Field name="note">{() => null}</form.Field>
    </TenonForm>
  );
}
function spinner() {
  return document.querySelector('[data-slot="combobox-content"] [role="status"] svg');
}

it("shows a terminal refine-search hint without requesting a fake next page", async () => {
  const read = vi.fn<(search: string, page: number) => Promise<RolePage>>(async () => ({
    items: ROLES,
    truncated: true,
  }));
  await mount(<AssignmentHarness read={read} />);
  const input = combobox("Role");
  await openMenu(input);
  await vi.waitFor(() => expect(options()).toHaveLength(3));
  expect(listEndStatusText()).toBe("More results available. Refine your search.");
  expect(listEndStatusText()).not.toBe(i18n.t("form.endOfOptions"));
  await act(async () => i18n.changeLanguage("zh-CN"));
  expect(listEndStatusText()).toBe("还有更多结果，请细化搜索条件。");
  await pressEnter(input);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0]).toStrictEqual(["", 1]);
});

it("reads the first page when the menu first opens and returns to it after closing", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  expect(roles.reads).toHaveLength(0);
  const input = combobox("Role");
  await openMenu(input);
  expect(roles.searches()).toStrictEqual([""]);
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(spinner()).not.toBeNull();
  expect(options()).toHaveLength(0);
  // Enter while the first page loads neither submits the form nor closes the menu.
  expect(await pressEnter(input)).toBe(true);
  expect(input.getAttribute("aria-expanded")).toBe("true");
  await roles.answer();
  expect(options().map((item) => item.textContent)).toStrictEqual([
    "Administrator",
    "Editor",
    "Auditor",
  ]);
  expect(statusText()).toBe("");
  // Re-rendering with a rebuilt inline source keeps the same observer and reads nothing new.
  await act(async () => setNote("rerender"));
  expect(roles.reads).toHaveLength(1);
  await type(input, "edi");
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "edi"]));
  await roles.answer();
  await click(option("Editor"));
  expect(readAssignment().roleId).toBe("r-editor");
  expect(input.getAttribute("aria-expanded")).toBe("false");
  // The chosen name outlives its search page. Reopening shows the cached unsearched page at once;
  // whether it reads again is the source's freshness policy, here Query's default stale time.
  expect(input.value).toBe("Editor");
  await openMenu(input);
  expect(options().map((item) => item.textContent)).toStrictEqual([
    "Administrator",
    "Editor",
    "Auditor",
  ]);
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "edi", ""]));
});

it("waits for typing to pause, hides old rows at once and never shows placeholder rows", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  const input = combobox("Reviewers");
  await openMenu(input);
  await roles.answer();
  expect(options()).toHaveLength(3);
  await type(input, "a");
  await type(input, "au");
  // Typing shows text without a spinner and no rows from the earlier search.
  expect(options()).toHaveLength(0);
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(spinner()).toBeNull();
  expect(roles.searches()).toStrictEqual([""]);
  // Enter while the search waits for typing to pause keeps the menu and submits nothing.
  expect(await pressEnter(input)).toBe(true);
  expect(input.getAttribute("aria-expanded")).toBe("true");
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "au"]));
  // The request shows a spinner; keepPreviousData's rows from "" never become current.
  expect(spinner()).not.toBeNull();
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(options()).toHaveLength(0);
  await roles.answer();
  expect(options().map((item) => item.textContent)).toStrictEqual(["Auditor"]);
  // An answer for an older search never replaces the current rows.
  await type(input, "ad");
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "au", "ad"]));
  await type(input, "zz");
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "au", "ad", "zz"]));
  await roles.answer(2);
  expect(options()).toHaveLength(0);
  expect(statusText()).toBe(i18n.t("form.searching"));
  await roles.answer();
  expect(document.querySelector('[data-slot="combobox-empty"]')?.textContent).toBe(
    i18n.t("form.noMatchingOptions"),
  );
});

it("starts an async search 300ms after the last keystroke", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  const input = combobox("Role");
  await openMenu(input);
  vi.useFakeTimers();
  try {
    await type(input, "a");
    await act(async () => vi.advanceTimersByTime(200));
    // Each keystroke restarts the wait.
    await type(input, "ad");
    await act(async () => vi.advanceTimersByTime(299));
    expect(roles.searches()).toStrictEqual([""]);
    await act(async () => vi.advanceTimersByTime(1));
    expect(roles.searches()).toStrictEqual(["", "ad"]);
  } finally {
    vi.useRealTimers();
  }
});

it("offers a failed first page's Retry as a list row that arrow keys reach and Enter presses", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  const input = combobox("Role");
  await openMenu(input);
  await roles.fail();
  expect(statusText()).toBe(i18n.t("form.optionsFailed"));
  // A list failure is not a successful empty result.
  expect(document.querySelector('[data-slot="combobox-empty"]')?.textContent).toBe("");
  expect(optionTexts()).toStrictEqual([i18n.t("form.retry")]);
  await press(input, "ArrowDown");
  expect(input.getAttribute("aria-activedescendant")).toBe(option(i18n.t("form.retry")).id);
  await settle(() =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(roles.searches()).toStrictEqual(["", ""]);
  // Pressing Retry writes nothing and keeps the menu open while the row gives way to progress.
  expect(readAssignment().roleId).toBeNull();
  expect(input.getAttribute("aria-expanded")).toBe("true");
  expect(input.value).toBe("");
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(options()).toHaveLength(0);
  await roles.answer();
  expect(options()).toHaveLength(3);
});

it("reveals the unsearched first page's loading after Loading's delay, and a Retry's or typed search's at once", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  const input = combobox("Role");
  await openMenu(input);
  // The first page loads on its own: its row keeps its place but stays hidden for 300ms, and the
  // menu's live region above the rows is the only one that holds its text.
  const [blockStart] = menuStatuses();
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(loadingDelay(blockStart)).toBe("300ms");
  expect(blockStart?.querySelector("svg")).not.toBeNull();
  expect(menuStatuses()).toHaveLength(3);
  // Progress after a Retry press shows at once.
  await roles.fail();
  expect(loadingDelay(blockStart)).toBeNull();
  await settle(() => option(i18n.t("form.retry")).click());
  expect(roles.searches()).toStrictEqual(["", ""]);
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(loadingDelay(blockStart)).toBe("0ms");
  expect(menuStatuses()).toHaveLength(3);
  await roles.answer();
  expect(loadingDelay(blockStart)).toBeNull();
  // A typed search shows "Searching…" while typing pauses, then its request's spinner at once.
  await type(input, "edi");
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(loadingDelay(blockStart)).toBeNull();
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "", "edi"]));
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(loadingDelay(blockStart)).toBe("0ms");
  await roles.answer();
  expect(optionTexts()).toStrictEqual(["Editor"]);
});

it("highlights an async search's first row only once the rows of its settled search arrive", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  const input = combobox("Role");
  await openMenu(input);
  await roles.answer();
  expect(options()).toHaveLength(3);
  expect(activeOption(input)).toBeNull();
  // Neither the wait for typing to pause nor the request highlights a row.
  await type(input, "ad");
  expect(activeOption(input)).toBeNull();
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "ad"]));
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(activeOption(input)).toBeNull();
  await roles.answer();
  expect(activeOption(input)?.textContent).toBe("Administrator");
  expect(await pressEnter(input)).toBe(true);
  expect(readAssignment().roleId).toBe("r-admin");
  expect(input.getAttribute("aria-expanded")).toBe("false");
  // A failed search offers only its Retry row, which is never highlighted for it.
  await openMenu(input);
  await type(input, "edi");
  await vi.waitFor(() => expect(roles.searches().at(-1)).toBe("edi"));
  await roles.fail();
  expect(optionTexts()).toStrictEqual([i18n.t("form.retry")]);
  expect(activeOption(input)).toBeNull();
  expect(await pressEnter(input)).toBe(true);
  expect(roles.searches().at(-1)).toBe("edi");
  expect(roles.reads.filter((read) => read.search === "edi")).toHaveLength(1);
});

it("highlights a settled async search again when its text is typed away and back before the wait ends", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  const input = combobox("Role");
  await openMenu(input);
  await roles.answer();
  await type(input, "i");
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "i"]));
  await roles.answer();
  expect(activeOption(input)?.textContent).toBe("Administrator");
  await press(input, "ArrowDown");
  expect(activeOption(input)?.textContent).toBe("Editor");
  // The edit hides the rows while it waits; typing back returns the settled rows at once, and
  // their first row is highlighted again rather than left without a highlight.
  await type(input, "ix");
  expect(options()).toHaveLength(0);
  await type(input, "i");
  expect(optionTexts()).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  expect(activeOption(input)?.textContent).toBe("Administrator");
  expect(roles.searches()).toStrictEqual(["", "i"]);
});

it("highlights the first row of a search typed into a closed field, which opens its menu", async () => {
  await mount(<TripHarness />);
  const from = combobox("From");
  await act(async () => from.focus());
  expect(from.getAttribute("aria-expanded")).toBe("false");
  await type(from, "an");
  expect(from.getAttribute("aria-expanded")).toBe("true");
  expect(activeOption(from)?.textContent).toBe("Brisbane");
});

it("reads a source only while its menu is open and its own enabled allows it", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} enabled={false} />);
  await openMenu(combobox("Role"));
  await settle(() => undefined);
  expect(roles.reads).toHaveLength(0);
  expect(statusText()).toBe(i18n.t("form.optionsNotLoaded"));
  expect(spinner()).toBeNull();
  expect(options()).toHaveLength(0);
  expect(document.querySelector('[data-slot="combobox-empty"]')?.textContent).toBe("");
  await act(async () => root?.unmount());
  // TanStack's function form passes through unchanged.
  const disabledCache = await mount(<AssignmentHarness read={roles.read} enabled={() => false} />);
  await openMenu(combobox("Reviewers"));
  await settle(() => undefined);
  expect(roles.reads).toHaveLength(0);
  expect(statusText()).toBe(i18n.t("form.optionsNotLoaded"));
  expect(spinner()).toBeNull();
  await settle(() =>
    disabledCache.setQueryData(["select-test-roles", "", 1], {
      items: [{ id: "cached", name: "Cached" }],
      next: null,
    }),
  );
  expect(optionTexts()).toStrictEqual(["Cached"]);
  expect(statusText()).not.toContain(i18n.t("form.optionsNotLoaded"));
  await settle(() =>
    disabledCache.setQueryData(["select-test-roles", "", 1], { items: [], next: null }),
  );
  expect(document.querySelector('[data-slot="combobox-empty"]')?.textContent).toBe(
    i18n.t("form.noMatchingOptions"),
  );
  await act(async () => root?.unmount());
  await mount(<AssignmentHarness read={roles.read} enabled={() => true} />);
  expect(roles.reads).toHaveLength(0);
  await openMenu(combobox("Reviewers"));
  expect(roles.searches()).toStrictEqual([""]);
});

it("shows no later-page progress for an unenabled source whose cached first page continues", async () => {
  const roles = createRoleReads();
  const cache = await mount(<AssignmentHarness read={roles.read} enabled={false} />);
  await settle(() =>
    cache.setQueryData(["select-test-roles", "", 1], {
      items: [{ id: "cached", name: "Cached" }],
      next: 2,
    }),
  );
  // jsdom lays nothing out, so the short list asks for the next page, which cannot start.
  await openMenu(combobox("Role"));
  await settle(() => undefined);
  expect(roles.reads).toHaveLength(0);
  expect(optionTexts()).toStrictEqual(["Cached"]);
  expect(listEndStatusText()).toBe("");
  expect(listEndStatus()?.querySelector("svg")).toBeNull();
});

// Pages the test settles by hand, recording the page number each read asked for. Role IDs come
// from the names, so a name repeated on another page is the same value.
function createPageReads() {
  const reads: {
    page: number;
    resolve: (page: RolePage) => void;
    reject: (error: Error) => void;
  }[] = [];
  return {
    read: (_search: string, page: number) =>
      new Promise<RolePage>((resolve, reject) => {
        reads.push({ page, resolve, reject });
      }),
    pages: () => reads.map((read) => read.page),
    async answer(names: string[], next: number | null, truncated = false) {
      const read = reads.at(-1);
      if (!read) {
        throw new Error("No pending read");
      }
      await settle(() =>
        read.resolve({
          items: names.map((name) => ({ id: `r-${name.toLowerCase()}`, name })),
          next,
          truncated,
        }),
      );
    },
    async fail() {
      await settle(() => reads.at(-1)?.reject(new Error("offline")));
    },
  };
}

it("leaves out async rows without text instead of failing", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu(combobox("Role"));
  await pages.answer(["Admin", "  ", "Editor"], null);
  expect(optionTexts()).toStrictEqual(["Admin", "Editor"]);
});

it("loads the next page near the list's end and keeps every loaded page, each value once", async () => {
  const pages = createPageReads();
  const geometry = mockListGeometry(400, 200);
  await mount(<AssignmentHarness read={pages.read} />);
  const input = combobox("Reviewers");
  await openMenu(input);
  await pages.answer(["Admin", "Editor", "Auditor"], 2, true);
  expect(optionTexts()).toStrictEqual(["Admin", "Editor", "Auditor"]);
  expect(listEndStatusText()).toBe("");
  // Far from the end, scrolling reads nothing; within reach of it, the next page loads once.
  await geometry.scrollTo(100);
  expect(pages.pages()).toStrictEqual([1]);
  await geometry.scrollTo(160);
  await geometry.scrollTo(200);
  expect(pages.pages()).toStrictEqual([1, 2]);
  expect(listEndStatusText()).toBe(i18n.t("form.loadingOptions"));
  expect(listEndStatus()?.querySelector("svg")).not.toBeNull();
  // Loaded rows stay selectable while it loads.
  await click(option("Editor"));
  expect(readAssignment().reviewerIds).toStrictEqual(["r-editor"]);
  await pages.answer(["Auditor", "Owner"], null);
  // A value repeated on a later page keeps its first position, and the end shows below the rows.
  expect(optionTexts()).toStrictEqual(["Admin", "Editor", "Auditor", "Owner"]);
  expect(listEndStatusText()).toBe(i18n.t("form.endOfOptions"));
  expect(listEndStatus()?.querySelector("svg")).toBeNull();
  await geometry.scrollTo(200);
  expect(pages.pages()).toStrictEqual([1, 2]);
});

it("keeps loading while rows do not fill the list, and when arrow keys reach the last option", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  const input = combobox("Role");
  await openMenu(input);
  // jsdom lays nothing out, so the first page leaves the list without a scrollbar.
  await pages.answer(["Admin"], 2);
  expect(pages.pages()).toStrictEqual([1, 2]);
  mockListGeometry(400, 200);
  await pages.answer(["Editor", "Auditor"], 3);
  expect(optionTexts()).toStrictEqual(["Admin", "Editor", "Auditor"]);
  expect(pages.pages()).toStrictEqual([1, 2]);
  await press(input, "ArrowDown");
  await press(input, "ArrowDown");
  expect(pages.pages()).toStrictEqual([1, 2]);
  await press(input, "ArrowDown");
  expect(input.getAttribute("aria-activedescendant")).toBe(option("Auditor").id);
  expect(pages.pages()).toStrictEqual([1, 2, 3]);
});

it("keeps rows selectable when a later page fails and retries only that page from its row", async () => {
  const pages = createPageReads();
  const geometry = mockListGeometry(400, 200);
  await mount(<AssignmentHarness read={pages.read} />);
  const input = combobox("Reviewers");
  await openMenu(input);
  await pages.answer(["Admin", "Editor"], 2);
  await geometry.scrollTo(200);
  await pages.fail();
  expect(listEndStatusText()).toBe(i18n.t("form.optionsFailed"));
  expect(optionTexts()).toStrictEqual(["Admin", "Editor", i18n.t("form.retry")]);
  // Scrolling never retries on its own.
  await geometry.scrollTo(200);
  expect(pages.pages()).toStrictEqual([1, 2]);
  await click(option("Admin"));
  expect(readAssignment().reviewerIds).toStrictEqual(["r-admin"]);
  // Retry reads the failed page alone, adds no tag and keeps the menu open.
  await settle(() => option(i18n.t("form.retry")).click());
  expect(pages.pages()).toStrictEqual([1, 2, 2]);
  expect(readAssignment().reviewerIds).toStrictEqual(["r-admin"]);
  expect(chipTexts()).toStrictEqual(["Admin"]);
  expect(input.getAttribute("aria-expanded")).toBe("true");
  expect(listEndStatusText()).toBe(i18n.t("form.loadingOptions"));
  await pages.answer(["Owner"], null);
  expect(optionTexts()).toStrictEqual(["Admin", "Editor", "Owner"]);
  expect(listEndStatusText()).toBe(i18n.t("form.endOfOptions"));
});

it("reveals a later page's loading after Loading's delay, and a Retry's at once", async () => {
  const pages = createPageReads();
  const geometry = mockListGeometry(400, 200);
  await mount(<AssignmentHarness read={pages.read} />);
  const input = combobox("Reviewers");
  await openMenu(input);
  await pages.answer(["Admin", "Editor"], 2);
  await geometry.scrollTo(200);
  expect(pages.pages()).toStrictEqual([1, 2]);
  // The next page loads on its own: its footer row stays hidden for 300ms in the live region below
  // the rows.
  expect(listEndStatusText()).toBe(i18n.t("form.loadingOptions"));
  expect(loadingDelay(listEndStatus())).toBe("300ms");
  expect(menuStatuses()).toHaveLength(3);
  await pages.fail();
  await settle(() => option(i18n.t("form.retry")).click());
  expect(pages.pages()).toStrictEqual([1, 2, 2]);
  expect(listEndStatusText()).toBe(i18n.t("form.loadingOptions"));
  expect(loadingDelay(listEndStatus())).toBe("0ms");
  // The page after the retried one loads on its own again.
  await pages.answer(["Owner"], 3);
  await geometry.scrollTo(200);
  expect(pages.pages()).toStrictEqual([1, 2, 2, 3]);
  expect(loadingDelay(listEndStatus())).toBe("300ms");
});

it("stops with a source error, not the end, when a page leads back to one already read", async () => {
  const pages = createPageReads();
  const geometry = mockListGeometry(400, 200);
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu(combobox("Reviewers"));
  await pages.answer(["Admin"], 2);
  await geometry.scrollTo(200);
  await pages.answer(["Editor"], 2);
  expect(optionTexts()).toStrictEqual(["Admin", "Editor"]);
  expect(listEndStatusText()).toBe(i18n.t("form.optionsFailed"));
  await geometry.scrollTo(200);
  expect(pages.pages()).toStrictEqual([1, 2]);
  // A token back to the first page, whose null token the source reads as page 1, also stops.
  await act(async () => root?.unmount());
  await geometry.scrollTo(0);
  const cycle = createPageReads();
  await mount(<AssignmentHarness read={cycle.read} />);
  await openMenu(combobox("Reviewers"));
  await cycle.answer(["Admin"], 2);
  await geometry.scrollTo(200);
  await cycle.answer(["Editor"], 1);
  expect(listEndStatusText()).toBe(i18n.t("form.optionsFailed"));
  expect(cycle.pages()).toStrictEqual([1, 2]);
  // Retrying cannot repair the source, so no Retry row is offered.
  expect(optionTexts()).toStrictEqual(["Admin", "Editor"]);
});

it("forgets later pages on close and starts again from the first page", async () => {
  const pages = createPageReads();
  const geometry = mockListGeometry(400, 200);
  await mount(<AssignmentHarness read={pages.read} />);
  const input = combobox("Reviewers");
  await openMenu(input);
  await pages.answer(["Admin"], 2);
  await geometry.scrollTo(200);
  await pages.answer(["Editor"], null);
  expect(optionTexts()).toStrictEqual(["Admin", "Editor"]);
  await press(input, "Escape");
  expect(input.getAttribute("aria-expanded")).toBe("false");
  // A new opening starts at the top of its list.
  await geometry.scrollTo(0);
  await openMenu(input);
  // The cached first page shows at once without the later one; Query's default freshness reads
  // the first page again, never the second.
  expect(optionTexts()).toStrictEqual(["Admin"]);
  expect(listEndStatusText()).toBe("");
  await vi.waitFor(() => expect(pages.pages()).toStrictEqual([1, 2, 1]));
  await pages.answer(["Admin"], 2);
  expect(pages.pages()).toStrictEqual([1, 2, 1]);
});

it("starts a search typed back to an earlier one again from its first page", async () => {
  const pages = createPageReads();
  const geometry = mockListGeometry(400, 200);
  await mount(<AssignmentHarness read={pages.read} />);
  const input = combobox("Reviewers");
  await openMenu(input);
  await pages.answer(["Admin"], 2);
  await geometry.scrollTo(200);
  await pages.answer(["Editor"], null);
  expect(optionTexts()).toStrictEqual(["Admin", "Editor"]);
  await geometry.scrollTo(0);
  await type(input, "x");
  await vi.waitFor(() => expect(pages.pages()).toStrictEqual([1, 2, 1]));
  await pages.answer(["Auditor"], null);
  await type(input, "");
  // The cached first page shows without the later page the earlier search read, and only the
  // first page reads again.
  await vi.waitFor(() => expect(optionTexts()).toStrictEqual(["Admin"]));
  await vi.waitFor(() => expect(pages.pages()).toStrictEqual([1, 2, 1, 1]));
  await pages.answer(["Admin"], 2);
  expect(optionTexts()).toStrictEqual(["Admin"]);
  expect(pages.pages()).toStrictEqual([1, 2, 1, 1]);
});

// A resolver the test answers by hand, recording the values each read asked for.
function createNameReads() {
  const reads: {
    ids: string[];
    resolve: (options: { value: string; label: string }[]) => void;
    reject: (error: Error) => void;
  }[] = [];
  return {
    reads,
    resolve: (ids: string[]) =>
      new Promise<{ value: string; label: string }[]>((resolve, reject) => {
        reads.push({ ids, resolve, reject });
      }),
  };
}
// What a tag or read-only name shows for a value it cannot name: "Name unavailable", the dot that
// screen readers skip and the value's short reference.
function unnamedText(reference: string) {
  return `${i18n.t("form.nameUnavailable")}·${reference}`;
}
function nameRetry() {
  return document.querySelector<HTMLButtonElement>(
    `button[aria-label="${i18n.t("form.retryNames")}"]`,
  );
}

it("names known values at once and asks the resolver only for missing values, before any list read", async () => {
  const roles = createRoleReads();
  const names = createNameReads();
  await mount(
    <AssignmentHarness
      read={roles.read}
      initial={{ roleId: null, reviewerIds: ["r-gone", "r-old"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  expect(roles.reads).toHaveLength(0);
  expect(names.reads.map((read) => read.ids)).toStrictEqual([["r-gone", "r-old"]]);
  // A name still loading shows no reference.
  const loading = i18n.t("form.loadingName");
  expect(chipTexts()).toStrictEqual([loading, loading]);
  await settle(() => names.reads[0]?.resolve([{ value: "r-old", label: "Former editor" }]));
  // A value the successful read did not return stays selected as unavailable, with no Retry.
  expect(chipTexts()).toStrictEqual([unnamedText("r-gone"), "Former editor"]);
  expect(nameRetry()).toBeNull();
  expect(readAssignment().reviewerIds).toStrictEqual(["r-gone", "r-old"]);
  // A value chosen from the list is named by it and asks the resolver nothing.
  const input = combobox("Reviewers");
  await openMenu(input);
  await roles.answer();
  await click(option("Auditor"));
  expect(chipTexts()).toStrictEqual([unnamedText("r-gone"), "Former editor", "Auditor"]);
  expect(names.reads).toHaveLength(1);
});

it("keeps failed names unavailable with one Retry beside the field that reads only them", async () => {
  const roles = createRoleReads();
  const names = createNameReads();
  await mount(
    <AssignmentHarness
      read={roles.read}
      initial={{ roleId: null, reviewerIds: ["r-a"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  // A reply for an older set of missing values is ignored; the newer read covers both.
  await act(async () => setReviewers(["r-a", "r-b"]));
  expect(names.reads.map((read) => read.ids)).toStrictEqual([["r-a"], ["r-a", "r-b"]]);
  await settle(() => names.reads[0]?.resolve([{ value: "r-a", label: "Stale A" }]));
  expect(chipTexts()).toStrictEqual([i18n.t("form.loadingName"), i18n.t("form.loadingName")]);
  await settle(() => names.reads[1]?.reject(new Error("offline")));
  expect(chipTexts()).toStrictEqual([unnamedText("r-a"), unnamedText("r-b")]);
  expect(
    document.querySelectorAll(`button[aria-label="${i18n.t("form.retryNames")}"]`),
  ).toHaveLength(1);
  expect(readAssignment().reviewerIds).toStrictEqual(["r-a", "r-b"]);
  // Retry needs no open menu and reads only the values that failed.
  await act(async () => setReviewers(["r-b"]));
  await click(nameRetry());
  expect(names.reads.map((read) => read.ids)).toStrictEqual([["r-a"], ["r-a", "r-b"], ["r-b"]]);
  expect(nameRetry()).toBeNull();
  await settle(() => names.reads[2]?.resolve([{ value: "r-b", label: "Role B" }]));
  expect(chipTexts()).toStrictEqual(["Role B"]);
  expect(roles.reads).toHaveLength(0);
});

it("announces failed and recovered names and keeps focus on the input after Retry", async () => {
  const names = createNameReads();
  await mount(
    <AssignmentHarness
      read={createRoleReads().read}
      initial={{ roleId: null, reviewerIds: ["r-a", "r-b"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  const input = combobox("Reviewers");
  // Names loading for the first time are silent.
  expect(nameStatusText(input)).toBe("");
  await settle(() => names.reads[0]?.reject(new Error("offline")));
  expect(nameStatusText(input)).toBe(i18n.t("form.nameUnavailable"));
  // Pressing Retry from the keyboard removes it, and focus moves to the input without opening it.
  const retry = nameRetry();
  await act(async () => retry?.focus());
  await click(retry);
  expect(nameRetry()).toBeNull();
  expect(document.activeElement).toBe(input);
  expect(input.getAttribute("aria-expanded")).toBe("false");
  expect(nameStatusText(input)).toBe("");
  // The recovered name is announced, and so is a value the read still could not name.
  await settle(() => names.reads[1]?.resolve([{ value: "r-a", label: "Role A" }]));
  expect(chipTexts()).toStrictEqual(["Role A", unnamedText("r-b")]);
  expect(nameStatusText(input)).toBe(`Role A and ${i18n.t("form.nameUnavailable")}`);
  expect(readAssignment().reviewerIds).toStrictEqual(["r-a", "r-b"]);
});

it("shows a single field's name state as its input text until the resolver names it", async () => {
  const names = createNameReads();
  const initial: Pick<Assignment, "roleId"> = { roleId: "r-x" };
  function SingleHarness() {
    const form = useForm({ defaultValues: initial });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormSelect name="roleId" label="Role" options={[]} selectedOptions={names.resolve} />
      </TenonForm>
    );
  }
  await mount(<SingleHarness />);
  const input = combobox("Role");
  expect(names.reads.map((read) => read.ids)).toStrictEqual([["r-x"]]);
  expect(input.value).toBe(i18n.t("form.loadingName"));
  await settle(() => names.reads[0]?.resolve([{ value: "r-x", label: "Role X" }]));
  expect(input.value).toBe("Role X");
});

it("reveals names read on their own after Loading's delay and names a Retry reads at once, silently", async () => {
  const names = createNameReads();
  const initial: Pick<Assignment, "roleId" | "reviewerIds"> = {
    roleId: "r-x",
    reviewerIds: ["r-a"],
  };
  function NamesHarness({ readOnly }: { readOnly?: boolean }) {
    const form = useForm({ defaultValues: initial });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form} readOnly={readOnly}>
        <TenonFormSelect name="roleId" label="Role" options={[]} selectedOptions={names.resolve} />
        <TenonFormSelect
          name="reviewerIds"
          label="Reviewers"
          multiple
          options={[]}
          selectedOptions={names.resolve}
        />
      </TenonForm>
    );
  }
  await mount(<NamesHarness />);
  const role = combobox("Role");
  const reviewers = combobox("Reviewers");
  const chip = () => document.querySelector('[data-slot="combobox-chip"]');
  const loadingName = i18n.t("form.loadingName");
  expect(names.reads.map((read) => read.ids)).toStrictEqual([["r-x"], ["r-a"]]);
  // A tag's loading name keeps its place but stays hidden for 300ms, and a single input's text
  // stays clear for the same delay.
  expect(chipTexts()).toStrictEqual([loadingName]);
  expect(loadingDelay(chip())).toBe("300ms");
  expect(role.value).toBe(loadingName);
  expect(role.classList).toContain("animate-loading-text-reveal");
  expect(role.style.getPropertyValue("--loading-delay")).toBe("300ms");
  // Screen readers find the tag's text once, and nothing announces it: Loading adds no live region
  // beside each field's own names region, which stays silent while names load.
  expect(chip()?.querySelector('[aria-hidden="true"]')?.textContent).toBe(loadingName);
  expect(chip()?.querySelector(".sr-only")?.textContent).toBe(loadingName);
  expect(document.querySelectorAll('.tenon-form-select [role="status"]')).toHaveLength(2);
  expect(nameStatusText(reviewers)).toBe("");
  // Names a Retry press reads again show their loading at once, still silently.
  await settle(() => {
    for (const read of names.reads) {
      read.reject(new Error("offline"));
    }
  });
  const retries = document.querySelectorAll(`button[aria-label="${i18n.t("form.retryNames")}"]`);
  expect(retries).toHaveLength(2);
  for (const retry of retries) {
    await click(retry);
  }
  expect(names.reads.map((read) => read.ids)).toStrictEqual([["r-x"], ["r-a"], ["r-x"], ["r-a"]]);
  expect(chipTexts()).toStrictEqual([loadingName]);
  expect(loadingDelay(chip())).toBe("0ms");
  expect(role.value).toBe(loadingName);
  expect(role.classList).not.toContain("animate-loading-text-reveal");
  expect(nameStatusText(reviewers)).toBe("");
  await settle(() => {
    names.reads[2]?.resolve([{ value: "r-x", label: "Role X" }]);
    names.reads[3]?.resolve([{ value: "r-a", label: "Role A" }]);
  });
  expect(chipTexts()).toStrictEqual(["Role A"]);
  expect(loadingDelay(chip())).toBeNull();
  expect(role.value).toBe("Role X");
  // Read-only display delays names read on its own as well.
  await act(async () => root?.unmount());
  await mount(<NamesHarness readOnly />);
  const regions = [...document.querySelectorAll(".tenon-form-read-only")];
  expect(regions.map((region) => loadingDelay(region))).toStrictEqual(["300ms", "300ms"]);
});

it("resolves names and offers Retry in read-only display too", async () => {
  const names = createNameReads();
  await mount(
    <AssignmentHarness
      readOnly
      read={createRoleReads().read}
      initial={{ roleId: "r-x", reviewerIds: [], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  // Without a resolver, a value no option names is unavailable at once.
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual([unnamedText("r-x"), empty]);
  // The field's value group is the only element its label names; the display adds no second one.
  const groups = () => [...document.querySelectorAll('.tenon-form-read-only[role="group"]')];
  expect(groups().map((group) => accessibleName(group))).toStrictEqual(["Role", "Reviewers"]);
  expect(document.querySelectorAll('.tenon-form-read-only [role="group"]')).toHaveLength(0);
  await act(async () => root?.unmount());
  await mount(
    <AssignmentHarness
      readOnly
      read={createRoleReads().read}
      initial={{ roleId: null, reviewerIds: ["r-x"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  await settle(() => names.reads[0]?.reject(new Error("offline")));
  expect(readOnlyTexts()).toStrictEqual([empty, `${unnamedText("r-x")}${i18n.t("form.retry")}`]);
  // Pressing Retry from the keyboard removes it, and focus moves to the value group it leaves,
  // which stays outside the Tab order.
  const retry = nameRetry();
  await act(async () => retry?.focus());
  await click(retry);
  expect(nameRetry()).toBeNull();
  const reviewers = groups().at(-1);
  expect(document.activeElement).toBe(reviewers);
  expect(accessibleName(reviewers)).toBe("Reviewers");
  expect(reviewers?.getAttribute("tabindex")).toBe("-1");
  await settle(() => names.reads[1]?.resolve([{ value: "r-x", label: "Role X" }]));
  expect(readOnlyTexts()).toStrictEqual([empty, "Role X"]);
  // The display's polite status announces the recovered name.
  expect(readStatus(reviewers?.querySelector('[role="status"]'))).toBe("Role X");
});

type Unnamed = {
  ownerId: string | null;
  memberIds: string[];
  rank: number | null;
  isListed: boolean | null;
  code: string;
};
// Values no option names: long IDs that differ only in their tails, a short ID, a number, a
// boolean and the empty string.
const OWNER_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const MEMBER_IDS = [
  "0190a1b2-c3d4-7e5f-8a9b-1a2b3c4d5e6f",
  "0190a1b2-c3d4-7e5f-8a9b-9f8e7d6c5b4a",
  "r-x",
];
const UNNAMED_DEFAULTS: Unnamed = {
  ownerId: OWNER_ID,
  memberIds: MEMBER_IDS,
  rank: 7,
  isListed: false,
  code: "",
};
function UnnamedHarness({ readOnly }: { readOnly?: boolean }) {
  const form = useForm({ defaultValues: UNNAMED_DEFAULTS });
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormSelect name="ownerId" label="Owner" options={[]} />
      <TenonFormSelect name="memberIds" label="Members" multiple options={[]} maxTagCount={2} />
      <TenonFormSelect name="rank" label="Rank" options={[{ value: 1, label: "First" }]} />
      <TenonFormSelect name="isListed" label="Listed" options={[{ value: true, label: "Yes" }]} />
      <TenonFormSelect name="code" label="Code" options={[{ value: "a", label: "Alpha" }]} />
    </TenonForm>
  );
}

it("tells unnamed values apart by their short reference in tags, remove names and inputs", async () => {
  await mount(<UnnamedHarness />);
  const unavailable = i18n.t("form.nameUnavailable");
  // Two long IDs show their different tails, with the full value on hover.
  expect(chipTexts()).toStrictEqual([unnamedText("…3c4d5e6f"), unnamedText("…7d6c5b4a")]);
  expect(
    [...document.querySelectorAll('[data-slot="combobox-chip"] [title]')].map((reference) =>
      reference.getAttribute("title"),
    ),
  ).toStrictEqual(MEMBER_IDS.slice(0, 2));
  // Remove buttons read the tag without its hidden dot, so each names a different value.
  expect(
    [...document.querySelectorAll('[data-slot="combobox-chip-remove"]')].map((button) =>
      button.getAttribute("aria-label"),
    ),
  ).toStrictEqual([
    i18n.t("form.removeValue", { name: `${unavailable} …3c4d5e6f` }),
    i18n.t("form.removeValue", { name: `${unavailable} …7d6c5b4a` }),
  ]);
  // "+n" lists a short ID whole and names its remove button by it.
  await click(overflowTrigger());
  expect(
    [...document.querySelectorAll('[data-slot="popover-content"] li')].map(
      (row) => row.textContent,
    ),
  ).toStrictEqual([unnamedText("r-x")]);
  expect(
    document.querySelector('[data-slot="popover-content"] li button')?.getAttribute("aria-label"),
  ).toBe(i18n.t("form.removeValue", { name: `${unavailable} r-x` }));
  // A single input shows the tag's text, numbers and booleans as written and the empty string
  // quoted, so its reference is never blank.
  expect(combobox("Owner").value).toBe(`${unavailable} · …2e3f4a5b`);
  expect(combobox("Rank").value).toBe(`${unavailable} · 7`);
  expect(combobox("Listed").value).toBe(`${unavailable} · false`);
  expect(combobox("Code").value).toBe(`${unavailable} · ""`);
});

it("shows unnamed values with their short reference in read-only display", async () => {
  await mount(<UnnamedHarness readOnly />);
  expect(readOnlyTexts()).toStrictEqual([
    unnamedText("…2e3f4a5b"),
    `${unnamedText("…3c4d5e6f")}${unnamedText("…7d6c5b4a")}+1`,
    unnamedText("7"),
    unnamedText("false"),
    unnamedText('""'),
  ]);
  expect(document.querySelector(".tenon-form-read-only [title]")?.getAttribute("title")).toBe(
    OWNER_ID,
  );
});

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
}: {
  providerVirtual?: boolean;
  formVirtual?: boolean;
  zoneVirtual?: boolean;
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
        <TenonFormSelect name="zone" label="Zone" options={ZONES} virtual={virtual} />
        <TenonFormSelect name="zones" label="Zones" multiple options={ZONES} />
      </TenonForm>
    </TenonFormConfigProvider>
  );
}
// jsdom has no layout. Give the scrolling list its visible height, each row its measured height
// and a scroll offset that scrolling moves with a scroll event, which TanStack Virtual reads. A
// browser announces a scroll on a later task, after React has rendered; `deferScrollEvents` does
// the same where that order matters.
function mockVirtualGeometry(
  rowHeights: Record<number, number> = {},
  { deferScrollEvents = false } = {},
) {
  const listHeight = 200;
  const scrollTops = new WeakMap<Element, number>();
  const isList = (element: Element) => element.getAttribute("role") === "listbox";
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (isList(this)) {
      return listHeight;
    }
    const index = this.getAttribute("data-index");
    return index === null ? 0 : (rowHeights[Number(index)] ?? 28);
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return isList(this) ? listHeight : 0;
  });
  // The rows' box carries the list's full height.
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) {
    const rows = this.firstElementChild;
    return rows instanceof HTMLElement ? Number.parseFloat(rows.style.height) || 0 : 0;
  });
  vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(function (this: Element) {
    return scrollTops.get(this) ?? 0;
  });
  // Like a browser, a scroll that moves the offset clamps it to the rows and announces it.
  function scrollList(element: Element, top: number) {
    const next = Math.max(0, Math.min(top, element.scrollHeight - element.clientHeight));
    if (next !== (scrollTops.get(element) ?? 0)) {
      scrollTops.set(element, next);
      if (deferScrollEvents) {
        setTimeout(() => element.dispatchEvent(new Event("scroll")));
      } else {
        element.dispatchEvent(new Event("scroll"));
      }
    }
  }
  vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(function (
    this: Element,
    top: number,
  ) {
    scrollList(this, top);
  });
  // jsdom has no element scrollTo, through which the virtual list scrolls.
  Object.defineProperty(Element.prototype, "scrollTo", {
    configurable: true,
    value: function (this: Element, options: ScrollToOptions) {
      scrollList(this, options.top ?? 0);
    },
  });
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, "scrollTo");
  });
  const list = () => document.querySelector('[role="listbox"]');
  return {
    scrollTop: () => {
      const element = list();
      return element ? (scrollTops.get(element) ?? 0) : 0;
    },
    async scrollTo(top: number) {
      const element = list();
      await act(async () => element && scrollList(element, top));
    },
  };
}
// TanStack Virtual marks the end of scrolling 150ms after the last scroll event; wait for it so
// its re-render stays inside the test's act scope.
async function settleScrolling() {
  await act(async () => new Promise((resolve) => setTimeout(resolve, 200)));
}
function rendersVirtualRows() {
  return options().length > 0 && options().every((item) => item.hasAttribute("data-index"));
}
// The row the input's aria-activedescendant points at, which must exist to be announced and
// pressed.
function activeOption(input: HTMLInputElement) {
  return document.getElementById(input.getAttribute("aria-activedescendant") ?? "");
}

it("renders a window of a long virtual list, measures rows and keeps the highlighted row rendered", async () => {
  const geometry = mockVirtualGeometry({ 0: 56 });
  await mount(<ScheduleHarness zoneVirtual />);
  const input = combobox("Zone");
  await openMenu(input);
  expect(rendersVirtualRows()).toBe(true);
  expect(options().length).toBeLessThan(ZONES.length / 4);
  expect(option("Zone 0").getAttribute("aria-setsize")).toBe(String(ZONES.length));
  // The measured first row pushes the next one below its 56px, after the list's 4px padding.
  expect(option("Zone 1").style.transform).toBe("translateY(60px)");
  for (let step = 0; step < 40; step += 1) {
    await press(input, "ArrowDown");
  }
  await settleScrolling();
  expect(activeOption(input)?.textContent).toBe("Zone 39");
  expect(geometry.scrollTop()).toBeGreaterThan(0);
  expect(optionTexts()).not.toContain("Zone 0");
  expect(options().length).toBeLessThan(ZONES.length / 4);
  // Scrolled away by the wheel, the highlighted row stays rendered for Enter.
  await geometry.scrollTo(0);
  await settleScrolling();
  expect(optionTexts()).toContain("Zone 0");
  expect(activeOption(input)?.textContent).toBe("Zone 39");
  // A new search starts again at the first row, which it highlights.
  await geometry.scrollTo(600);
  await type(input, "Zone 11");
  await settleScrolling();
  expect(geometry.scrollTop()).toBe(0);
  expect(optionTexts().slice(0, 2)).toStrictEqual(["Zone 11", "Zone 110"]);
  expect(activeOption(input)?.textContent).toBe("Zone 11");
  await press(input, "Enter");
  expect(readSchedule().zone).toBe("zone-11");
  expect(input.getAttribute("aria-expanded")).toBe("false");
});

it("renders and highlights a virtual list's first enabled match beyond its first window", async () => {
  mockVirtualGeometry();
  // The first 40 zones are disabled, so a search matching every zone highlights Zone 40.
  const zones = ZONES.map((zone, index) => ({ ...zone, disabled: index < 40 }));
  function FarHarness() {
    const form = useForm({ defaultValues: SCHEDULE_DEFAULTS });
    useEffect(() => {
      readSchedule = () => form.state.values;
    }, [form]);
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormSelect name="zone" label="Zone" options={zones} virtual />
      </TenonForm>
    );
  }
  await mount(<FarHarness />);
  const input = combobox("Zone");
  await openMenu(input);
  expect(optionTexts()).not.toContain("Zone 40");
  await type(input, "zone");
  await settleScrolling();
  expect(activeOption(input)?.textContent).toBe("Zone 40");
  expect(options().length).toBeLessThan(ZONES.length / 4);
  await press(input, "Enter");
  expect(readSchedule().zone).toBe("zone-40");
});

it("keeps a virtual list at the top after a search that briefly matched nothing", async () => {
  const geometry = mockVirtualGeometry({}, { deferScrollEvents: true });
  await mount(<ScheduleHarness zoneVirtual />);
  const input = combobox("Zone");
  await openMenu(input);
  await geometry.scrollTo(600);
  await settleScrolling();
  expect(optionTexts()).not.toContain("Zone 0");
  await type(input, "zz");
  await settleScrolling();
  expect(options()).toHaveLength(0);
  await type(input, "");
  await settleScrolling();
  expect(geometry.scrollTop()).toBe(0);
  expect(optionTexts().slice(0, 2)).toStrictEqual(["Zone 0", "Zone 1"]);
});

it("wraps to the far end of a virtual list and chooses several far rows in a multiple field", async () => {
  mockVirtualGeometry();
  await mount(<ScheduleHarness formVirtual />);
  const input = combobox("Zones");
  await openMenu(input);
  expect(rendersVirtualRows()).toBe(true);
  // Arrow keys wrap from the first row to the last, which renders for the highlight.
  await press(input, "ArrowDown");
  await press(input, "ArrowUp");
  await press(input, "ArrowUp");
  await settleScrolling();
  expect(activeOption(input)?.textContent).toBe("Zone 119");
  await press(input, "Enter");
  await press(input, "ArrowUp");
  await settleScrolling();
  expect(activeOption(input)?.textContent).toBe("Zone 118");
  await press(input, "Enter");
  expect(readSchedule().zones).toStrictEqual(["zone-119", "zone-118"]);
  expect(chipTexts()).toStrictEqual(["Zone 119", "Zone 118"]);
  expect(input.getAttribute("aria-expanded")).toBe("true");
});

it("takes virtual from the field, then the Form, then the Provider, from the next opening", async () => {
  mockVirtualGeometry();
  async function rendersVirtually(label: string) {
    const input = combobox(label);
    await openMenu(input);
    const isVirtual = rendersVirtualRows();
    await press(input, "Escape");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    return isVirtual;
  }
  await mount(<ScheduleHarness />);
  expect(await rendersVirtually("Zones")).toBe(false);
  await act(async () => root?.unmount());
  await mount(<ScheduleHarness providerVirtual />);
  expect(await rendersVirtually("Zones")).toBe(true);
  await act(async () => root?.unmount());
  await mount(<ScheduleHarness providerVirtual formVirtual={false} zoneVirtual />);
  expect(await rendersVirtually("Zones")).toBe(false);
  expect(await rendersVirtually("Zone")).toBe(true);
  // An open menu keeps its rows when the declaration changes; the next opening takes it.
  const input = combobox("Zone");
  await openMenu(input);
  await act(async () => setZoneVirtual(false));
  expect(rendersVirtualRows()).toBe(true);
  await press(input, "Escape");
  expect(await rendersVirtually("Zone")).toBe(false);
  await act(async () => setZoneVirtual(undefined));
  expect(await rendersVirtually("Zone")).toBe(false);
});

it("pages a virtual async list near its end and keeps the Retry row last and reachable", async () => {
  const pages = createPageReads();
  const geometry = mockVirtualGeometry();
  await mount(<AssignmentHarness read={pages.read} virtual />);
  const input = combobox("Reviewers");
  await openMenu(input);
  const firstPage = Array.from({ length: 10 }, (_, index) => `Role ${index}`);
  await pages.answer(firstPage, 2);
  expect(rendersVirtualRows()).toBe(true);
  // Ten 28px rows and the padding leave 88px to scroll; nothing loads until 48px remain.
  await geometry.scrollTo(30);
  await settleScrolling();
  expect(pages.pages()).toStrictEqual([1]);
  await geometry.scrollTo(88);
  await settleScrolling();
  expect(pages.pages()).toStrictEqual([1, 2]);
  expect(listEndStatusText()).toBe(i18n.t("form.loadingOptions"));
  await pages.fail();
  expect(listEndStatusText()).toBe(i18n.t("form.optionsFailed"));
  expect(optionTexts().at(-1)).toBe(i18n.t("form.retry"));
  // Arrow keys reach the Retry row after the last option; Enter reads the failed page again.
  for (let step = 0; step < firstPage.length + 1; step += 1) {
    await press(input, "ArrowDown");
  }
  await settleScrolling();
  expect(activeOption(input)?.textContent).toBe(i18n.t("form.retry"));
  await settle(() =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(pages.pages()).toStrictEqual([1, 2, 2]);
  expect(readAssignment().reviewerIds).toStrictEqual([]);
  expect(input.getAttribute("aria-expanded")).toBe("true");
  await pages.answer(["Role 10", "Role 11"], null);
  await settleScrolling();
  expect(listEndStatusText()).toBe(i18n.t("form.endOfOptions"));
  expect(optionTexts()).not.toContain(i18n.t("form.retry"));
  await click(option("Role 11"));
  expect(readAssignment().reviewerIds).toStrictEqual(["r-role 11"]);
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
// The text of each search mark inside an element, in document order.
function markTexts(element: ParentNode = document) {
  return [...element.querySelectorAll("mark")].map((mark) => mark.textContent);
}

it("marks every case-insensitive occurrence of the static search in string labels, keeping their text", async () => {
  await mount(<BasketHarness />);
  const input = combobox("Fruit");
  await openMenu(input);
  expect(markTexts()).toStrictEqual([]);
  await type(input, "  AN ");
  // The rows and their text are what the filter alone gives.
  expect(optionTexts()).toStrictEqual(["Banana", "Mango", "İstanbul"]);
  // Each occurrence keeps the label's own letters, in a mark the Tenon highlight styles.
  expect(markTexts(option("Banana"))).toStrictEqual(["an", "an"]);
  expect(option("Banana").querySelector("mark")?.className).toBe("tenon-match-highlight");
  // A rich label without renderOption renders as given.
  expect(markTexts(option("Mango"))).toStrictEqual([]);
  expect(option("Mango").querySelector("em")?.textContent).toBe("Mango");
  // A label that lowercasing lengthens matches but shows no marks rather than misplaced ones.
  expect(markTexts(option("İstanbul"))).toStrictEqual([]);
  // Every occurrence, left to right without overlap.
  await type(input, "a");
  expect(markTexts(option("Banana"))).toStrictEqual(["a", "a", "a"]);
  await type(input, "ana");
  expect(markTexts(option("Banana"))).toStrictEqual(["ana"]);
  expect(optionTexts()).toStrictEqual(["Banana"]);
  // Clearing the search removes every mark.
  await type(input, "");
  expect(optionTexts()).toStrictEqual(["Banana", "Cherry", "Mango", "İstanbul"]);
  expect(markTexts()).toStrictEqual([]);
});

it("leaves tags, the input text and read-only display unmarked", async () => {
  await mount(<BasketHarness />);
  const fruits = combobox("Fruits");
  await openMenu(fruits);
  await type(fruits, "an");
  await click(option("Banana"));
  // The multiple menu stays open on the same search: its rows keep their marks, the tag has none.
  expect(fruits.getAttribute("aria-expanded")).toBe("true");
  expect(markTexts(option("Banana"))).toStrictEqual(["an", "an"]);
  expect(chipTexts()).toStrictEqual(["Banana"]);
  expect(markTexts(fruits.closest(".tenon-form-select") ?? undefined)).toStrictEqual([]);
  await press(fruits, "Escape");
  const fruit = combobox("Fruit");
  await openMenu(fruit);
  await type(fruit, "ban");
  await click(option("Banana"));
  expect(fruit.value).toBe("Banana");
  expect(markTexts(fruit.closest(".tenon-form-select") ?? undefined)).toStrictEqual([]);
  await act(async () => root?.unmount());
  await mount(
    <BasketHarness readOnly initial={{ fruit: "banana", fruits: ["banana", "mango"] }} />,
  );
  expect(readOnlyTexts()).toStrictEqual(["Banana", "BananaMango"]);
  expect(markTexts()).toStrictEqual([]);
});

it("marks the search an async list's rows answer, never text still waiting to settle", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  const input = combobox("Role");
  await openMenu(input);
  await roles.answer();
  expect(optionTexts()).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  expect(markTexts()).toStrictEqual([]);
  // While typing waits to settle the old rows are gone, so nothing is marked for the new text.
  await type(input, "au");
  expect(options()).toHaveLength(0);
  expect(markTexts()).toStrictEqual([]);
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "au"]));
  await roles.answer();
  expect(markTexts(option("Auditor"))).toStrictEqual(["Au"]);
  // Spaces around the typed text keep the settled search, its rows and their marks.
  await type(input, " au ");
  expect(optionTexts()).toStrictEqual(["Auditor"]);
  expect(markTexts(option("Auditor"))).toStrictEqual(["Au"]);
  // A longer search hides the marked rows until its own rows arrive, marked for it.
  await type(input, "aud");
  expect(markTexts()).toStrictEqual([]);
  await vi.waitFor(() => expect(roles.searches()).toStrictEqual(["", "au", "aud"]));
  await roles.answer();
  expect(markTexts(option("Auditor"))).toStrictEqual(["Aud"]);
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
  const input = combobox("Fruit");
  await openMenu(input);
  expect(new Set(searches)).toStrictEqual(new Set([""]));
  expect(markTexts()).toStrictEqual([]);
  await type(input, "  AN ");
  expect(searches.at(-1)).toBe("AN");
  // Every label kind goes through the renderer, rich ones included, and highlight follows the
  // automatic rule, including no marks where lowercasing changes a text's length.
  expect(optionTexts()).toStrictEqual(["Banana banana", "Mango mango", "İstanbul istanbul"]);
  expect(markTexts(option("Banana banana"))).toStrictEqual(["an", "an", "an", "an"]);
  expect(markTexts(option("Mango mango"))).toStrictEqual(["an", "an"]);
  expect(markTexts(option("İstanbul istanbul"))).toStrictEqual(["an"]);
  // Tenon keeps the row element, its sizing and its selection; the input shows the option text.
  const row = option("Mango mango");
  expect(row.getAttribute("data-slot")).toBe("combobox-item");
  expect(row.className).toContain("min-h-9");
  expect(row.querySelector("[data-fruit-row]")).not.toBeNull();
  await click(row);
  expect(readBasket().fruit).toBe("mango");
  expect(input.value).toBe("Mango");
  await openMenu(input);
  expect(option("Mango mango").getAttribute("aria-selected")).toBe("true");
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
  const input = combobox("Fruit");
  await openMenu(input);
  expect(optionTexts()).toStrictEqual(["Banana Ecuador", "Cherry Turkey"]);
  // The search filters by the label; the added field shows in the row and takes the same marks.
  await type(input, "a");
  expect(optionTexts()).toStrictEqual(["Banana Ecuador"]);
  const origin = option("Banana Ecuador").querySelector("small");
  expect(origin?.textContent).toBe("Ecuador");
  expect(origin && markTexts(origin)).toStrictEqual(["a"]);
  expect(markTexts(option("Banana Ecuador"))).toStrictEqual(["a", "a", "a", "a"]);
});

it("marks the search in virtual rows too", async () => {
  mockVirtualGeometry();
  await mount(<ScheduleHarness zoneVirtual />);
  const input = combobox("Zone");
  await openMenu(input);
  await type(input, "zone 11");
  await settleScrolling();
  expect(rendersVirtualRows()).toBe(true);
  expect(optionTexts().slice(0, 2)).toStrictEqual(["Zone 11", "Zone 110"]);
  expect(
    options()
      .slice(0, 2)
      .map((row) => markTexts(row)),
  ).toStrictEqual([["Zone 11"], ["Zone 11"]]);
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
