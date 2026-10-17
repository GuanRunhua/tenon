// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import type {
  ReferenceOption,
  ReferenceOptionsResult,
  ReferenceSource,
} from "../../types/tenon-table.types.ts";
import { ReferencePicker } from "./reference-picker.tsx";

const ADA = "019a17e4-3c4b-7000-8000-00000000a0a1";
const GRACE = "019a17e4-3c4b-7000-8000-00000000b0b2";
const ALAN = "019a17e4-3c4b-7000-8000-00000000c0c3";
const UNKNOWN = "019a17e4-3c4b-7000-8000-0000deadbeef";
const PEOPLE: readonly ReferenceOption[] = [
  { id: ADA, label: "Ada Lovelace", description: "ada@example.test" },
  { id: GRACE, label: "Grace Hopper", description: "grace@example.test" },
  { id: ALAN, label: "Alan Turing", description: "alan@example.test", deleted: true },
];
let root: Root | undefined;
let requested: string[] = [];
let failure: unknown;
const refetch = vi.fn<() => void>();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  requested = [];
  failure = undefined;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// A page-shaped source: one settled keyword per read, matching names case-insensitively.
function useFixtureOptions(keyword: string): ReferenceOptionsResult {
  if (requested.at(-1) !== keyword) {
    requested.push(keyword);
  }
  const options = PEOPLE.filter((person) =>
    person.label.toLowerCase().includes(keyword.toLowerCase()),
  );
  return {
    options: failure ? [] : options,
    isLoading: false,
    isError: failure !== undefined,
    error: failure,
    hasMore: keyword === "",
    refetch,
  };
}
const SOURCE: ReferenceSource = { useOptions: useFixtureOptions };

// The owner holds the ID set, as ordinary filters and condition rules do.
async function mountPicker({
  initial = [],
  resolveOption,
}: { initial?: string[]; resolveOption?: (id: string) => ReferenceOption } = {}) {
  const onChange = vi.fn<(value: string[]) => void>();
  const onPick = vi.fn<(options: readonly ReferenceOption[]) => void>();
  const i18n = createI18n();
  function Owner() {
    const [value, setValue] = useState(initial);
    return (
      <ReferencePicker
        source={SOURCE}
        label="Actor"
        value={value}
        resolveOption={resolveOption}
        onPick={onPick}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <Owner />
      </I18nextProvider>,
    ),
  );
  return { container, i18n, onChange, onPick };
}

function getTrigger(container: HTMLElement) {
  const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Actor"]');
  if (!trigger) {
    throw new Error("Expected the reference trigger");
  }
  return trigger;
}

async function open(container: HTMLElement) {
  const trigger = getTrigger(container);
  await act(async () => trigger.click());
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Search Actor"]');
  if (!input) {
    throw new Error("Expected the search input inside the popup");
  }
  return input;
}

// Base UI pads its live region's first mutation with a word joiner so it is announced.
function statusText() {
  return document.querySelector('[role="status"]')?.textContent?.replaceAll("\u2060", "");
}

