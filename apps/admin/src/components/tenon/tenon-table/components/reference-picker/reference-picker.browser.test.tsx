import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
  queryOptions,
} from "@tanstack/react-query";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { createReferenceSource } from "../../factories/reference-source.factory.ts";
import type { ReferenceOption, ReferenceSource } from "../../types/tenon-table.types.ts";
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
let requested: string[] = [];
let failure: unknown;
beforeEach(() => {
  requested = [];
  failure = undefined;
});

// The fixture uses real Query ownership and leaves request timing to the mounted picker.
function createFixtureSource() {
  return createReferenceSource({
    getQueryOptions: ({ search }) =>
      queryOptions({
        queryKey: ["reference-picker-fixture", search],
        queryFn: async () => {
          requested.push(search);
          if (failure !== undefined) {
            throw failure;
          }
          return {
            options: PEOPLE.filter((person) =>
              person.label.toLowerCase().includes(search.toLowerCase()),
            ),
            isTruncated: search === "",
          };
        },
        staleTime: Infinity,
        retry: false,
      }),
    transform: (page) => page,
  });
}

// The owner holds the ID set, as ordinary filters and condition rules do.
async function mountPicker({
  initial = [],
  resolveOption,
  source = createFixtureSource(),
}: {
  source?: ReferenceSource;
  initial?: string[];
  resolveOption?: (id: string) => ReferenceOption;
} = {}) {
  const onChange = vi.fn<(value: string[]) => void>();
  const onPick = vi.fn<(options: readonly ReferenceOption[]) => void>();
  const i18n = createI18n();
  const client = new QueryClient();
  function Owner() {
    const [value, setValue] = useState(initial);
    return (
      <ReferencePicker
        source={source}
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
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <Owner />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return { i18n, onChange, onPick, client };
}

const trigger = page.getByRole("combobox", { name: "Actor", exact: true });
const search = page.getByLabelText("Search Actor", { exact: true });

async function open() {
  await userEvent.click(trigger);
  await expect.element(search).toBeVisible();
}

// Base UI pads its live region's first mutation with a word joiner so it is announced.
function statusText() {
  return document.querySelector('[role="status"]')?.textContent?.replaceAll("⁠", "");
}

function optionTexts() {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')].map(
    (item) => item.textContent,
  );
}

// An option's name starts with its label; its description and deleted marker follow.
function option(label: string) {
  return page.getByRole("option", { name: new RegExp(`^${label}`) });
}

it("names the combobox, lists name, description and deleted marker, and announces more results", async () => {
  const fixture = await mountPicker();
  await expect.element(trigger).toHaveAttribute("type", "button");
  await expect.element(trigger).toHaveTextContent("Actor: All");
  await open();
  await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
  await expect.element(search).toHaveFocus();
  await expect.element(search).toHaveAttribute("placeholder", "Search Actor");
  await expect
    .poll(optionTexts)
    .toStrictEqual([
      "Ada Lovelaceada@example.test",
      "Grace Hoppergrace@example.test",
      "Alan Turingalan@example.testDeleted",
    ]);
  await expect.poll(statusText).toBe("More matches exist. Refine your search.");
  await fixture.i18n.changeLanguage("zh-CN");
  await expect.element(option("Alan Turing")).toMatchTextContent(/已删除/);
  await expect.element(page.getByLabelText("搜索Actor", { exact: true })).toBeVisible();
});

it("searches with the settled keyword only and selects several matches", async () => {
  const fixture = await mountPicker();
  await open();
  await expect.poll(() => requested).toStrictEqual([""]);
  await userEvent.type(search, "gra");
  expect(statusText()).toBe("Loading…");
  await expect.poll(() => requested.at(-1)).toBe("gra");
  expect(requested).toStrictEqual(["", "gra"]);
  await expect.poll(optionTexts).toStrictEqual(["Grace Hoppergrace@example.test"]);
  await userEvent.click(option("Grace Hopper"));
  expect(fixture.onChange).toHaveBeenLastCalledWith([GRACE]);
  expect(fixture.onPick).toHaveBeenLastCalledWith([PEOPLE[1]]);
  // Base UI clears the query after a press; the unfiltered list keeps the selection checked.
  await expect.element(option("Ada Lovelace")).toBeVisible();
  expect(requested).toStrictEqual(["", "gra"]);
  await expect.element(option("Grace Hopper")).toHaveAttribute("aria-selected", "true");
  await userEvent.click(option("Ada Lovelace"));
  expect(fixture.onChange).toHaveBeenLastCalledWith([GRACE, ADA]);
  await expect.element(trigger).toHaveTextContent("Grace Hopper, Ada Lovelace");
  await userEvent.click(option("Grace Hopper"));
  expect(fixture.onChange).toHaveBeenLastCalledWith([ADA]);
  expect(fixture.onPick).toHaveBeenCalledTimes(2);
});

it("supports keyboard selection and returns focus to the trigger on Escape", async () => {
  const fixture = await mountPicker();
  await open();
  await expect.element(search).toHaveFocus();
  await expect.element(option("Ada Lovelace")).toBeVisible();
  await userEvent.keyboard("{ArrowDown}");
  await userEvent.keyboard("{Enter}");
  expect(fixture.onChange).toHaveBeenLastCalledWith([ADA]);
  await userEvent.keyboard("{Escape}");
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(trigger).toHaveFocus();
});

it("labels selections from results, the owner's labels or a short ID and keeps them removable", async () => {
  const fixture = await mountPicker({
    initial: [GRACE, UNKNOWN, "019a17e4-3c4b-7000-8000-00000000f00d"],
    resolveOption: (id) =>
      id === "019a17e4-3c4b-7000-8000-00000000f00d"
        ? { id, label: "Remembered Rhea", deleted: true }
        : { id, label: `…${id.slice(-8)}` },
  });
  await expect.element(trigger).toHaveTextContent("Grace Hopper, …deadbeef, Remembered Rhea");
  await open();
  await expect
    .poll(optionTexts)
    .toStrictEqual([
      "…deadbeef",
      "Remembered RheaDeleted",
      "Ada Lovelaceada@example.test",
      "Grace Hoppergrace@example.test",
      "Alan Turingalan@example.testDeleted",
    ]);
  await userEvent.click(option("…deadbeef"));
  expect(fixture.onChange).toHaveBeenLastCalledWith([
    GRACE,
    "019a17e4-3c4b-7000-8000-00000000f00d",
  ]);
  expect(fixture.onPick).not.toHaveBeenCalled();
});

it("falls back to a short ID without owner labels", async () => {
  await mountPicker({ initial: [UNKNOWN] });
  await expect.element(trigger).toHaveTextContent("…deadbeef");
});

it("shows a read failure with retry instead of an empty result", async () => {
  failure = new TenonRemoteException({ ...TENON_ERRORS.FORBIDDEN, data: undefined });
  const fixture = await mountPicker();
  await open();
  await expect.poll(statusText).toBe(fixture.i18n.t("common:errors.forbidden"));
  await expect.element(page.getByText("No matches")).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Try again" }));
  await expect.poll(() => requested).toStrictEqual(["", ""]);
});

it("reports no matches for an empty successful search", async () => {
  const fixture = await mountPicker();
  await open();
  await userEvent.type(search, "nobody");
  await expect.poll(() => requested.at(-1)).toBe("nobody");
  await expect.element(page.getByText("No matches")).toBeVisible();
  expect(optionTexts()).toHaveLength(0);
  expect(fixture.onChange).not.toHaveBeenCalled();
});

it("keeps a disabled definition without initial data idle instead of announcing a permanent load", async () => {
  const read = vi.fn<() => Promise<readonly ReferenceOption[]>>(async () => PEOPLE);
  const source = createReferenceSource({
    getQueryOptions: () =>
      queryOptions({ queryKey: ["disabled-reference"], queryFn: read, enabled: false }),
    transform: (options) => ({ options }),
  });
  await mountPicker({ source });
  await open();
  await expect.element(page.getByText("No matches")).toBeVisible();
  expect(read).not.toHaveBeenCalled();
  expect(statusText()).not.toBe("Loading…");
});

afterEach(() => onlineManager.setOnline(true));
it("shows paused initial/cache reads without no-matches and retains focus", async () => {
  onlineManager.setOnline(false);
  const fixture = await mountPicker();
  await open();
  const waiting = page.getByText("You're offline. Loading will continue when you're back online.", {
    exact: true,
  });
  await expect.element(waiting).toBeVisible();
  expect(requested).toHaveLength(0);
  expect(document.querySelector('[data-slot="combobox-empty"]')?.textContent).toBe("");
  onlineManager.setOnline(true);
  await expect.element(page.getByRole("option", { name: /Ada Lovelace/ })).toBeVisible();
  onlineManager.setOnline(false);
  void fixture.client.refetchQueries();
  await expect.element(waiting).toBeVisible();
  await expect.element(page.getByRole("option", { name: /Ada Lovelace/ })).toBeVisible();
  await expect.element(search).toHaveFocus();
});

it("keeps a disabled reference observer from presenting another consumer's paused read", async () => {
  onlineManager.setOnline(false);
  const source = createReferenceSource({
    getQueryOptions: () =>
      queryOptions({
        queryKey: ["disabled-reference"],
        queryFn: async () => ({ options: [] }),
        enabled: false,
      }),
    transform: (result) => result,
  });
  const fixture = await mountPicker({ source });
  const sharedRead = fixture.client.fetchQuery({
    queryKey: ["disabled-reference"],
    queryFn: async () => ({ options: [] }),
  });
  await expect
    .poll(() => fixture.client.getQueryState(["disabled-reference"])?.fetchStatus)
    .toBe("paused");
  await open();
  await expect
    .element(
      page.getByText("You're offline. Loading will continue when you're back online.", {
        exact: true,
      }),
    )
    .not.toBeInTheDocument();
  await expect.element(page.getByText("No matches", { exact: true })).toBeVisible();
  onlineManager.setOnline(true);
  await sharedRead;
});
