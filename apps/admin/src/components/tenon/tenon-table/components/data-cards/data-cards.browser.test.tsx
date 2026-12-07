import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-preset.constants.ts";
import { resolveTenonConfig } from "#/lib/utils/tenon-config.util.ts";
import {
  card,
  cleanupCard,
  COLUMN_HELPER,
  EMPTY_PAGE,
  ENUM_OPTIONS,
  mountCard,
  PAGE,
  setUpCard,
} from "#test/tenon-table.tsx";

import { useTableRowFeedback } from "../../hooks/use-table-actions-context.ts";
import type { TenonTableSettings } from "../../types/tenon-table.types.ts";

let rootAttributes: { name: string; value: string }[] = [];
beforeEach(async () => {
  rootAttributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
  await setUpCard();
});
afterEach(() => {
  cleanupCard();
  // A rendered TenonConfigProvider writes its recipe attributes on the root.
  for (const { name } of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(name);
  }
  for (const { name, value } of rootAttributes) {
    document.documentElement.setAttribute(name, value);
  }
});

const TITLE = COLUMN_HELPER.accessor("title", { header: "Record title" });
const STATUS = COLUMN_HELPER.accessor("status", {
  header: "Status",
  meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
});
const ROW_MENU = COLUMN_HELPER.display({
  id: "menu",
  meta: { label: "Menu" },
  cell: () => <button type="button">Row menu</button>,
});
// A stand-in for the routes' row menu, which reads its row's busy state the same way.
function BusyMenu({ rowId }: { rowId: string }) {
  const { isBusy } = useTableRowFeedback(rowId);
  return (
    <button type="button" disabled={isBusy}>
      Row menu
    </button>
  );
}
const BUSY_MENU = COLUMN_HELPER.display({
  id: "menu",
  meta: { label: "Menu" },
  cell: ({ row }) => <BusyMenu rowId={row.id} />,
});
const firstCard = page.getByRole("article", { name: "First record", exact: true });
const gear = page.getByRole("button", { name: "Table settings", exact: true });

function labels(article: Locator = page.getByRole("article").first()) {
  return [...article.element().querySelectorAll("dt")].map((term) => term.textContent);
}
function values(article: Locator = page.getByRole("article").first()) {
  return [...article.element().querySelectorAll("dd")].map((value) => value.textContent);
}

it("titles a card with its first visible data column and puts display cells beside the title", async () => {
  await mountCard({ layout: "cards", columns: COLUMN_HELPER.columns([ROW_MENU, TITLE, STATUS]) });
  await expect.element(firstCard).toBeVisible();
  expect(page.getByRole("table").query()).toBeNull();
  // The head holds the title, then the display cell; the fields hold the other data column.
  expect(firstCard.element().firstElementChild?.textContent).toBe("First recordRow menu");
  expect(labels(firstCard)).toStrictEqual(["Status"]);
  expect(values(firstCard)).toStrictEqual(["Done"]);
});

it.each([
  { hidden: [], title: "Done", fields: ["Record title"] },
  { hidden: ["status"], title: "First record", fields: [] },
])(
  "titles a card with its visible title column, else the first visible data column (hidden $hidden)",
  async ({ hidden, title, fields }) => {
    const columns = COLUMN_HELPER.columns([
      TITLE,
      COLUMN_HELPER.accessor("status", { ...STATUS, meta: { ...STATUS.meta, card: "title" } }),
    ]);
    await mountCard({
      layout: "cards",
      columns,
      settings: { value: { hidden }, onChange: vi.fn<(next: TenonTableSettings | null) => void>() },
    });
    const article = page.getByRole("article", { name: title, exact: true });
    await expect.element(article).toBeVisible();
    expect(labels(article)).toStrictEqual(fields);
  },
);

it("renders a display column chosen as the title once", async () => {
  const heading = COLUMN_HELPER.display({
    id: "heading",
    meta: { label: "Heading", card: "title" },
    cell: ({ row }) => <a href="#record">{row.original.title}</a>,
  });
  await mountCard({ layout: "cards", columns: COLUMN_HELPER.columns([heading, TITLE]) });
  await expect.element(firstCard).toBeVisible();
  expect(firstCard.element().querySelectorAll("a")).toHaveLength(1);
});