function options() {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

function option(text: string) {
  const match = options().find((item) => item.textContent?.startsWith(text));
  if (!match) {
    throw new Error(`Expected option: ${text}`);
  }
  return match;
}

// Native value events exercise the Base UI input rather than the owner's state.
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("names the combobox, lists name, description and deleted marker, and announces more results", async () => {
  const fixture = await mountPicker();
  const trigger = getTrigger(fixture.container);
  expect(trigger.getAttribute("role")).toBe("combobox");
  expect(trigger.getAttribute("type")).toBe("button");
  expect(trigger.textContent).toBe("Actor: All");
  const input = await open(fixture.container);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  await vi.waitFor(() => expect(document.activeElement).toBe(input));
  expect(input.placeholder).toBe("Search Actor");
  expect(options().map((item) => item.textContent)).toStrictEqual([
    "Ada Lovelaceada@example.test",
    "Grace Hoppergrace@example.test",
    "Alan Turingalan@example.testDeleted",
  ]);
  expect(statusText()).toBe("More matches exist. Refine your search.");
  await act(async () => fixture.i18n.changeLanguage("zh-CN"));
  expect(option("Alan Turing").textContent).toContain("已删除");
  expect(input.getAttribute("aria-label")).toBe("搜索Actor");
});

it("searches with the settled keyword only and selects several matches", async () => {
  const fixture = await mountPicker();
  const input = await open(fixture.container);
  await type(input, "g");
  await type(input, "gr");
  await type(input, "gra");
  expect(statusText()).toBe("Loading…");
  await vi.waitFor(() => expect(requested.at(-1)).toBe("gra"));
  expect(requested).toStrictEqual(["", "gra"]);
  expect(options().map((item) => item.textContent)).toStrictEqual([
    "Grace Hoppergrace@example.test",
  ]);
  await act(async () => option("Grace Hopper").click());
  expect(fixture.onChange).toHaveBeenLastCalledWith([GRACE]);
  expect(fixture.onPick).toHaveBeenLastCalledWith([PEOPLE[1]]);
  // Base UI clears the query after a press; the unfiltered list keeps the selection checked.
  await vi.waitFor(() => expect(requested.at(-1)).toBe(""));
  expect(option("Grace Hopper").getAttribute("aria-selected")).toBe("true");
  await act(async () => option("Ada Lovelace").click());
  expect(fixture.onChange).toHaveBeenLastCalledWith([GRACE, ADA]);
  expect(getTrigger(fixture.container).textContent).toBe("Grace Hopper, Ada Lovelace");
  await act(async () => option("Grace Hopper").click());
  expect(fixture.onChange).toHaveBeenLastCalledWith([ADA]);
  expect(fixture.onPick).toHaveBeenCalledTimes(2);
});

it("supports keyboard selection and returns focus to the trigger on Escape", async () => {
  const fixture = await mountPicker();
  const trigger = getTrigger(fixture.container);
  const input = await open(fixture.container);
  await vi.waitFor(() => expect(document.activeElement).toBe(input));
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })),
  );
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  expect(fixture.onChange).toHaveBeenLastCalledWith([ADA]);
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("labels selections from results, the owner's labels or a short ID and keeps them removable", async () => {
  const fixture = await mountPicker({
    initial: [GRACE, UNKNOWN, "019a17e4-3c4b-7000-8000-00000000f00d"],
    resolveOption: (id) =>
      id === "019a17e4-3c4b-7000-8000-00000000f00d"
        ? { id, label: "Remembered Rhea", deleted: true }
        : { id, label: `…${id.slice(-8)}` },
  });
  await vi.waitFor(() =>
    expect(getTrigger(fixture.container).textContent).toBe(
      "Grace Hopper, …deadbeef, Remembered Rhea",
    ),
  );
  await open(fixture.container);
  expect(options().map((item) => item.textContent)).toStrictEqual([
    "…deadbeef",
    "Remembered RheaDeleted",
    "Ada Lovelaceada@example.test",
    "Grace Hoppergrace@example.test",
    "Alan Turingalan@example.testDeleted",
  ]);
  await act(async () => option("…deadbeef").click());
  expect(fixture.onChange).toHaveBeenLastCalledWith([
    GRACE,
    "019a17e4-3c4b-7000-8000-00000000f00d",
  ]);
  expect(fixture.onPick).not.toHaveBeenCalled();
});

it("falls back to a short ID without owner labels", async () => {
  const fixture = await mountPicker({ initial: [UNKNOWN] });
  expect(getTrigger(fixture.container).textContent).toBe("…deadbeef");
});

it("shows a read failure with retry instead of an empty result", async () => {
  failure = new TenonRemoteException({ ...TENON_ERRORS.FORBIDDEN, data: undefined });
  const fixture = await mountPicker();
  await open(fixture.container);
  expect(statusText()).toBe(fixture.i18n.t("common:errors.forbidden"));
  expect(document.body.textContent).not.toContain("No matches");
  const retry = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Try again",
  );
  await act(async () => retry?.click());
  expect(refetch).toHaveBeenCalledOnce();
});

it("reports no matches for an empty successful search", async () => {
  const fixture = await mountPicker();
  const input = await open(fixture.container);
  await type(input, "nobody");
  await vi.waitFor(() => expect(requested.at(-1)).toBe("nobody"));
  expect(options()).toHaveLength(0);
  expect(document.body.textContent).toContain("No matches");
  expect(fixture.onChange).not.toHaveBeenCalled();
});
