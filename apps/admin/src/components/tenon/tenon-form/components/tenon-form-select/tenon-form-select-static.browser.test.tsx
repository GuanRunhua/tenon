import { useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import {
  activeText,
  button,
  chipTexts,
  CITIES,
  closeMenu,
  combobox,
  emptyText,
  i18n,
  input,
  LEVELS,
  markTexts,
  mount,
  openMenu,
  option,
  optionTexts,
  overflowRows,
  overflowTrigger,
  readOnlyTexts,
  removeButton,
  resetSelectHarness,
  statusText,
  TAGS,
} from "#test/select-form.tsx";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

type Profile = {
  city: string | null;
  level: 0 | 1 | 2;
  isPublic: boolean | null;
  code: string;
  tags: string[];
};
const DEFAULTS: Profile = { city: null, level: 0, isPublic: false, code: "", tags: [] };
const VISIBILITY = [
  { value: false, label: "Private" },
  { value: true, label: "Public" },
];
const CODES = [
  { value: "", label: "Unassigned" },
  { value: "a", label: "Alpha" },
];
let readValues: () => Profile;
let setCity: (city: string | null) => void;
let setTags: (tags: string[]) => void;

afterEach(resetSelectHarness);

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

it("never exposes a chevron as a second combobox, not even while its input mounts", async () => {
  const roleChanges: (string | null)[] = [];
  const observer = new MutationObserver((records) => {
    roleChanges.push(...records.map((record) => record.oldValue));
  });
  observer.observe(document.body, {
    subtree: true,
    attributeFilter: ["role"],
    attributeOldValue: true,
  });
  await mount(<StaticHarness />);
  await expect.element(combobox("City")).toBeVisible();
  observer.disconnect();
  expect(roleChanges).not.toContain("combobox");
});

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
