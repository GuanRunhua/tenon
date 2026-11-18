import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { cleanupCard, COLUMN_HELPER, COLUMNS, mountCard, setUpCard } from "#test/tenon-table.tsx";

import { SortMenu } from "./sort-menu.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

const FIELDS = [
  { id: "title", label: "Record title" },
  { id: "rank", label: "Rank" },
];
const menu = page.getByRole("menu");
function radio(name: string) {
  return menu.getByRole("menuitemradio", { name, exact: true });
}
function checked() {
  return menu
    .getByRole("menuitemradio")
    .elements()
    .filter((item) => item.getAttribute("aria-checked") === "true")
    .map((item) => item.textContent);
}

async function renderMenu(sort: string | undefined) {
  const onSortChange = vi.fn<(sort: string | undefined) => void>();
  await render(
    <I18nextProvider i18n={createI18n()}>
      <SortMenu fields={FIELDS} sort={sort} defaultSort="title" onSortChange={onSortChange} />
    </I18nextProvider>,
  );
  return onSortChange;
}

it("lists each sortable field and both directions, checking the effective sort", async () => {
  await renderMenu("-rank");
  await userEvent.click(page.getByRole("button", { name: "Sort: Rank, Descending", exact: true }));
  await expect.element(menu).toBeVisible();
  expect(
    menu
      .getByRole("group", { name: "Sort by", exact: true })
      .getByRole("menuitemradio")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["Record title", "Rank"]);
  expect(
    menu
      .getByRole("group", { name: "Direction", exact: true })
      .getByRole("menuitemradio")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["Ascending", "Descending"]);
  expect(checked()).toStrictEqual(["Rank", "Descending"]);
});

it("checks the default sort without a sort parameter", async () => {
  await renderMenu(undefined);
  await userEvent.click(
    page.getByRole("button", { name: "Sort: Record title, Ascending", exact: true }),
  );
  await expect.element(menu).toBeVisible();
  expect(checked()).toStrictEqual(["Record title", "Ascending"]);
});

it("keeps the direction for a new field and the field for a new direction, staying open", async () => {
  const onSortChange = await renderMenu("-rank");
  await userEvent.click(page.getByRole("button", { name: "Sort: Rank, Descending", exact: true }));
  await userEvent.click(radio("Record title"));
  expect(onSortChange).toHaveBeenLastCalledWith("-title");
  await userEvent.click(radio("Ascending"));
  expect(onSortChange).toHaveBeenLastCalledWith("rank");
  await expect.element(menu).toBeVisible();
});

it("commits no sort parameter for a choice equal to the default sort", async () => {
  const onSortChange = await renderMenu("-title");
  await userEvent.click(
    page.getByRole("button", { name: "Sort: Record title, Descending", exact: true }),
  );
  await userEvent.click(radio("Ascending"));
  expect(onSortChange).toHaveBeenCalledExactlyOnceWith(undefined);
});

it("sorts the cards through the list's sort parameter", async () => {
  const fixture = await mountCard({
    layout: "cards",
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
    ]),
  });
  await userEvent.click(
    page.getByRole("button", { name: "Sort: Record title, Ascending", exact: true }),
  );
  await userEvent.click(radio("Rank"));
  await expect.poll(() => fixture.result().table.search.sort).toBe("rank");
  await userEvent.click(radio("Descending"));
  await expect.poll(() => fixture.result().table.search.sort).toBe("-rank");
  await userEvent.click(radio("Record title"));
  await userEvent.click(radio("Ascending"));
  await expect.poll(() => fixture.result().table.search.sort).toBeUndefined();
  await userEvent.keyboard("{Escape}");
  await expect
    .element(page.getByRole("button", { name: "Sort: Record title, Ascending", exact: true }))
    .toHaveFocus();
});