it("lists fields in the table's visible order, start pins first and end pins last, without hidden card columns", async () => {
  const columns = COLUMN_HELPER.columns([
    COLUMN_HELPER.accessor("title", { header: "Record title", meta: { card: "title" } }),
    STATUS,
    // A non-string header labels its field through `meta.label`.
    COLUMN_HELPER.accessor("priority", { header: () => "P", meta: { label: "Priority" } }),
    COLUMN_HELPER.accessor("rank", { header: "Rank" }),
    COLUMN_HELPER.accessor("code", { header: "Code", meta: { card: "hidden" } }),
  ]);
  await mountCard({
    layout: "cards",
    columns,
    settings: {
      value: {
        order: ["title", "status", "priority", "rank", "code"],
        pinning: { start: ["rank"], end: ["status"] },
      },
      onChange: vi.fn<(next: TenonTableSettings | null) => void>(),
    },
  });
  await expect.element(firstCard).toBeVisible();
  expect(labels(firstCard)).toStrictEqual(["Rank", "Priority", "Status"]);
  expect(values(firstCard)).toStrictEqual(["0", "3", "Done"]);
});

it("wraps a field value to two lines at most", async () => {
  await mountCard({
    layout: "cards",
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("status", { ...STATUS, meta: { ...STATUS.meta, card: "title" } }),
      TITLE,
    ]),
    response: Promise.resolve({
      ...PAGE,
      items: PAGE.items.map((item) => ({
        ...item,
        title: "A record title long enough to wrap ".repeat(12),
      })),
    }),
  });
  const article = page.getByRole("article", { name: "Done", exact: true });
  await expect.element(article).toBeVisible();
  const value = article.element().querySelector("dd .truncate");
  if (!value) {
    throw new Error("Expected the truncating text value");
  }
  const style = getComputedStyle(value);
  expect(style.whiteSpace).toBe("normal");
  expect(style.webkitLineClamp).toBe("2");
  expect(value.getBoundingClientRect().height).toBe(2 * Number.parseFloat(style.lineHeight));
});

it("shows the same empty content in place of the cards", async () => {
  await mountCard({
    layout: "cards",
    response: Promise.resolve(EMPTY_PAGE),
    empty: <p>No cards yet</p>,
  });
  await expect.element(page.getByText("No cards yet", { exact: true })).toBeVisible();
  expect(page.getByRole("table").query()).toBeNull();
  expect(card.element().querySelector('[data-slot="table-card-item"]')).toBeNull();
});

it("shows three decorative skeleton cards with real field labels after the loading delay", async () => {
  await mountCard({
    layout: "cards",
    columns: COLUMN_HELPER.columns([TITLE, STATUS]),
    response: new Promise(() => {}),
    loadingDelayMs: 250,
  });
  const group = page.getByRole("group", { name: "Records", exact: true });
  await expect.element(group).toHaveAttribute("aria-busy", "true");
  const skeleton = group.element().querySelector('ul[aria-hidden="true"]');
  if (!skeleton) {
    throw new Error("Expected the skeleton cards");
  }
  expect([...skeleton.children].map((item) => labels(page.elementLocator(item)))).toStrictEqual([
    ["Status"],
    ["Status"],
    ["Status"],
  ]);
  const reveal = skeleton
    .getAnimations()
    .find(
      (animation) =>
        animation instanceof CSSAnimation && animation.animationName === "loading-reveal",
    );
  expect(reveal?.effect?.getTiming().delay).toBe(250);
});

