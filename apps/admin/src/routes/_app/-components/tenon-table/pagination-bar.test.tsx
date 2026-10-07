import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PaginationBar } from "./pagination-bar.tsx";
it("renders empty pagination with every page navigation disabled", () => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createI18n()}>
      <PaginationBar
        pagination={{
          page: 1,
          pageSize: 20,
          total: 0,
          pageCount: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        }}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />
    </I18nextProvider>,
  );
  expect(markup).toContain("Total: 0");
  expect(markup).toContain("Page 1 of 1");
  expect(markup.match(/ disabled=""/g)).toHaveLength(4);
});
it("shows the server-corrected page and enables preceding page navigation", () => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createI18n()}>
      <PaginationBar
        pagination={{
          page: 3,
          pageSize: 20,
          total: 45,
          pageCount: 3,
          hasNextPage: false,
          hasPreviousPage: true,
        }}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />
    </I18nextProvider>,
  );
  expect(markup).toContain("Total: 45");
  expect(markup).toContain("Page 3 of 3");
  expect(markup.match(/ disabled=""/g)).toHaveLength(2);
});
