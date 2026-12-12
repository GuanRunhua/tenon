import { useForm } from "@tanstack/react-form";
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  queryOptions,
} from "@tanstack/react-query";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonFormSelectSourceParameters } from "#/components/tenon/tenon-form/types/tenon-form-fields.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

export const CITIES = [
  { value: "syd", label: "Sydney" },
  { value: "mel", label: "Melbourne" },
  { value: "bne", label: "Brisbane" },
  { value: "akl", label: "Auckland", disabled: true },
];
export const LEVELS = [
  { value: 0, label: "Low" },
  { value: 1, label: "Medium" },
  { value: 2, label: "High" },
] as const;
export const TAGS = ["red", "orange", "yellow", "green", "blue", "indigo"].map((tag) => ({
  value: tag,
  label: tag.toUpperCase(),
}));

// The text of each search mark inside an element, in document order.
export function markTexts(element: ParentNode = document) {
  return [...element.querySelectorAll("mark")].map((mark) => mark.textContent);
}
export const i18n = createI18n();

export async function resetSelectHarness() {
  vi.useRealTimers();
  await i18n.changeLanguage("en");
}

// Mount with the real translation owner and a fresh Query cache instead of mocks. Each test's
// render is unmounted before the next test starts.
export async function mount(element: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.poll(() => document.querySelector("[data-tenon-form-loading]")).toBeNull();
  return { queryClient, unmount: screen.unmount };
}

// A field's combobox input, named by its field label.
export function combobox(label: string) {
  return page.getByRole("combobox", { name: label, exact: true });
}
export function input(label: string) {
  const element = combobox(label).element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Combobox ${label} missing`);
  }
  return element;
}
export function option(name: string) {
  return page.getByRole("option", { name, exact: true });
}
export function optionTexts() {
  return page
    .getByRole("option")
    .elements()
    .map((row) => row.textContent);
}
// The text of the row the input's aria-activedescendant points at, which must exist to be
// announced and pressed.
export function activeText(label: string) {
  const id = input(label).getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.textContent : undefined;
}
export async function openMenu(label: string) {
  await userEvent.click(combobox(label));
  await expect.element(combobox(label)).toHaveAttribute("aria-expanded", "true");
}
// Escape closes the menu, which leaves the page once its exit animation ends.
export async function closeMenu(label: string) {
  await userEvent.keyboard("{Escape}");
  await expect.element(combobox(label)).toHaveAttribute("aria-expanded", "false");
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
}
// Base UI pads a live region's first mutation with a word joiner so it is announced.
export function readStatus(region: Element | null | undefined) {
  return region?.textContent?.replaceAll("⁠", "") ?? "";
}
// The menu's live regions: the status above the rows, the Empty part and the status below them.
export function menuStatuses() {
  return [...document.querySelectorAll('[data-slot="combobox-content"] [role="status"]')];
}
export function statusText() {
  return readStatus(menuStatuses().at(0));
}
export function listEndStatus() {
  return menuStatuses().at(-1);
}
export function listEndStatusText() {
  return readStatus(listEndStatus());
}
export function emptyText() {
  return document.querySelector('[data-slot="combobox-empty"]')?.textContent;
}
// A field's live region for its selected names, beside the control.
export function nameStatusText(label: string) {
  return readStatus(input(label).closest(".tenon-form-select")?.querySelector('[role="status"]'));
}
// Loading reveals itself through a CSS animation that keeps it hidden for its delay.
export function isShown(element: Element | null | undefined) {
  return element instanceof Element && getComputedStyle(element).visibility === "visible";
}
// A single input's text that a loading name keeps clear, whatever colour space the browser reports.
export function isTextClear(element: Element) {
  return /(?:, 0|\/ 0)\)$/.test(getComputedStyle(element).color);
}
// Waits for an element to exist and returns it, so its first rendered state can be checked.
export function waitForElement(find: () => Element | null | undefined) {
  return vi.waitFor(() => {
    const element = find();
    if (!element) {
      throw new Error("Element missing");
    }
    return element;
  });
}
// A field's own name button, such as Clear, by its accessible name.
export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
export function listbox() {
  const element = document.querySelector<HTMLElement>('[role="listbox"]');
  if (!element) {
    throw new Error("Listbox missing");
  }
  return element;
}
// Scrolls the open list as a wheel does and waits for the browser to announce the scroll.
export async function scrollList(top: number | "end") {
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

// The text each tag shows, without the visually hidden text a loading name adds for screen readers.
export function chipTexts() {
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
export function overflowTrigger() {
  return document.querySelector<HTMLButtonElement>('[data-slot="popover-trigger"]');
}
export function overflowRows() {
  return [...document.querySelectorAll('[data-slot="popover-content"] li')].map(
    (row) => row.textContent,
  );
}
export function removeButton(name: string) {
  return button(i18n.t("form.removeValue", { name }));
}

// The text each read-only region shows, without its names' live region.
export function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map((region) => {
    const shown = region.cloneNode(true);
    if (shown instanceof Element) {
      shown.querySelector('[role="status"]')?.remove();
    }
    return shown.textContent;
  });
}

export type Assignment = { roleId: string | null; reviewerIds: string[]; note: string };
// A missing next page number ends the list.
export type RolePage = {
  items: { id: string; name: string }[];
  next?: number | null;
  truncated?: boolean;
};
export const ROLES = [
  { id: "r-admin", name: "Administrator" },
  { id: "r-editor", name: "Editor" },
  { id: "r-auditor", name: "Auditor" },
];
export const assignment = {
  read: (): Assignment => {
    throw new Error("AssignmentHarness not mounted");
  },
  setNote: (_note: string) => {},
  setReviewers: (_ids: string[]) => {},
};
// A page the test settles by hand, recording each search the source read.
export function createRoleReads() {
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
export function AssignmentHarness({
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
    assignment.read = () => form.state.values;
    assignment.setNote = (note) => form.setFieldValue("note", note);
    assignment.setReviewers = (ids) => form.setFieldValue("reviewerIds", ids);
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
export function loadingSpinner(region: Element | null | undefined) {
  return region?.querySelector(":scope > span > svg");
}
export function spinner() {
  return loadingSpinner(menuStatuses().at(0));
}

// Pages the test settles by hand, recording the page number each read asked for. Role IDs come
// from the names, so a name repeated on another page is the same value.
export function createPageReads() {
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
export const LONG_PAGE = Array.from({ length: 20 }, (_, index) => `Role ${index}`);