it("frames each card with the Native Desk table card recipe and leaves the section unframed", async () => {
  await render(
    <TenonConfigProvider
      config={resolveTenonConfig(TENON_THEME_PRESETS["native-desk"], { themeMode: "light" })}
    >
      <span />
    </TenonConfigProvider>,
  );
  await mountCard({ layout: "cards" });
  await expect.element(firstCard).toBeVisible();
  expect(card.element().getAttribute("data-layout")).toBe("cards");
  const section = getComputedStyle(card.element());
  expect(section.boxShadow).toBe("none");
  expect(section.borderTopWidth).toBe("0px");
  expect(section.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  // Outlined raised: a transparent border, an inset outline and the float shadow.
  const item = getComputedStyle(firstCard.element());
  expect(item.borderTopColor).toBe("rgba(0, 0, 0, 0)");
  expect(item.boxShadow).toMatch(/inset.*, .*0px 2px 10px/);
});

// Native Desk sets both the panel toolbar surface and the toolbar divider.
it.each([
  { layout: "table" as const, painted: true, divider: "1px" },
  { layout: "cards" as const, painted: false, divider: "0px" },
])(
  "paints the Native Desk toolbar band only in the framed section ($layout)",
  async ({ layout, painted, divider }) => {
    await render(
      <TenonConfigProvider
        config={resolveTenonConfig(TENON_THEME_PRESETS["native-desk"], { themeMode: "light" })}
      >
        <span />
      </TenonConfigProvider>,
    );
    await mountCard({ layout });
    await expect.element(page.getByText("First record").first()).toBeVisible();
    const style = getComputedStyle(toolbar());
    expect(style.backgroundColor !== "rgba(0, 0, 0, 0)").toBe(painted);
    expect(style.borderBottomWidth).toBe(divider);
  },
);

it("opens a card's record from a click outside its controls and returns focus to its chevron", async () => {
  const onRowOpen = vi.fn<(record: (typeof PAGE.items)[number]) => void>();
  const fixture = await mountCard({
    layout: "cards",
    columns: COLUMN_HELPER.columns([TITLE, STATUS, ROW_MENU]),
    onRowOpen,
  });
  await expect.element(firstCard).toBeVisible();
  await userEvent.click(firstCard.getByRole("button", { name: "Row menu", exact: true }));
  expect(onRowOpen).not.toHaveBeenCalled();
  await userEvent.click(firstCard.getByText("Done", { exact: true }));
  expect(onRowOpen).toHaveBeenCalledExactlyOnceWith(PAGE.items[0]);
  const chevron = firstCard.getByRole("button", { name: "View details", exact: true });
  await expect.element(chevron).toHaveFocus();
  // The record's popup takes focus while it is open; closing returns it through the table.
  page.getByRole("button", { name: "Refresh", exact: true }).element().focus();
  fixture.result().actions.returnFocus(PAGE.items[0]?.id);
  await expect.element(chevron).toHaveFocus();
});

it("tints an openable card's chevron on card hover as a table row's hover tints it", async () => {
  const columns = COLUMN_HELPER.columns([TITLE, STATUS]);
  const onRowOpen = vi.fn<(record: (typeof PAGE.items)[number]) => void>();
  const chevron = page.getByRole("button", { name: "View details", exact: true });
  const paint = () => {
    const style = getComputedStyle(chevron.element());
    return [style.backgroundColor, style.color];
  };
  const tableFixture = await mountCard({ layout: "table", columns, onRowOpen });
  await expect.element(chevron).toBeVisible();
  // The pointer rests on the row's status, off the chevron.
  await userEvent.hover(page.getByText("Done", { exact: true }));
  const hovered = [resolveColor("var(--accent)"), resolveColor("var(--foreground)")];
  await expect.poll(paint).toStrictEqual(hovered);
  await tableFixture.screen.unmount();
  await mountCard({ layout: "cards", columns, onRowOpen });
  await expect.element(firstCard).toBeVisible();
  await userEvent.hover(firstCard.getByText("Done", { exact: true }));
  await expect.poll(paint).toStrictEqual(hovered);
});

it("flashes the card a write acknowledges", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
  try {
    const fixture = await mountCard({ layout: "cards" });
    await expect.element(firstCard).toBeVisible();
    fixture.result().actions.onAcknowledged({ rowId: "one" });
    await expect.element(firstCard).toHaveClass("table-row-flash");
    expect(
      firstCard
        .element()
        .getAnimations()
        .some(
          (animation) =>
            animation instanceof CSSAnimation && animation.animationName === "table-row-flash",
        ),
    ).toBe(true);
  } finally {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
  }
});

