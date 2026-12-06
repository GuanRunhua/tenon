import { expect, expectTypeOf, it } from "vite-plus/test";
import type { z } from "zod";

import { emailTemplateSearchConfig } from "./email-template-search.factory.ts";

it("sorts by template key only and declares no keyword or filter", () => {
  expect(emailTemplateSearchConfig.keywordFields).toStrictEqual([]);
  expect(emailTemplateSearchConfig.filters).toStrictEqual({});
  expect(emailTemplateSearchConfig.sort).toStrictEqual(["templateKey"]);
  expect(emailTemplateSearchConfig.offsetInput.parse({})).toStrictEqual({
    pagination: "offset",
    page: 1,
    pageSize: 20,
    sort: "templateKey",
  });
  expectTypeOf<z.output<typeof emailTemplateSearchConfig.offsetInput>["sort"]>().toEqualTypeOf<
    "templateKey" | "-templateKey"
  >();
  expect(emailTemplateSearchConfig.offsetInput.safeParse({ sort: "lastSentAt" }).success).toBe(
    false,
  );
});

it("keeps the provider kind beside the offset page", () => {
  const page = {
    items: [],
    pagination: {
      page: 1,
      pageSize: 20,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  };
  expect(emailTemplateSearchConfig.offsetOutput.parse({ ...page, provider: "log" })).toStrictEqual({
    ...page,
    provider: "log",
  });
  expect(emailTemplateSearchConfig.offsetOutput.safeParse(page).success).toBe(false);
  expect(
    emailTemplateSearchConfig.offsetOutput.safeParse({ ...page, provider: "smtp" }).success,
  ).toBe(false);
});
