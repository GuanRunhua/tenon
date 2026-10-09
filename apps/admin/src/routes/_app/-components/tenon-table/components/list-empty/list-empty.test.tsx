import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { ListEmpty } from "./list-empty.tsx";
it("distinguishes missing data from a filtered result and offers clearing only for the latter", () => {
  const i18n = createI18n();
  const render = (hasFilters: boolean) =>
    renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <ListEmpty hasFilters={hasFilters} emptyTitle="No users yet" onClear={() => {}} />
      </I18nextProvider>,
    );
  expect(render(false)).toContain("No users yet");
  expect(render(false)).not.toContain("Clear filters");
  expect(render(true)).toContain("No matching results");
  expect(render(true)).toContain("Clear filters");
});
