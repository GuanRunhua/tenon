import { useForm } from "@tanstack/react-form";
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  queryOptions,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
let readValues: () => Profile;
let setCity: (city: string | null) => void;
let setTags: (tags: string[]) => void;

afterEach(async () => {
  vi.useRealTimers();
  await i18n.changeLanguage("en");
});

// Mount with the real translation owner and a fresh Query cache instead of mocks. Each test's
// render is unmounted before the next test starts.
async function mount(element: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>
    </I18nextProvider>,
  );
  return { queryClient, unmount: screen.unmount };
}
// A field's combobox input, named by its field label.
function combobox(label: string) {
  return page.getByRole("combobox", { name: label, exact: true });
}
function input(label: string) {
  const element = combobox(label).element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Combobox ${label} missing`);
  }
  return element;
}
function option(name: string) {
  return page.getByRole("option", { name, exact: true });
}
function optionTexts() {
  return page
    .getByRole("option")
    .elements()
    .map((row) => row.textContent);
}
// The text of the row the input's aria-activedescendant points at, which must exist to be
// announced and pressed.
function activeText(label: string) {
  const id = input(label).getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.textContent : undefined;
}
async function openMenu(label: string) {
  await userEvent.click(combobox(label));
  await expect.element(combobox(label)).toHaveAttribute("aria-expanded", "true");
}
// Escape closes the menu, which leaves the page once its exit animation ends.
async function closeMenu(label: string) {
  await userEvent.keyboard("{Escape}");
  await expect.element(combobox(label)).toHaveAttribute("aria-expanded", "false");
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
}
// Base UI pads a live region's first mutation with a word joiner so it is announced.
function readStatus(region: Element | null | undefined) {
  return region?.textContent?.replaceAll("⁠", "") ?? "";
}
// The menu's live regions: the status above the rows, the Empty part and the status below them.
function menuStatuses() {
  return [...document.querySelectorAll('[data-slot="combobox-content"] [role="status"]')];
}
function statusText() {
  return readStatus(menuStatuses().at(0));
}
function listEndStatus() {
  return menuStatuses().at(-1);
}
function listEndStatusText() {
  return readStatus(listEndStatus());
}
function emptyText() {
  return document.querySelector('[data-slot="combobox-empty"]')?.textContent;
}
// A field's live region for its selected names, beside the control.
function nameStatusText(label: string) {
  return readStatus(input(label).closest(".tenon-form-select")?.querySelector('[role="status"]'));
}
// Loading reveals itself through a CSS animation that keeps it hidden for its delay.
function isShown(element: Element | null | undefined) {
  return element instanceof Element && getComputedStyle(element).visibility === "visible";
}
// A single input's text that a loading name keeps clear, whatever colour space the browser reports.
function isTextClear(element: Element) {
  return /(?:, 0|\/ 0)\)$/.test(getComputedStyle(element).color);
}
// Waits for an element to exist and returns it, so its first rendered state can be checked.
function waitForElement(find: () => Element | null | undefined) {
  return vi.waitFor(() => {
    const element = find();
    if (!element) {
      throw new Error("Element missing");
    }
    return element;
  });
}
// A field's own name button, such as Clear, by its accessible name.
function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
function listbox() {
  const element = document.querySelector<HTMLElement>('[role="listbox"]');
  if (!element) {
    throw new Error("Listbox missing");
  }
  return element;
}
// Scrolls the open list as a wheel does and waits for the browser to announce the scroll.
async function scrollList(top: number | "end") {
  const list = listbox();
  const target = Math.min(top === "end" ? Infinity : top, list.scrollHeight - list.clientHeight);
  if (Math.abs(list.scrollTop - target) < 1) {
    throw new Error(`The list is already scrolled to ${target}`);
  }
  const scrolled = new Promise((resolve) => {
    list.addEventListener("scroll", resolve, { once: true });
  });
  list.scrollTop = target;
  await scrolled;
}

function StaticHarness({ onSubmit }: { onSubmit?: () => void }) {
  const form = useForm({ defaultValues: DEFAULTS, onSubmit: () => onSubmit?.() });
  // Capture the native form's public API for assertions and programmatic writes.
  useEffect(() => {
    readValues = () => form.state.values;
    setCity = (city) => form.setFieldValue("city", city);
    setTags = (tags) => form.setFieldValue("tags", tags);
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormSelect name="city" label="City" options={CITIES} allowClear placeholder="Pick" />
      <TenonFormSelect name="level" label="Level" options={LEVELS} />
      <TenonFormSelect name="isPublic" label="Visibility" options={VISIBILITY} />
      <TenonFormSelect name="code" label="Code" options={CODES} />
      <TenonFormSelect name="tags" label="Tags" multiple options={TAGS} allowClear />
      <button type="submit">Save</button>
    </TenonForm>
  );
}

it("filters static options by trimmed, case-insensitive text in original order and writes the chosen value", async () => {
  await mount(<StaticHarness />);
  await expect.element(combobox("City")).toHaveValue("");
  await expect.element(combobox("City")).toHaveAttribute("placeholder", "Pick");
  await openMenu("City");
  expect(optionTexts()).toStrictEqual(["Sydney", "Melbourne", "Brisbane", "Auckland"]);
  await userEvent.fill(combobox("City"), "  BR ");
  await expect.poll(optionTexts).toStrictEqual(["Brisbane"]);
  await userEvent.fill(combobox("City"), "e");
  await expect.poll(optionTexts).toStrictEqual(["Sydney", "Melbourne", "Brisbane"]);
  await userEvent.fill(combobox("City"), "zz");
  await expect.poll(optionTexts).toStrictEqual([]);
  expect(statusText()).toBe("");
  expect(emptyText()).toBe(i18n.t("form.noMatchingOptions"));
  await userEvent.fill(combobox("City"), "mel");
  await userEvent.click(option("Melbourne"));
  await expect.poll(() => readValues().city).toBe("mel");
  await expect.element(combobox("City")).toHaveAttribute("aria-expanded", "false");
  await expect.element(combobox("City")).toHaveValue("Melbourne");
});

it("keeps 0, false and an empty string as real values in display, choice and clear", async () => {
  await mount(<StaticHarness />);
  await expect.element(combobox("Level")).toHaveValue("Low");
  await expect.element(combobox("Visibility")).toHaveValue("Private");
  await expect.element(combobox("Code")).toHaveValue("Unassigned");
  await openMenu("Level");
  await expect.element(option("Low")).toHaveAttribute("aria-selected", "true");
  await userEvent.click(option("High"));
  await openMenu("Visibility");
  await userEvent.click(option("Public"));
  await openMenu("Code");
  await userEvent.click(option("Alpha"));
  await expect
    .poll(() => readValues())
    .toStrictEqual({ ...DEFAULTS, level: 2, isPublic: true, code: "a" });
  await openMenu("Level");
  await userEvent.click(option("Low"));
  await openMenu("Code");
  await userEvent.click(option("Unassigned"));
  await expect.poll(() => readValues()).toMatchObject({ level: 0, code: "" });
  // Only a clearable field shows Clear, which writes null.
  expect(document.querySelectorAll('[data-slot="combobox-clear"]')).toHaveLength(0);
  await openMenu("City");
  await userEvent.click(option("Sydney"));
  await userEvent.click(button(`${i18n.t("form.clear")} City`));
  await expect.poll(() => readValues().city).toBeNull();
  await expect.element(combobox("City")).toHaveValue("");
});

type Crew = { city: string | null; team: string | null; tags: string[] };
const CREW: Crew = { city: "syd", team: "core", tags: [] };
let setCrewTags: (tags: string[]) => void;

it("ends each field with a named Clear and a chevron that only pointers use", async () => {
  function CrewHarness() {
    const form = useForm({ defaultValues: CREW });
    useEffect(() => {
      setCrewTags = (tags) => form.setFieldValue("tags", tags);
    }, [form]);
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
  const clear = i18n.t("form.clear");
  // A set value's Clear comes first and the chevron stays visible after it, named like the input.
  const cityEnd = button(`${clear} City`).element().parentElement;
  const cityButtons = [...(cityEnd?.querySelectorAll("button") ?? [])];
  expect(cityButtons).toHaveLength(2);
  await expect.element(cityButtons[0] ?? null).toHaveAccessibleName(`${clear} City`);
  await expect.element(cityButtons[1] ?? null).toHaveAccessibleName("City");
  await expect.element(cityButtons[1] ?? null).toBeVisible();
  // A rich label keeps its text in Clear's name.
  await expect.element(button(`${clear} Team lead`)).toBeVisible();
  // Tab goes from the input to its Clear and on to the next field, past the chevron.
  await userEvent.click(combobox("City"));
  await userEvent.keyboard("{Escape}");
  await userEvent.tab();
  await expect.element(button(`${clear} City`)).toHaveFocus();
  await userEvent.tab();
  await expect.element(page.getByRole("combobox", { name: "Team lead" })).toHaveFocus();
  // The multiple field ends its box with the same pair once it holds a value; without a label,
  // its Clear falls back to a generic name, and Tab reaches it too.
  const tags = page.getByRole("combobox").last();
  const tagsEnd = () => tags.element().parentElement?.querySelector("[data-select-actions]");
  expect(tagsEnd()?.querySelectorAll("button")).toHaveLength(1);
  setCrewTags(["red"]);
  const tagsClear = button(i18n.t("form.clearSelection"));
  await expect.element(tagsClear).toBeVisible();
  const tagButtons = [...(tagsEnd()?.querySelectorAll("button") ?? [])];
  expect(tagButtons[0]).toBe(tagsClear.element());
  expect(tagButtons[1]?.tabIndex).toBe(-1);
  input("Team lead").focus();
  await userEvent.tab();
  await userEvent.tab();
  await expect.element(tags).toHaveFocus();
  await userEvent.tab();
  await expect.element(tagsClear).toHaveFocus();
  // A pointer press on the chevron opens the menu and leaves focus in the input.
  if (tagButtons[1]) {
    await userEvent.click(tagButtons[1]);
  }
  await expect.element(tags).toHaveAttribute("aria-expanded", "true");
  await expect.element(tags).toHaveFocus();
});

it("never clears on Escape or by deleting the typed text, and a disabled option cannot be chosen", async () => {
  await mount(<StaticHarness />);
  setCity("syd");
  await expect.element(combobox("City")).toHaveValue("Sydney");
  // A closed Escape would clear the selection natively.
  input("City").focus();
  await userEvent.keyboard("{Escape}");
  expect(readValues().city).toBe("syd");
  await expect.element(combobox("City")).toHaveValue("Sydney");
  await openMenu("City");
  await userEvent.fill(combobox("City"), "");
  await expect.poll(optionTexts).toHaveLength(CITIES.length);
  expect(readValues().city).toBe("syd");
  await userEvent.click(option("Auckland"), { force: true });
  expect(readValues().city).toBe("syd");
  await closeMenu("City");
  await userEvent.keyboard("{Escape}");
  expect(readValues().city).toBe("syd");
  setTags(["red"]);
  input("Tags").focus();
  await userEvent.keyboard("{Escape}");
  expect(readValues().tags).toStrictEqual(["red"]);
});

it("keeps an open menu's Enter from submitting or closing until it presses a row", async () => {
  const onSubmit = vi.fn<() => void>();
  await mount(<StaticHarness onSubmit={onSubmit} />);
  // Freshly opened, no row is highlighted.
  await openMenu("City");
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("City")).toHaveAttribute("aria-expanded", "true");
  // A search that matches nothing.
  await userEvent.fill(combobox("City"), "zz");
  await expect.poll(optionTexts).toStrictEqual([]);
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("City")).toHaveAttribute("aria-expanded", "true");
  // A highlighted row still takes Enter as its press; typing highlights the first match.
  await userEvent.fill(combobox("City"), "mel");
  await expect.poll(() => activeText("City")).toBe("Melbourne");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readValues().city).toBe("mel");
  await expect.element(combobox("City")).toHaveAttribute("aria-expanded", "false");
  expect(onSubmit).not.toHaveBeenCalled();
  // A closed menu leaves Enter to submit the form, as other inputs do.
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
  await openMenu("Tags");
  await userEvent.fill(combobox("Tags"), "zz");
  await expect.poll(optionTexts).toStrictEqual([]);
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("Tags")).toHaveAttribute("aria-expanded", "true");
  expect(readValues().tags).toStrictEqual([]);
  await closeMenu("Tags");
  expect(onSubmit).toHaveBeenCalledTimes(1);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => onSubmit.mock.calls.length).toBe(2);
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
function TripHarness({
  initial = { from: null, stops: [] },
  onSubmit,
}: {
  initial?: Trip;
  onSubmit?: () => void;
}) {
  const form = useForm({ defaultValues: initial, onSubmit: () => onSubmit?.() });
  useEffect(() => {
    readTrip = () => form.state.values;
  }, [form]);
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormSelect name="from" label="From" options={PORTS} />
      <TenonFormSelect name="stops" label="Stops" multiple options={PORTS} />
      <button type="submit">Save</button>
    </TenonForm>
  );
}

it("highlights a typed static search's first enabled row, which Enter picks and the arrow keys leave", async () => {
  await mount(<TripHarness />);
  // Typing into a closed field opens its menu and highlights the first enabled match.
  input("From").focus();
  await userEvent.keyboard("an");
  await expect.element(combobox("From")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => activeText("From")).toBe("Brisbane");
  await userEvent.fill(combobox("From"), "");
  await expect.poll(optionTexts).toHaveLength(PORTS.length);
  expect(activeText("From")).toBeUndefined();
  // The disabled first match is skipped.
  await userEvent.fill(combobox("From"), "a");
  await expect.poll(optionTexts).toStrictEqual(["Auckland", "Adelaide", "Brisbane", "Canberra"]);
  await expect.poll(() => activeText("From")).toBe("Adelaide");
  // Each change of the search highlights the first enabled row of its matches, and the arrow keys
  // move on from there.
  await userEvent.fill(combobox("From"), "an");
  await expect.poll(optionTexts).toStrictEqual(["Auckland", "Brisbane", "Canberra"]);
  await expect.poll(() => activeText("From")).toBe("Brisbane");
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => activeText("From")).toBe("Canberra");
  await userEvent.keyboard("{ArrowUp}");
  await expect.poll(() => activeText("From")).toBe("Brisbane");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readTrip().from).toBe("bne");
  await expect.element(combobox("From")).toHaveAttribute("aria-expanded", "false");
  // A multiple field picks it too and keeps its menu open on the same search.
  await openMenu("Stops");
  await userEvent.fill(combobox("Stops"), "an");
  await expect.poll(() => activeText("Stops")).toBe("Brisbane");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readTrip().stops).toStrictEqual(["bne"]);
  await expect.element(combobox("Stops")).toHaveAttribute("aria-expanded", "true");
  await expect.element(combobox("Stops")).toHaveValue("an");
});

it("adds no highlight of its own for an empty search, so its Enter presses nothing and submits nothing", async () => {
  const onSubmit = vi.fn<() => void>();
  // The selected stop is not the first enabled row.
  const initial: Trip = { from: null, stops: ["cbr"] };
  await mount(<TripHarness initial={initial} onSubmit={onSubmit} />);
  await openMenu("From");
  expect(activeText("From")).toBeUndefined();
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("From")).toHaveAttribute("aria-expanded", "true");
  // A search of spaces is empty too.
  await userEvent.fill(combobox("From"), "  ");
  await expect.poll(optionTexts).toHaveLength(PORTS.length);
  expect(activeText("From")).toBeUndefined();
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("From")).toHaveAttribute("aria-expanded", "true");
  await closeMenu("From");
  // Base UI's own highlight still applies: a field opens on its selected row.
  await openMenu("Stops");
  await expect.poll(() => activeText("Stops")).toBe("Canberra");
  expect(readTrip()).toStrictEqual(initial);
  expect(onSubmit).not.toHaveBeenCalled();
});

it("leaves an Enter that commits an IME composition to the input method, then searches the committed text", async () => {
  const onSubmit = vi.fn<() => void>();
  await mount(<TripHarness onSubmit={onSubmit} />);
  await openMenu("From");
  const enters: KeyboardEvent[] = [];
  input("From").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      enters.push(event);
    }
  });
  // Chromium composes through its input method API, as a Pinyin or Kana input method does.
  const session = cdp();
  await session.send("Input.imeSetComposition", { text: "b", selectionStart: 1, selectionEnd: 1 });
  await expect.element(combobox("From")).toHaveValue("b");
  // Rows wait for the committed text.
  expect(optionTexts()).toStrictEqual(["Auckland", "Adelaide", "Brisbane", "Canberra"]);
  // The input method's Enter arrives as key code 229 while the text is still composing.
  for (const type of ["rawKeyDown", "keyUp"] as const) {
    await session.send("Input.dispatchKeyEvent", {
      type,
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 229,
    });
  }
  expect(enters.map((event) => [event.isComposing, event.defaultPrevented])).toStrictEqual([
    [true, false],
  ]);
  await expect.element(combobox("From")).toHaveAttribute("aria-expanded", "true");
  expect(readTrip().from).toBeNull();
  await session.send("Input.insertText", { text: "b" });
  await expect.poll(optionTexts).toStrictEqual(["Brisbane", "Canberra"]);
  await expect.poll(() => activeText("From")).toBe("Brisbane");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readTrip().from).toBe("bne");
  expect(onSubmit).not.toHaveBeenCalled();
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
function overflowRows() {
  return [...document.querySelectorAll('[data-slot="popover-content"] li')].map(
    (row) => row.textContent,
  );
}
function removeButton(name: string) {
  return button(i18n.t("form.removeValue", { name }));
}

it("shows maxTagCount tags, folds the rest into +n and removes folded values in model order", async () => {
  await mount(
    <PaletteHarness initial={{ colours: ["red", "blue", "green", "orange"], favourite: null }} />,
  );
  expect(chipTexts()).toStrictEqual(["RED", "BLUE"]);
  const trigger = button(`Colours ${i18n.t("form.moreSelected", { count: 2 })}`);
  await expect.element(trigger).toHaveTextContent("+2");
  // Opening the list never opens the option menu.
  await userEvent.click(trigger);
  await expect.poll(overflowRows).toStrictEqual(["GREEN", "ORANGE"]);
  await expect.element(combobox("Colours")).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(removeButton("GREEN"));
  await expect.poll(() => readPalette().colours).toStrictEqual(["red", "blue", "orange"]);
  await expect.poll(overflowRows).toStrictEqual(["ORANGE"]);
  expect(overflowTrigger()?.textContent).toBe("+1");
  await userEvent.click(removeButton("ORANGE"));
  await expect.poll(() => readPalette().colours).toStrictEqual(["red", "blue"]);
  await expect.poll(overflowTrigger).toBeNull();
  await expect.element(combobox("Colours")).toHaveFocus();
  // A visible tag removes through its own button.
  await userEvent.click(removeButton("RED"));
  await expect.poll(() => readPalette().colours).toStrictEqual(["blue"]);
});

it("keeps a filtered multiple menu open, blocks additions at maxSelectedCount and clears to []", async () => {
  await mount(
    <PaletteHarness
      initial={{ colours: ["red", "blue", "green", "orange", "yellow"], favourite: null }}
    />,
  );
  await openMenu("Colours");
  // Above the limit, existing values stay and only selected rows remain available.
  await expect.element(option("INDIGO")).toHaveAttribute("aria-disabled", "true");
  await expect.element(option("RED")).not.toHaveAttribute("aria-disabled");
  await userEvent.click(option("INDIGO"), { force: true });
  expect(readPalette().colours).toHaveLength(5);
  await userEvent.click(option("RED"));
  await userEvent.click(option("YELLOW"));
  await expect.poll(() => readPalette().colours).toStrictEqual(["blue", "green", "orange"]);
  await userEvent.fill(combobox("Colours"), "in");
  await expect.poll(optionTexts).toStrictEqual(["INDIGO"]);
  await userEvent.click(option("INDIGO"));
  await expect
    .poll(() => readPalette().colours)
    .toStrictEqual(["blue", "green", "orange", "indigo"]);
  await expect.element(combobox("Colours")).toHaveAttribute("aria-expanded", "true");
  await expect.element(combobox("Colours")).toHaveValue("in");
  // Closing clears the search but keeps the selection, so reopening lists every option.
  await closeMenu("Colours");
  await expect.element(combobox("Colours")).toHaveValue("");
  await openMenu("Colours");
  await expect.poll(optionTexts).toHaveLength(TAGS.length);
  await closeMenu("Colours");
  await userEvent.click(button(`${i18n.t("form.clear")} Colours`));
  await expect.poll(() => readPalette().colours).toStrictEqual([]);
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
  await openMenu("Favourite");
  await userEvent.click(option("GREEN"));
  await expect.poll(() => calls).toStrictEqual(["green"]);
  expect(readPalette().favourite).toBeNull();
  isAllowed = true;
  await closeMenu("Favourite");
  await openMenu("Favourite");
  await userEvent.click(option("GREEN"));
  await expect.poll(() => readPalette().favourite).toBe("green");
  expect(calls).toStrictEqual(["green", "green"]);
});

type Ticket = {
  status: "open" | "closed";
  owner?: string;
  labels: string[];
  team: string | null;
};
let readTicket: () => Ticket;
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
  await expect.element(combobox("Status")).toHaveAttribute("readonly");
  await expect.element(combobox("Status")).toHaveValue("Open");
  await openMenu("Status");
  await userEvent.keyboard("zzz");
  await expect.element(combobox("Status")).toHaveValue("Open");
  expect(optionTexts()).toStrictEqual(["Open", "Closed"]);
  // Arrow keys move from the selected row to the next one.
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => activeText("Status")).toBe("Closed");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readTicket().status).toBe("closed");
  // A rich label shows its text in the single input.
  await expect.element(combobox("Status")).toHaveValue("Closed");
  // A declared undefined stays absent until the user chooses.
  expect(readTicket()).not.toHaveProperty("owner");
});

function selectionOf(element: HTMLInputElement): [number, number] {
  return [element.selectionStart ?? -1, element.selectionEnd ?? -1];
}
// Focus without a press on the input: clicking the field label, as the Form's error focus does.
async function focusByLabel(label: string) {
  await userEvent.click(page.getByText(label, { exact: true }));
}

it("selects a searchable single field's text on focus without a press, so typing searches from the start", async () => {
  const { unmount } = await mount(<TripHarness initial={{ from: "adl", stops: [] }} />);
  // Tab selects it, as the browser does too.
  await userEvent.tab();
  await expect.element(combobox("From")).toHaveFocus();
  await expect.element(combobox("From")).toHaveSelection("Adelaide");
  // Focus from the label selects it, where the browser itself would keep the old caret.
  input("From").setSelectionRange(3, 3);
  input("From").blur();
  await focusByLabel("From");
  await expect.element(combobox("From")).toHaveFocus();
  await expect.element(combobox("From")).toHaveSelection("Adelaide");
  expect(readTrip().from).toBe("adl");
  // Typing replaces the label and searches only the typed text, whose first enabled match is
  // highlighted and marked; Enter picks it.
  await userEvent.keyboard("b");
  await expect.element(combobox("From")).toHaveValue("b");
  await expect.poll(optionTexts).toStrictEqual(["Brisbane", "Canberra"]);
  await expect.poll(() => activeText("From")).toBe("Brisbane");
  expect(markTexts(option("Brisbane").element())).toStrictEqual(["B", "b"]);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readTrip().from).toBe("bne");
  await expect.element(combobox("From")).toHaveValue("Brisbane");
  // Coming back from another window is no new focus: the input stayed the page's focused element,
  // so the caret stays where it was. Headless Chromium has no second window, so the events a
  // window switch sends stand for it.
  const from = input("From");
  from.setSelectionRange(3, 3);
  from.dispatchEvent(new FocusEvent("blur"));
  from.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  from.dispatchEvent(new FocusEvent("focus"));
  from.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  expect(selectionOf(from)).toStrictEqual([3, 3]);
  await unmount();
  // A pick-only field's text stays unselected on the same focus.
  await mount(<TicketHarness initial={{ status: "open", labels: ["red"], team: null }} />);
  input("Status").setSelectionRange(1, 1);
  await focusByLabel("Status");
  await expect.element(combobox("Status")).toHaveFocus();
  expect(selectionOf(input("Status"))).toStrictEqual([1, 1]);
});

it("selects a single field's text at the press that focuses it, and later presses and arrow keys edit as usual", async () => {
  const { unmount } = await mount(<TripHarness initial={{ from: "adl", stops: [] }} />);
  // The press opens the menu, and once it clicks the whole text replaces the caret it placed.
  await userEvent.click(combobox("From"), { position: { x: 30, y: 10 } });
  await expect.element(combobox("From")).toHaveAttribute("aria-expanded", "true");
  await expect.element(combobox("From")).toHaveSelection("Adelaide");
  // Deleting the selected text edits the search, never the value, and closing without a choice
  // shows the label again.
  await userEvent.keyboard("{Backspace}");
  await expect.element(combobox("From")).toHaveValue("");
  expect(readTrip().from).toBe("adl");
  await closeMenu("From");
  await expect.element(combobox("From")).toHaveValue("Adelaide");
  // A later press on the focused input keeps the caret where it lands.
  await userEvent.click(combobox("From"), { position: { x: 30, y: 10 } });
  await expect.element(combobox("From")).toHaveAttribute("aria-expanded", "true");
  const from = input("From");
  const [caret] = selectionOf(from);
  expect(selectionOf(from)).toStrictEqual([caret, caret]);
  expect(caret).toBeGreaterThan(0);
  // The arrow keys keep their native caret movement.
  await userEvent.keyboard("{ArrowLeft}");
  expect(selectionOf(from)).toStrictEqual([caret - 1, caret - 1]);
  await userEvent.keyboard("{ArrowRight}");
  expect(selectionOf(from)).toStrictEqual([caret, caret]);
  await closeMenu("From");
  // After focus leaves, a press that drags over part of the text keeps that selection.
  from.blur();
  await userEvent.dragAndDrop(combobox("From"), combobox("From"), {
    sourcePosition: { x: 18, y: 10 },
    targetPosition: { x: 45, y: 10 },
  });
  await expect.element(combobox("From")).toHaveFocus();
  const [start, end] = selectionOf(from);
  expect(end).toBeGreaterThan(start);
  expect(end - start).toBeLessThan("Adelaide".length);
  expect(readTrip().from).toBe("adl");
  await closeMenu("From");
  await unmount();
  // Multiple and pick-only fields keep the caret where their focusing press lands.
  await mount(<TicketHarness initial={{ status: "open", labels: ["red"], team: null }} />);
  for (const label of ["Status", "Labels"]) {
    await userEvent.click(combobox(label), { position: { x: 4, y: 10 } });
    await expect.element(combobox(label)).toHaveFocus();
    expect(input(label).selectionStart).toBe(input(label).selectionEnd);
    await userEvent.keyboard("{Escape}");
  }
  expect(readTicket()).toMatchObject({ status: "open", labels: ["red"] });
});

it("shows labels, tags with an inspect-only +n and the muted dash when read-only", async () => {
  const { unmount } = await mount(
    <TicketHarness
      readOnly
      initial={{ status: "closed", labels: ["red", "blue", "green", "orange"], team: null }}
    />,
  );
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual(["Closed", empty, "REDBLUEGREEN+1", empty]);
  expect(document.querySelector(".tenon-form-read-only strong")?.textContent).toBe("Closed");
  const trigger = button(`Labels ${i18n.t("form.moreSelected", { count: 1 })}`);
  await userEvent.click(trigger);
  await expect.poll(overflowRows).toStrictEqual(["ORANGE"]);
  expect(document.querySelectorAll('[data-slot="popover-content"] button')).toHaveLength(0);
  await unmount();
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

it("disables editing, Clear, tag removal and the +n list", async () => {
  const { unmount } = await mount(
    <TicketHarness
      disabled
      initial={{ status: "open", labels: ["red", "blue", "green", "orange"], team: null }}
    />,
  );
  await expect.element(combobox("Status")).toBeDisabled();
  await expect.element(combobox("Labels")).toBeDisabled();
  const trigger = overflowTrigger();
  expect(trigger?.disabled).toBe(true);
  if (trigger) {
    await userEvent.click(trigger, { force: true });
  }
  await userEvent.click(combobox("Labels"), { force: true });
  await expect.element(combobox("Labels")).toHaveAttribute("aria-expanded", "false");
  expect(document.querySelector('[data-slot="popover-content"]')).toBeNull();
  expect(optionTexts()).toHaveLength(0);
  expect(readTicket().labels).toHaveLength(4);
  await unmount();
  // Clearable fields hide Clear and tag removal, as read-only display does, and each keeps its
  // chevron, disabled with the field.
  const initial: Profile = { ...DEFAULTS, city: "syd", tags: ["red", "blue"] };
  function ClearableHarness() {
    const form = useForm({ defaultValues: initial });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form} disabled>
        <TenonFormSelect name="city" label="City" options={CITIES} allowClear />
        <TenonFormSelect name="tags" label="Tags" multiple options={TAGS} allowClear />
      </TenonForm>
    );
  }
  await mount(<ClearableHarness />);
  expect(document.querySelectorAll('[data-slot="combobox-clear"]')).toHaveLength(0);
  expect(document.querySelectorAll('[data-slot="combobox-chip-remove"]')).toHaveLength(0);
  await expect.element(button("City")).toBeDisabled();
  await expect.element(button("Tags")).toBeDisabled();
  expect(chipTexts()).toStrictEqual(["RED", "BLUE"]);
  await expect.element(combobox("City")).toHaveValue("Sydney");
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
    // Settle a read, by default the latest, with the roles matching its search.
    answer(index = reads.length - 1) {
      const read = reads[index];
      if (!read) {
        throw new Error("No pending read");
      }
      read.resolve({
        items: ROLES.filter((role) => role.name.toLowerCase().includes(read.search.toLowerCase())),
      });
    },
    fail(index = reads.length - 1) {
      reads[index]?.reject(new Error("offline"));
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
  onSubmit,
}: {
  read: (search: string, page: number) => Promise<RolePage>;
  initial?: Assignment;
  resolveNames?: (ids: string[]) => Promise<{ value: string; label: string }[]>;
  readOnly?: boolean;
  enabled?: boolean | (() => boolean);
  virtual?: boolean;
  onSubmit?: () => void;
}) {
  const form = useForm({ defaultValues: initial, onSubmit: () => onSubmit?.() });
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
      <button type="submit">Save</button>
    </TenonForm>
  );
}
// The spinner of the Loading in a menu status; a failure's warning icon sits in the status itself.
function loadingSpinner(region: Element | null | undefined) {
  return region?.querySelector(":scope > span > svg");
}
function spinner() {
  return loadingSpinner(menuStatuses().at(0));
}

it("shows a terminal refine-search hint without requesting a fake next page", async () => {
  const read = vi.fn<(search: string, page: number) => Promise<RolePage>>(async () => ({
    items: ROLES,
    truncated: true,
  }));
  await mount(<AssignmentHarness read={read} />);
  await openMenu("Role");
  await expect.poll(optionTexts).toHaveLength(3);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsTruncated"));
  await userEvent.keyboard("{Enter}");
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0]).toStrictEqual(["", 1]);
});

it("reads the first page when the menu first opens and returns to it after closing", async () => {
  const onSubmit = vi.fn<() => void>();
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} onSubmit={onSubmit} />);
  expect(roles.reads).toHaveLength(0);
  await openMenu("Role");
  expect(roles.searches()).toStrictEqual([""]);
  await expect.poll(statusText).toBe(i18n.t("form.loadingOptions"));
  expect(spinner()).toBeTruthy();
  expect(optionTexts()).toHaveLength(0);
  // Enter while the first page loads neither submits the form nor closes the menu.
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "true");
  roles.answer();
  await expect.poll(optionTexts).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  expect(statusText()).toBe("");
  // Re-rendering with a rebuilt inline source keeps the same observer and reads nothing new.
  setNote("rerender");
  await expect.poll(() => readAssignment().note).toBe("rerender");
  expect(roles.reads).toHaveLength(1);
  await userEvent.fill(combobox("Role"), "edi");
  await expect.poll(roles.searches).toStrictEqual(["", "edi"]);
  roles.answer();
  await userEvent.click(option("Editor"));
  await expect.poll(() => readAssignment().roleId).toBe("r-editor");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "false");
  // The chosen name outlives its search page. Reopening shows the cached unsearched page at once;
  // whether it reads again is the source's freshness policy, here Query's default stale time.
  await expect.element(combobox("Role")).toHaveValue("Editor");
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  await openMenu("Role");
  expect(optionTexts()).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  await expect.poll(roles.searches).toStrictEqual(["", "edi", ""]);
  expect(onSubmit).not.toHaveBeenCalled();
});

it("waits for typing to pause, hides old rows at once and never shows placeholder rows", async () => {
  const onSubmit = vi.fn<() => void>();
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} onSubmit={onSubmit} />);
  await openMenu("Reviewers");
  roles.answer();
  await expect.poll(optionTexts).toHaveLength(3);
  await userEvent.fill(combobox("Reviewers"), "a");
  await userEvent.fill(combobox("Reviewers"), "au");
  // Typing shows text without a spinner and no rows from the earlier search.
  await expect.poll(optionTexts).toHaveLength(0);
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(spinner()).toBeFalsy();
  expect(roles.searches()).toStrictEqual([""]);
  // Enter while the search waits for typing to pause keeps the menu and submits nothing.
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(roles.searches).toStrictEqual(["", "au"]);
  // The request shows a spinner; keepPreviousData's rows from "" never become current.
  await expect.poll(spinner).toBeTruthy();
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(optionTexts()).toHaveLength(0);
  roles.answer();
  await expect.poll(optionTexts).toStrictEqual(["Auditor"]);
  // An answer for an older search never replaces the current rows.
  await userEvent.fill(combobox("Reviewers"), "ad");
  await expect.poll(roles.searches).toStrictEqual(["", "au", "ad"]);
  await userEvent.fill(combobox("Reviewers"), "zz");
  await expect.poll(roles.searches).toStrictEqual(["", "au", "ad", "zz"]);
  roles.answer(2);
  await expect.poll(statusText).toBe(i18n.t("form.searching"));
  expect(optionTexts()).toHaveLength(0);
  roles.answer();
  await expect.poll(emptyText).toBe(i18n.t("form.noMatchingOptions"));
  expect(onSubmit).not.toHaveBeenCalled();
});

it("starts an async search 300ms after the last keystroke", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  // The wait runs on the test clock, so neither a slow keystroke nor a busy machine moves it.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(combobox("Role"), "a");
  await vi.advanceTimersByTimeAsync(299);
  // Each keystroke restarts the wait, so the earlier text is never read.
  await userEvent.fill(combobox("Role"), "ad");
  await vi.advanceTimersByTimeAsync(299);
  expect(roles.searches()).toStrictEqual([""]);
  await vi.advanceTimersByTimeAsync(1);
  // A poll advances a fake clock, so the read is awaited on the real one.
  vi.useRealTimers();
  await expect.poll(roles.searches).toStrictEqual(["", "ad"]);
});

it("offers a failed first page's Retry as a list row that arrow keys reach and Enter presses", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  roles.fail();
  await expect.poll(statusText).toBe(i18n.t("form.optionsFailed"));
  // A list failure is not a successful empty result.
  expect(emptyText()).toBe("");
  expect(optionTexts()).toStrictEqual([i18n.t("form.retry")]);
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => activeText("Role")).toBe(i18n.t("form.retry"));
  await userEvent.keyboard("{Enter}");
  await expect.poll(roles.searches).toStrictEqual(["", ""]);
  // Pressing Retry writes nothing and keeps the menu open while the row gives way to progress.
  expect(readAssignment().roleId).toBeNull();
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "true");
  await expect.element(combobox("Role")).toHaveValue("");
  await expect.poll(statusText).toBe(i18n.t("form.loadingOptions"));
  expect(optionTexts()).toHaveLength(0);
  roles.answer();
  await expect.poll(optionTexts).toHaveLength(3);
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
    answer(names: string[], next: number | null, truncated = false) {
      const read = reads.at(-1);
      if (!read) {
        throw new Error("No pending read");
      }
      read.resolve({
        items: names.map((name) => ({ id: `r-${name.toLowerCase()}`, name })),
        next,
        truncated,
      });
    },
    fail() {
      reads.at(-1)?.reject(new Error("offline"));
    },
  };
}
// Enough 36px rows to scroll the menu's list, which shows about seven.
const LONG_PAGE = Array.from({ length: 20 }, (_, index) => `Role ${index}`);

it("reveals a first or later page's loading after Loading's delay, and a Retry's or typed search's at once", async () => {
  const roles = createRoleReads();
  const { unmount } = await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  // The first page loads on its own: its spinner keeps its place but stays hidden for 300ms, and
  // the menu's live region above the rows is the only one that holds its text.
  const firstLoading = await waitForElement(spinner);
  expect(isShown(firstLoading)).toBe(false);
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(menuStatuses()).toHaveLength(3);
  await expect.poll(() => isShown(spinner())).toBe(true);
  // Progress after a Retry press shows at once.
  roles.fail();
  await expect.poll(spinner).toBeFalsy();
  await userEvent.click(option(i18n.t("form.retry")));
  expect(isShown(await waitForElement(spinner))).toBe(true);
  expect(roles.searches()).toStrictEqual(["", ""]);
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(menuStatuses()).toHaveLength(3);
  roles.answer();
  await expect.poll(spinner).toBeFalsy();
  // A typed search shows "Searching…" while typing pauses, then its request's spinner at once.
  await userEvent.fill(combobox("Role"), "edi");
  await expect.poll(statusText).toBe(i18n.t("form.searching"));
  expect(spinner()).toBeFalsy();
  expect(isShown(await waitForElement(spinner))).toBe(true);
  // Query starts the settled search's read in an effect after the commit that shows its spinner.
  await expect.poll(roles.searches).toStrictEqual(["", "", "edi"]);
  expect(statusText()).toBe(i18n.t("form.searching"));
  roles.answer();
  await expect.poll(optionTexts).toStrictEqual(["Editor"]);
  await unmount();
  // A later page loads on its own below the rows, hidden for the same delay; a Retry's shows at
  // once.
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toHaveLength(LONG_PAGE.length);
  await scrollList("end");
  const listEndSpinner = () => loadingSpinner(listEndStatus());
  expect(isShown(await waitForElement(listEndSpinner))).toBe(false);
  expect(listEndStatusText()).toBe(i18n.t("form.loadingOptions"));
  expect(menuStatuses()).toHaveLength(3);
  await expect.poll(() => isShown(listEndSpinner())).toBe(true);
  pages.fail();
  await userEvent.click(option(i18n.t("form.retry")));
  expect(isShown(await waitForElement(listEndSpinner))).toBe(true);
  expect(pages.pages()).toStrictEqual([1, 2, 2]);
  // The page after the retried one loads on its own again, at the end the list still shows.
  pages.answer(["Owner"], 3);
  await expect.poll(pages.pages).toStrictEqual([1, 2, 2, 3]);
  expect(isShown(await waitForElement(listEndSpinner))).toBe(false);
});

it("highlights an async search's first row only once the rows of its settled search arrive", async () => {
  const onSubmit = vi.fn<() => void>();
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} onSubmit={onSubmit} />);
  await openMenu("Role");
  roles.answer();
  await expect.poll(optionTexts).toHaveLength(3);
  expect(activeText("Role")).toBeUndefined();
  // Neither the wait for typing to pause nor the request highlights a row.
  await userEvent.fill(combobox("Role"), "ad");
  expect(activeText("Role")).toBeUndefined();
  await expect.poll(roles.searches).toStrictEqual(["", "ad"]);
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(activeText("Role")).toBeUndefined();
  roles.answer();
  await expect.poll(() => activeText("Role")).toBe("Administrator");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => readAssignment().roleId).toBe("r-admin");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "false");
  // A failed search offers only its Retry row, which is never highlighted for it.
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  await openMenu("Role");
  await userEvent.fill(combobox("Role"), "edi");
  await expect.poll(() => roles.searches().at(-1)).toBe("edi");
  roles.fail();
  await expect.poll(optionTexts).toStrictEqual([i18n.t("form.retry")]);
  expect(activeText("Role")).toBeUndefined();
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "true");
  expect(roles.reads.filter((read) => read.search === "edi")).toHaveLength(1);
  expect(onSubmit).not.toHaveBeenCalled();
});

it("highlights a settled async search again when its text is typed away and back before the wait ends", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  roles.answer();
  await userEvent.fill(combobox("Role"), "i");
  await expect.poll(roles.searches).toStrictEqual(["", "i"]);
  roles.answer();
  await expect.poll(() => activeText("Role")).toBe("Administrator");
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => activeText("Role")).toBe("Editor");
  // The edit hides the rows while it waits; typing back returns the settled rows at once, and
  // their first row is highlighted again rather than left without a highlight. The wait runs on
  // the test clock, so a slow keystroke cannot end it.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(combobox("Role"), "ix");
  await vi.advanceTimersByTimeAsync(299);
  expect(optionTexts()).toHaveLength(0);
  await userEvent.fill(combobox("Role"), "i");
  // A poll advances a fake clock, so the rows are awaited on the real one.
  vi.useRealTimers();
  await expect.poll(optionTexts).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  await expect.poll(() => activeText("Role")).toBe("Administrator");
  expect(roles.searches()).toStrictEqual(["", "i"]);
});

it("reads a source only while its menu is open and its own enabled allows it", async () => {
  const roles = createRoleReads();
  const { unmount } = await mount(<AssignmentHarness read={roles.read} enabled={false} />);
  await openMenu("Role");
  await expect.poll(statusText).toBe(i18n.t("form.optionsNotLoaded"));
  expect(roles.reads).toHaveLength(0);
  expect(spinner()).toBeFalsy();
  expect(optionTexts()).toHaveLength(0);
  expect(emptyText()).toBe("");
  await unmount();
  // TanStack's function form passes through unchanged.
  const disabled = await mount(<AssignmentHarness read={roles.read} enabled={() => false} />);
  await openMenu("Reviewers");
  await expect.poll(statusText).toBe(i18n.t("form.optionsNotLoaded"));
  expect(roles.reads).toHaveLength(0);
  expect(spinner()).toBeFalsy();
  disabled.queryClient.setQueryData(["select-test-roles", "", 1], { items: [], next: null });
  await expect.poll(emptyText).toBe(i18n.t("form.noMatchingOptions"));
  expect(statusText()).not.toContain(i18n.t("form.optionsNotLoaded"));
  // A cached first page shows; the page after it cannot load, so no later-page progress shows
  // although its one row leaves the list short.
  disabled.queryClient.setQueryData(["select-test-roles", "", 1], {
    items: [{ id: "cached", name: "Cached" }],
    next: 2,
  });
  await expect.poll(optionTexts).toStrictEqual(["Cached"]);
  expect(listEndStatusText()).toBe("");
  expect(loadingSpinner(listEndStatus())).toBeFalsy();
  expect(roles.reads).toHaveLength(0);
  await disabled.unmount();
  await mount(<AssignmentHarness read={roles.read} enabled={() => true} />);
  expect(roles.reads).toHaveLength(0);
  await openMenu("Reviewers");
  expect(roles.searches()).toStrictEqual([""]);
});

it("leaves out async rows without text instead of failing", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Role");
  pages.answer(["Admin", "  ", "Editor"], null);
  await expect.poll(optionTexts).toStrictEqual(["Admin", "Editor"]);
});

it("loads the next page near the list's end and keeps every loaded page, each value once", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toStrictEqual(LONG_PAGE);
  expect(listEndStatusText()).toBe("");
  // Far from the end, scrolling reads nothing; within reach of it, the next page loads once.
  await scrollList(100);
  expect(pages.pages()).toStrictEqual([1]);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.loadingOptions"));
  expect(loadingSpinner(listEndStatus())).toBeTruthy();
  // Loaded rows stay selectable while it loads.
  await userEvent.click(option("Role 18"));
  await expect.poll(() => readAssignment().reviewerIds).toStrictEqual(["r-role 18"]);
  pages.answer(["Role 19", "Owner"], null);
  // A value repeated on a later page keeps its first position, and the end shows below the rows.
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.endOfOptions"));
  expect(loadingSpinner(listEndStatus())).toBeFalsy();
  await scrollList(0);
  await scrollList("end");
  expect(pages.pages()).toStrictEqual([1, 2]);
});

it("keeps loading while rows do not fill the list, and as arrow keys reach its end", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Role");
  // One row leaves the list without a scrollbar, so the next page loads at once.
  pages.answer(["Admin"], 2);
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  const secondPage = LONG_PAGE.slice(0, 9);
  pages.answer(secondPage, 3);
  await expect.poll(optionTexts).toStrictEqual(["Admin", ...secondPage]);
  expect(pages.pages()).toStrictEqual([1, 2]);
  await userEvent.keyboard("{ArrowDown}".repeat(3));
  await expect.poll(() => activeText("Role")).toBe("Role 1");
  expect(pages.pages()).toStrictEqual([1, 2]);
  await userEvent.keyboard("{ArrowDown}".repeat(7));
  await expect.poll(() => activeText("Role")).toBe("Role 8");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 3]);
});

it("keeps rows selectable when a later page fails and retries only that page from its row", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toHaveLength(LONG_PAGE.length);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  pages.fail();
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsFailed"));
  expect(optionTexts()).toStrictEqual([...LONG_PAGE, i18n.t("form.retry")]);
  // Scrolling never retries on its own.
  await scrollList(0);
  await scrollList("end");
  expect(pages.pages()).toStrictEqual([1, 2]);
  await userEvent.click(option("Role 19"));
  await expect.poll(() => readAssignment().reviewerIds).toStrictEqual(["r-role 19"]);
  // Retry reads the failed page alone, adds no tag and keeps the menu open.
  await userEvent.click(option(i18n.t("form.retry")));
  await expect.poll(pages.pages).toStrictEqual([1, 2, 2]);
  expect(readAssignment().reviewerIds).toStrictEqual(["r-role 19"]);
  expect(chipTexts()).toStrictEqual(["Role 19"]);
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(listEndStatusText).toBe(i18n.t("form.loadingOptions"));
  pages.answer(["Owner"], null);
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.endOfOptions"));
});

it("stops with a source error, not the end, when a page leads back to one already read", async () => {
  const pages = createPageReads();
  const { unmount } = await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  // One row leaves the list short, so the next page loads on its own.
  pages.answer(["Admin"], 2);
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  pages.answer(["Editor"], 2);
  await expect.poll(optionTexts).toStrictEqual(["Admin", "Editor"]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsFailed"));
  expect(pages.pages()).toStrictEqual([1, 2]);
  await unmount();
  // A token back to the first page, whose null token the source reads as page 1, also stops.
  const cycle = createPageReads();
  await mount(<AssignmentHarness read={cycle.read} />);
  await openMenu("Reviewers");
  cycle.answer(["Admin"], 2);
  await expect.poll(cycle.pages).toStrictEqual([1, 2]);
  cycle.answer(["Editor"], 1);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsFailed"));
  expect(cycle.pages()).toStrictEqual([1, 2]);
  // Retrying cannot repair the source, so no Retry row is offered.
  expect(optionTexts()).toStrictEqual(["Admin", "Editor"]);
});

it("starts again from the first page on a new opening or a search typed back, never the later pages", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toHaveLength(LONG_PAGE.length);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  pages.answer(["Owner"], null);
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  await closeMenu("Reviewers");
  // The cached first page shows at once without the later one; Query's default freshness reads
  // the first page again, never the second.
  await openMenu("Reviewers");
  expect(optionTexts()).toStrictEqual(LONG_PAGE);
  expect(listEndStatusText()).toBe("");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1]);
  pages.answer(LONG_PAGE, 2);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1, 2]);
  pages.answer(["Owner"], null);
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  // A search typed back to the earlier one starts again from its cached first page.
  await userEvent.fill(combobox("Reviewers"), "x");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1, 2, 1]);
  pages.answer(["Auditor"], null);
  await expect.poll(optionTexts).toStrictEqual(["Auditor"]);
  await userEvent.fill(combobox("Reviewers"), "");
  await expect.poll(optionTexts).toStrictEqual(LONG_PAGE);
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1, 2, 1, 1]);
  pages.answer(LONG_PAGE, 2);
  await expect.poll(listEndStatusText).toBe("");
  expect(optionTexts()).toStrictEqual(LONG_PAGE);
  expect(pages.pages()).toStrictEqual([1, 2, 1, 2, 1, 1]);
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
    readIds: () => reads.map((read) => read.ids),
  };
}
// What a tag or read-only name shows for a value it cannot name: "Name unavailable", the dot that
// screen readers skip and the value's short reference.
function unnamedText(reference: string) {
  return `${i18n.t("form.nameUnavailable")}·${reference}`;
}
function nameRetries() {
  return document.querySelectorAll<HTMLButtonElement>(
    `button[aria-label="${i18n.t("form.retryNames")}"]`,
  );
}

it("names known values at once and asks the resolver only for missing values, before any list read", async () => {
  const roles = createRoleReads();
  const names = createNameReads();
  const { unmount } = await mount(
    <AssignmentHarness
      read={roles.read}
      initial={{ roleId: null, reviewerIds: ["r-gone", "r-old"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  expect(roles.reads).toHaveLength(0);
  await expect.poll(names.readIds).toStrictEqual([["r-gone", "r-old"]]);
  // A name still loading shows no reference.
  const loading = i18n.t("form.loadingName");
  expect(chipTexts()).toStrictEqual([loading, loading]);
  names.reads[0]?.resolve([{ value: "r-old", label: "Former editor" }]);
  // A value the successful read did not return stays selected as unavailable, with no Retry.
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-gone"), "Former editor"]);
  expect(nameRetries()).toHaveLength(0);
  expect(readAssignment().reviewerIds).toStrictEqual(["r-gone", "r-old"]);
  // A value chosen from the list is named by it and asks the resolver nothing.
  await openMenu("Reviewers");
  roles.answer();
  await userEvent.click(option("Auditor"));
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-gone"), "Former editor", "Auditor"]);
  expect(names.reads).toHaveLength(1);
  await unmount();
  // A single field shows the name state as its input text until the resolver names it.
  const single = createNameReads();
  const singleInitial: Pick<Assignment, "roleId"> = { roleId: "r-x" };
  function SingleHarness() {
    const form = useForm({ defaultValues: singleInitial });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormSelect name="roleId" label="Role" options={[]} selectedOptions={single.resolve} />
      </TenonForm>
    );
  }
  await mount(<SingleHarness />);
  await expect.poll(single.readIds).toStrictEqual([["r-x"]]);
  await expect.element(combobox("Role")).toHaveValue(i18n.t("form.loadingName"));
  single.reads[0]?.resolve([{ value: "r-x", label: "Role X" }]);
  await expect.element(combobox("Role")).toHaveValue("Role X");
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
  await expect.poll(names.readIds).toStrictEqual([["r-a"]]);
  setReviewers(["r-a", "r-b"]);
  await expect.poll(names.readIds).toStrictEqual([["r-a"], ["r-a", "r-b"]]);
  names.reads[0]?.resolve([{ value: "r-a", label: "Stale A" }]);
  names.reads[1]?.reject(new Error("offline"));
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-a"), unnamedText("r-b")]);
  expect(nameRetries()).toHaveLength(1);
  expect(readAssignment().reviewerIds).toStrictEqual(["r-a", "r-b"]);
  // Retry needs no open menu and reads only the values that failed.
  setReviewers(["r-b"]);
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-b")]);
  await userEvent.click(button(i18n.t("form.retryNames")));
  await expect.poll(names.readIds).toStrictEqual([["r-a"], ["r-a", "r-b"], ["r-b"]]);
  expect(nameRetries()).toHaveLength(0);
  names.reads[2]?.resolve([{ value: "r-b", label: "Role B" }]);
  await expect.poll(chipTexts).toStrictEqual(["Role B"]);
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
  // Names loading for the first time are silent.
  await expect.poll(names.readIds).toStrictEqual([["r-a", "r-b"]]);
  expect(nameStatusText("Reviewers")).toBe("");
  names.reads[0]?.reject(new Error("offline"));
  await expect.poll(() => nameStatusText("Reviewers")).toBe(i18n.t("form.nameUnavailable"));
  // Pressing Retry from the keyboard removes it, and focus moves to the input without opening it.
  button(i18n.t("form.retryNames")).element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(nameRetries).toHaveLength(0);
  await expect.element(combobox("Reviewers")).toHaveFocus();
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "false");
  expect(nameStatusText("Reviewers")).toBe("");
  // The recovered name is announced, and so is a value the read still could not name.
  names.reads[1]?.resolve([{ value: "r-a", label: "Role A" }]);
  await expect.poll(chipTexts).toStrictEqual(["Role A", unnamedText("r-b")]);
  await expect
    .poll(() => nameStatusText("Reviewers"))
    .toBe(`Role A and ${i18n.t("form.nameUnavailable")}`);
  expect(readAssignment().reviewerIds).toStrictEqual(["r-a", "r-b"]);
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
  const { unmount } = await mount(<NamesHarness />);
  const role = input("Role");
  // The part of a tag sighted users see.
  const chipName = () => document.querySelector('[data-slot="combobox-chip"] [aria-hidden="true"]');
  const loadingName = i18n.t("form.loadingName");
  // A tag's loading name keeps its place but stays hidden for 300ms, and a single input's text
  // stays clear for the same delay.
  expect(isShown(await waitForElement(chipName))).toBe(false);
  expect(isTextClear(role)).toBe(true);
  expect(role.value).toBe(loadingName);
  await expect.poll(names.readIds).toStrictEqual([["r-x"], ["r-a"]]);
  expect(chipTexts()).toStrictEqual([loadingName]);
  await expect.poll(() => isShown(chipName())).toBe(true);
  await expect.poll(() => isTextClear(role)).toBe(false);
  // Screen readers find the tag's text once, and nothing announces it: Loading adds no live region
  // beside each field's own names region, which stays silent while names load.
  expect(chipName()?.textContent).toBe(loadingName);
  expect(document.querySelector('[data-slot="combobox-chip"] .sr-only')?.textContent).toBe(
    loadingName,
  );
  expect(document.querySelectorAll('.tenon-form-select [role="status"]')).toHaveLength(2);
  expect(nameStatusText("Reviewers")).toBe("");
  // Names a Retry press reads again show their loading at once, still silently.
  for (const read of names.reads) {
    read.reject(new Error("offline"));
  }
  await expect.poll(nameRetries).toHaveLength(2);
  for (const retry of nameRetries()) {
    await userEvent.click(retry);
  }
  await expect.poll(names.readIds).toStrictEqual([["r-x"], ["r-a"], ["r-x"], ["r-a"]]);
  expect(isShown(await waitForElement(chipName))).toBe(true);
  expect(chipTexts()).toStrictEqual([loadingName]);
  expect(role.value).toBe(loadingName);
  expect(isTextClear(role)).toBe(false);
  expect(nameStatusText("Reviewers")).toBe("");
  names.reads[2]?.resolve([{ value: "r-x", label: "Role X" }]);
  names.reads[3]?.resolve([{ value: "r-a", label: "Role A" }]);
  await expect.poll(chipTexts).toStrictEqual(["Role A"]);
  await expect.element(combobox("Role")).toHaveValue("Role X");
  // Read-only display delays names read on its own as well.
  await unmount();
  await mount(<NamesHarness readOnly />);
  const regionNames = () =>
    [...document.querySelectorAll(".tenon-form-read-only")].map((region) =>
      region.querySelector('[aria-hidden="true"]'),
    );
  await vi.waitFor(() => expect(regionNames().every(Boolean)).toBe(true));
  expect(regionNames().map(isShown)).toStrictEqual([false, false]);
  await expect.poll(() => regionNames().map(isShown)).toStrictEqual([true, true]);
});

it("resolves names and offers Retry in read-only display too", async () => {
  const names = createNameReads();
  const { unmount } = await mount(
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
  await expect.element(page.getByRole("group", { name: "Role" })).toBeVisible();
  await expect.element(page.getByRole("group", { name: "Reviewers" })).toBeVisible();
  expect(document.querySelectorAll('.tenon-form-read-only [role="group"]')).toHaveLength(0);
  await unmount();
  await mount(
    <AssignmentHarness
      readOnly
      read={createRoleReads().read}
      initial={{ roleId: null, reviewerIds: ["r-x"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  await expect.poll(names.readIds).toStrictEqual([["r-x"]]);
  names.reads[0]?.reject(new Error("offline"));
  await expect
    .poll(readOnlyTexts)
    .toStrictEqual([empty, `${unnamedText("r-x")}${i18n.t("form.retry")}`]);
  // Pressing Retry from the keyboard removes it, and focus moves to the value group it leaves,
  // which stays outside the Tab order.
  button(i18n.t("form.retryNames")).element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(nameRetries).toHaveLength(0);
  const reviewers = page.getByRole("group", { name: "Reviewers" });
  await expect.element(reviewers).toHaveFocus();
  await expect.element(reviewers).toHaveAttribute("tabindex", "-1");
  names.reads[1]?.resolve([{ value: "r-x", label: "Role X" }]);
  await expect.poll(readOnlyTexts).toStrictEqual([empty, "Role X"]);
  // The display's polite status announces the recovered name.
  await expect
    .poll(() => readStatus(reviewers.element().querySelector('[role="status"]')))
    .toBe("Role X");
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

it("tells unnamed values apart by their short reference in tags, remove names, inputs and read-only display", async () => {
  const { unmount } = await mount(<UnnamedHarness />);
  const unavailable = i18n.t("form.nameUnavailable");
  // Two long IDs show their different tails, with the full value on hover.
  expect(chipTexts()).toStrictEqual([unnamedText("…3c4d5e6f"), unnamedText("…7d6c5b4a")]);
  expect(
    [...document.querySelectorAll('[data-slot="combobox-chip"] [title]')].map((reference) =>
      reference.getAttribute("title"),
    ),
  ).toStrictEqual(MEMBER_IDS.slice(0, 2));
  // Remove buttons read the tag without its hidden dot, so each names a different value.
  await expect.element(removeButton(`${unavailable} …3c4d5e6f`)).toBeVisible();
  await expect.element(removeButton(`${unavailable} …7d6c5b4a`)).toBeVisible();
  // "+n" lists a short ID whole and names its remove button by it.
  await userEvent.click(button(`Members ${i18n.t("form.moreSelected", { count: 1 })}`));
  await expect.poll(overflowRows).toStrictEqual([unnamedText("r-x")]);
  await expect.element(removeButton(`${unavailable} r-x`)).toBeVisible();
  // A single input shows the tag's text, numbers and booleans as written and the empty string
  // quoted, so its reference is never blank.
  await expect.element(combobox("Owner")).toHaveValue(`${unavailable} · …2e3f4a5b`);
  await expect.element(combobox("Rank")).toHaveValue(`${unavailable} · 7`);
  await expect.element(combobox("Listed")).toHaveValue(`${unavailable} · false`);
  await expect.element(combobox("Code")).toHaveValue(`${unavailable} · ""`);
  await unmount();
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
// The text of each search mark inside an element, in document order.
function markTexts(element: ParentNode = document) {
  return [...element.querySelectorAll("mark")].map((mark) => mark.textContent);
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
  expect(readAssignment().reviewerIds).toStrictEqual([]);
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "true");
  pages.answer(["Role 10", "Role 11"], null);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.endOfOptions"));
  expect(optionTexts()).not.toContain(i18n.t("form.retry"));
  await scrollList("end");
  await userEvent.click(option("Role 11"));
  await expect.poll(() => readAssignment().reviewerIds).toStrictEqual(["r-role 11"]);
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
