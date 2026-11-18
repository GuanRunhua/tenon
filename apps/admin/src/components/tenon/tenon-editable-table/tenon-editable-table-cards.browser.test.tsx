import { revalidateLogic } from "@tanstack/react-form";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { MotionConfig } from "motion/react";
import { useMemo } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { PageGuardProvider } from "#/components/layout/page-guard-provider/page-guard-provider.tsx";
import { TenonEditableTable } from "#/components/tenon/tenon-editable-table/tenon-editable-table.tsx";
import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createTableColumns } from "#/components/tenon/tenon-table/tenon-table.tsx";
import { PageTabsContext } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import {
  ACCOUNT,
  button,
  decide,
  editButton,
  isEditing,
  prompt,
  tabsFixture,
} from "#test/editable-table.tsx";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

// The Demo page's editable table (fields, editors and toolbar) on a phone, where it shows cards.

const CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    budget: z.number().nullable(),
    enabled: z.boolean(),
    memo: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    budget: { valueType: VALUE_TYPES.NUMBER, search: true, sort: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    memo: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true },
  },
  defaultSort: "name",
  defaultPageSize: 20,
});
const ITEMS: z.output<typeof CONFIG.item>[] = [
  { id: "a", name: "Alpha", budget: 7, enabled: true, memo: "First memo" },
  { id: "b", name: "Bravo", budget: 9, enabled: false, memo: "Second memo" },
];
// The Demo's form schema, so an emptied Name blocks Save.
const FORM_SCHEMA = z.object({
  name: z.string().min(1).max(64),
  budget: z.number().min(0).max(10000).nullable(),
  enabled: z.boolean(),
  memo: z.string().max(500),
  localNote: z.string(),
});
const LABELS = { name: "Name", budget: "Budget", enabled: "Enabled", memo: "Memo" };

const mounted: { dispose?: () => void } = {};
beforeEach(async () => {
  await page.viewport(390, 844);
});
afterEach(() => {
  mounted.dispose?.();
  mounted.dispose = undefined;
  vi.restoreAllMocks();
});