it("disables only the busy card's row menu while its write runs", async () => {
  const [first] = PAGE.items;
  if (!first) {
    throw new Error("Expected the first record");
  }
  const fixture = await mountCard({
    layout: "cards",
    columns: COLUMN_HELPER.columns([TITLE, STATUS, BUSY_MENU]),
    response: Promise.resolve({
      ...PAGE,
      items: [first, { ...first, id: "two", title: "Second record" }],
      pagination: { ...PAGE.pagination, total: 2 },
    }),
  });
  const menuButton = firstCard.getByRole("button", { name: "Row menu", exact: true });
  const otherMenuButton = page
    .getByRole("article", { name: "Second record", exact: true })
    .getByRole("button", { name: "Row menu", exact: true });
  await expect.element(menuButton).toBeEnabled();
  const write = Promise.withResolvers<void>();
  const running = fixture.result().actions.run("one", () => write.promise, { success: "Saved" });
  await expect.element(menuButton).toBeDisabled();
  await expect.element(otherMenuButton).toBeEnabled();
  write.resolve();
  await running;
  await expect.element(menuButton).toBeEnabled();
});

it.each([
  { layout: "cards", shown: true },
  { layout: "table", shown: false },
] as const)("shows the Sort menu trigger only with cards: $layout", async ({ layout, shown }) => {
  await mountCard({ layout });
  await expect.element(page.getByText("First record", { exact: true })).toBeVisible();
  expect(
    page.getByRole("button", { name: "Sort: Record title, Ascending", exact: true }).query() !==
      null,
  ).toBe(shown);
});

it("offers the settings popover without Density or pins and keeps Full screen, with no header quick filters", async () => {
  await mountCard({ layout: "cards", toolbar: { tools: { fullscreen: true } } });
  await expect.element(firstCard).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
  expect(page.getByRole("button", { name: /^Filter / }).elements()).toHaveLength(0);
  await expect
    .element(page.getByRole("button", { name: "Full screen", exact: true }))
    .toBeVisible();
  await userEvent.click(gear);
  const popover = page.getByRole("dialog", { name: "Table settings", exact: true });
  await expect.element(popover).toBeVisible();
  expect(popover.getByRole("combobox", { name: "Density" }).elements()).toHaveLength(0);
  expect(popover.getByRole("checkbox").elements()).toHaveLength(2);
  expect(popover.getByRole("button", { name: /^(Pin|Unpin) / }).elements()).toHaveLength(0);
});

// The content edges of an element: its box inside its border and padding.
function contentEdges(element: Element) {
  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return {
    left:
      box.left + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.paddingLeft),
    right:
      box.right - Number.parseFloat(style.borderRightWidth) - Number.parseFloat(style.paddingRight),
  };
}
// A colour inside the card, serialized as a computed background is.
function resolveColor(value: string) {
  const probe = document.createElement("div");
  probe.style.backgroundColor = value;
  card.element().append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}
function toolbar() {
  const element = card.element().querySelector('[data-slot="table-toolbar"]');
  if (!element) {
    throw new Error("Expected the toolbar");
  }
  return element;
}

it("lines the toolbar and the cards up with the unframed section's content edges", async () => {
  await mountCard({ layout: "cards" });
  await expect.element(firstCard).toBeVisible();
  const section = contentEdges(card.element());
  expect(contentEdges(toolbar())).toStrictEqual(section);
  expect(
    page
      .getByRole("group", { name: "Table view tools", exact: true })
      .element()
      .getBoundingClientRect().right,
  ).toBe(section.right);
  expect(firstCard.element().getBoundingClientRect().left).toBe(section.left);
});

it("keeps full screen for cards, insetting the toolbar and the cards 16px inside its panel", async () => {
  await mountCard({ layout: "cards", toolbar: { tools: { fullscreen: true } } });
  await expect.element(firstCard).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Full screen", exact: true }));
  await expect
    .element(page.getByRole("button", { name: "Exit full screen", exact: true }))
    .toBeVisible();
  const section = contentEdges(card.element());
  expect(contentEdges(toolbar()).left - section.left).toBe(16);
  expect(firstCard.element().getBoundingClientRect().left - section.left).toBe(16);
});