async function mount() {
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  // A row stays editable only while an account is signed in.
  setCachedAccount(queryClient, ACCOUNT);
  const binding = defineTableConfig(CONFIG, {
    queryOptions: (input) => {
      const normalized = CONFIG.offsetInput.parse(input);
      return {
        queryKey: ["editable-cards", normalized],
        queryFn: async () => ({
          items: ITEMS,
          pagination: {
            page: 1,
            pageSize: 20,
            total: ITEMS.length,
            pageCount: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        }),
        staleTime: Infinity,
        retry: false,
      };
    },
  });
  function List() {
    const table = useTableSearch(binding, { syncToUrl: false });
    const columns = useMemo(
      () =>
        createTableColumns(CONFIG, {
          name: { header: LABELS.name, size: 240, minSize: 180, enableHiding: false },
          budget: {
            header: LABELS.budget,
            size: 160,
            minSize: 140,
            meta: { defaultHidden: true },
          },
          enabled: { header: LABELS.enabled, size: 140, minSize: 120 },
          memo: { header: LABELS.memo, size: 300, minSize: 220 },
        }),
      [],
    );
    return (
      <TenonEditableTable
        table={table}
        columns={columns}
        label="Operations"
        height="auto"
        toolbar={{
          search: true,
          quickFilters: true,
          advancedFilter: true,
          tools: { refresh: true, settings: true, fullscreen: true },
        }}
        filterLabels={LABELS}
        editable={{
          getFormOptions: (record: z.output<typeof CONFIG.item>) => ({
            defaultValues: {
              name: record.name,
              budget: record.budget,
              enabled: record.enabled,
              memo: record.memo,
              localNote: "Fixture form only",
            },
            onSubmitMeta: undefined,
            validationLogic: revalidateLogic(),
            validators: { onDynamic: FORM_SCHEMA },
            onSubmit: async () => {},
          }),
          columns: ({ form, editor }) => [
            editor({
              columnId: "name",
              name: "name",
              render: (name) => <form.Input name={name} label={LABELS.name} required />,
            }),
            editor({
              columnId: "budget",
              name: "budget",
              render: (name) => (
                <form.NumberInput name={name} label={LABELS.budget} allowNegative />
              ),
            }),
            editor({
              columnId: "enabled",
              name: "enabled",
              render: (name) => <form.Checkbox name={name} label={LABELS.enabled} />,
            }),
            editor({
              columnId: "memo",
              name: "memo",
              render: (name) => <form.Textarea name={name} label={LABELS.memo} rows={2} />,
            }),
          ],
        }}
      />
    );
  }
  const tabs = tabsFixture();
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <PageTabsContext value={tabs}>
          <PageGuardProvider>
            <List />
          </PageGuardProvider>
        </PageTabsContext>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  mounted.dispose = () => {
    router.history.destroy();
    queryClient.clear();
  };
  await router.load();
  const i18n = createI18n();
  await i18n.changeLanguage("en");
  await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <MotionConfig reducedMotion="always">
          <RouterProvider router={router} />
        </MotionConfig>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect
    .poll(() => document.querySelector('[data-editable-row-id="a"]:enabled') !== null)
    .toBe(true);
}

// Record a's card; its accessible name is "Edit record" while it is edited.
function firstCard() {
  const card = document.querySelector<HTMLElement>('[data-slot="table-card-item"]');
  if (!card) {
    throw new Error("Expected record a's card");
  }
  return card;
}
async function startEditing() {
  await userEvent.click(editButton("a"));
  await expect.poll(() => isEditing()).toBe(true);
}
function rect(element: Element | null | undefined) {
  if (!element) {
    throw new Error("Expected a rendered element");
  }
  return element.getBoundingClientRect();
}
// Whether `inner` sits within the card and to the end of its title on the title's line.
function fitsBesideTitle(inner: Element | null, card: Element = firstCard()) {
  const title = rect(document.getElementById(card.getAttribute("aria-labelledby") ?? ""));
  const box = rect(card);
  const target = rect(inner);
  return (
    target.left >= title.right &&
    target.right <= box.right &&
    target.top < title.bottom &&
    target.bottom > title.top
  );
}

it("labels each edited card field once, with that label as its control's name", async () => {
  await mount();
  expect(page.getByRole("table").query()).toBeNull();
  await startEditing();
  const card = page.elementLocator(firstCard());
  const controls = [
    card.getByRole("textbox", { name: LABELS.name, exact: true }),
    card.getByRole("textbox", { name: LABELS.budget, exact: true }),
    card.getByRole("checkbox", { name: LABELS.enabled, exact: true }),
    card.getByRole("textbox", { name: LABELS.memo, exact: true }),
  ];
  for (const control of controls) {
    await expect.element(control).toBeVisible();
  }
  const visibleLabels = Object.values(LABELS).map(
    (label) =>
      [...firstCard().querySelectorAll("dt, label")].filter(
        (element) => element.textContent?.trim() === label && element.checkVisibility(),
      ).length,
  );
  expect(visibleLabels).toStrictEqual([1, 1, 1, 1]);
  // Without its term, each edited value, Name's included, spans both tracks, to the list's end padding.
  const fields = firstCard().querySelector("dl");
  if (!fields) {
    throw new Error("Expected the card's fields");
  }
  const tracksWidth = fields.clientWidth - Number.parseFloat(getComputedStyle(fields).paddingRight);
  expect([...fields.querySelectorAll("dd")].map((value) => rect(value).width)).toStrictEqual([
    tracksWidth,
    tracksWidth,
    tracksWidth,
    tracksWidth,
  ]);
  // Another card keeps its terms, including the editor's temporarily revealed Budget.
  const other = page.getByRole("article", { name: "Bravo", exact: true }).element();
  expect(
    [...other.querySelectorAll("dt")]
      .filter((term) => term.checkVisibility())
      .map((term) => term.textContent),
  ).toStrictEqual([LABELS.budget, LABELS.enabled, LABELS.memo]);
});

it("focuses the first editor and returns focus to the card's Edit after Save and after Cancel", async () => {
  await mount();
  await startEditing();
  const name = page.elementLocator(firstCard()).getByRole("textbox", { name: LABELS.name });
  await expect.poll(() => document.activeElement).toBe(name.element());
  await userEvent.fill(name, "Alpha saved");
  await userEvent.click(button("Save"));
  await expect.poll(() => isEditing()).toBe(false);
  await expect.poll(() => document.activeElement).toBe(editButton("a").element());
  await startEditing();
  await userEvent.click(button("Cancel"));
  await expect.poll(() => isEditing()).toBe(false);
  await expect.poll(() => document.activeElement).toBe(editButton("a").element());
});

it("keeps the card editor and its draft on Escape", async () => {
  await mount();
  await startEditing();
  const memo = page.elementLocator(firstCard()).getByRole("textbox", { name: LABELS.memo });
  await userEvent.fill(memo, "Unsaved memo");
  await userEvent.keyboard("{Escape}");
  // A cancel would unmount the editor and send focus to Edit; let its effects run for a frame first.
  await new Promise(requestAnimationFrame);
  expect(isEditing()).toBe(true);
  expect(document.activeElement).toBe(memo.element());
  expect(memo.element()).toHaveProperty("value", "Unsaved memo");
  await expect.element(button("Save")).toBeEnabled();
});

it("keeps the Filters sheet and its draft when the discard prompt is declined", async () => {
  await mount();
  await startEditing();
  await userEvent.fill(
    page.elementLocator(firstCard()).getByRole("textbox", { name: LABELS.memo }),
    "Unsaved memo",
  );
  await userEvent.click(page.getByRole("button", { name: /^Filters/ }));
  const sheet = page.getByRole("dialog", { name: "Filters", exact: true });
  await expect.element(sheet).toBeVisible();
  const memo = sheet.getByRole("textbox", { name: LABELS.memo, exact: true });
  await userEvent.fill(memo, "First");
  await userEvent.click(sheet.getByRole("button", { name: "Search", exact: true }));
  await decide(false);
  await expect.poll(() => prompt.query()).toBeNull();
  await expect.element(sheet).toBeVisible();
  await expect.element(memo).toHaveValue("First");
  await userEvent.click(sheet.getByRole("button", { name: "Search", exact: true }));
  await decide(true);
  await expect.element(sheet).not.toBeInTheDocument();
});

it("disables the Columns button, and so its sheet, while a card is being edited", async () => {
  await mount();
  const columns = page.getByRole("button", { name: "Columns", exact: true });
  await startEditing();
  await expect.element(columns).toBeDisabled();
  await userEvent.click(button("Cancel"));
  await expect.poll(() => isEditing()).toBe(false);
  await expect.element(columns).toBeEnabled();
  await userEvent.click(columns);
  await expect.element(page.getByRole("dialog", { name: "Columns", exact: true })).toBeVisible();
});

it("fits Edit beside the card title, and the edited card without sideways scrolling, at 390px", async () => {
  await mount();
  expect(fitsBesideTitle(editButton("a").element())).toBe(true);
  await startEditing();
  expect(firstCard().scrollWidth).toBeLessThanOrEqual(firstCard().clientWidth);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
});

it("turns the edited card into an Edit record form with Cancel, then Save, under its fields", async () => {
  await mount();
  await startEditing();
  const card = firstCard();
  const within = page.elementLocator(card);
  const heading = document.getElementById(card.getAttribute("aria-labelledby") ?? "");
  expect(heading?.textContent).toBe("Edit record");
  expect(page.getByRole("article", { name: "Edit record", exact: true }).element()).toBe(card);
  // The title's editor leaves the card head and opens the form below the heading.
  const name = within.getByRole("textbox", { name: LABELS.name, exact: true }).element();
  expect([heading?.contains(name), card.querySelector("dl")?.contains(name)]).toStrictEqual([
    false,
    true,
  ]);
  expect(rect(name).top).toBeGreaterThan(rect(heading).bottom);
  const memo = within.getByRole("textbox", { name: LABELS.memo, exact: true }).element();
  // A change enables Save, which is otherwise skipped by Tab.
  await userEvent.fill(page.elementLocator(memo), "Changed memo");
  const cancel = button("Cancel").element();
  const save = button("Save").element();
  // Side by side under the last field, each half of the fields' width, Cancel first in DOM order too.
  const memoField = rect(memo.closest('[data-slot="editable-table-field"]'));
  expect(rect(cancel).top).toBeGreaterThanOrEqual(memoField.bottom);
  expect(rect(save).top).toBe(rect(cancel).top);
  expect(rect(cancel).left).toBeCloseTo(memoField.left, 0);
  expect(rect(save).right).toBeCloseTo(memoField.right, 0);
  expect(rect(cancel).width).toBeCloseTo(rect(save).width, 0);
  expect(rect(cancel).right).toBeLessThan(rect(save).left);
  expect(cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Tab follows the visual order.
  const targets = [
    name,
    within.getByRole("textbox", { name: LABELS.budget, exact: true }).element(),
    within.getByRole("checkbox", { name: LABELS.enabled, exact: true }).element(),
    memo,
    cancel,
    save,
  ];
  const names = [LABELS.name, LABELS.budget, LABELS.enabled, LABELS.memo, "Cancel", "Save"];
  name.focus();
  const reached: (string | undefined)[] = [];
  for (let step = 1; step < targets.length; step += 1) {
    await userEvent.tab();
    reached.push(names[targets.findIndex((target) => target === document.activeElement)]);
  }
  expect(reached).toStrictEqual(names.slice(1));
});

it("outlines only the edited card in Primary, until Cancel", async () => {
  await mount();
  await startEditing();
  // The Primary colour, resolved as the outline's `var(--primary)` is.
  const probe = document.body.appendChild(document.createElement("span"));
  probe.style.color = "var(--primary)";
  const primary = getComputedStyle(probe).color;
  probe.remove();
  const outline = (card: Element) => {
    const { outlineStyle, outlineColor } = getComputedStyle(card);
    return outlineStyle === "none" ? "none" : `${outlineStyle} ${outlineColor}`;
  };
  const other = page.getByRole("article", { name: "Bravo", exact: true }).element();
  expect([outline(firstCard()), outline(other)]).toStrictEqual([`solid ${primary}`, "none"]);
  // The other card keeps its title and Edit on one line.
  expect(fitsBesideTitle(editButton("b").element(), other)).toBe(true);
  await userEvent.click(button("Cancel"));
  await expect.poll(() => isEditing()).toBe(false);
  expect(outline(firstCard())).toBe("none");
});

it("shows the Name editor's focus ring and required message unclipped, with a field's weight", async () => {
  await mount();
  await startEditing();
  const name = page.getByRole("textbox", { name: LABELS.name, exact: true });
  await userEvent.fill(name, "");
  await userEvent.click(button("Save"));
  const required = page.getByText("This field is required.", { exact: true });
  await expect.element(required).toBeVisible();
  const input = name.element();
  await expect.poll(() => document.activeElement).toBe(input);
  expect(input.matches(":focus-visible")).toBe(true);
  // The focus ring is a 3px shadow outside the input (`focus-visible:ring-3`).
  const ring = rect(input);
  const card = rect(firstCard());
  const message = rect(required.element());
  expect([
    ring.left - 3 >= card.left && ring.right + 3 <= card.right,
    message.left >= card.left && message.right <= card.right,
  ]).toStrictEqual([true, true]);
  expect(getComputedStyle(input).fontWeight).toBe(
    getComputedStyle(page.getByRole("textbox", { name: LABELS.budget, exact: true }).element())
      .fontWeight,
  );
  // A plain title still truncates to one semibold line.
  const other = page.getByRole("article", { name: "Bravo", exact: true }).element();
  const plainTitle = document.getElementById(other.getAttribute("aria-labelledby") ?? "");
  if (!plainTitle) {
    throw new Error("Expected record b's title");
  }
  const plain = getComputedStyle(plainTitle);
  expect([plain.overflowX, plain.textOverflow, plain.whiteSpace, plain.fontWeight]).toStrictEqual([
    "hidden",
    "ellipsis",
    "nowrap",
    "600",
  ]);
});
