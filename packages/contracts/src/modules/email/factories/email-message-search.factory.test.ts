import { expect, expectTypeOf, it } from "vite-plus/test";
import type { z } from "zod";

import {
  EMAIL_MESSAGE_STATUSES,
  EMAIL_TEMPLATE_KEYS,
} from "#/modules/email/constants/email-message.constants.ts";

import { emailMessageSearchConfig } from "./email-message-search.factory.ts";

it("declares time, status and template filters with a recipient keyword and newest-first order", () => {
  expect(emailMessageSearchConfig.keywordFields).toStrictEqual(["recipient"]);
  expect(emailMessageSearchConfig.filters).toStrictEqual({
    createdAt: { type: "dateTime" },
    status: { type: "enum", values: EMAIL_MESSAGE_STATUSES },
    templateKey: { type: "enum", values: EMAIL_TEMPLATE_KEYS },
  });
  expect(emailMessageSearchConfig.sort).toStrictEqual(["createdAt"]);
  expect(emailMessageSearchConfig.cursorInput.parse({ pagination: "cursor" })).toStrictEqual({
    pagination: "cursor",
    pageSize: 20,
    sort: "-createdAt",
  });
  expectTypeOf<z.output<typeof emailMessageSearchConfig.cursorInput>["sort"]>().toEqualTypeOf<
    "createdAt" | "-createdAt"
  >();
});

it("pages only by cursor and rejects undeclared conditions", () => {
  const input = emailMessageSearchConfig.cursorInput;
  expect(input.safeParse({}).success).toBe(false);
  expect(input.safeParse({ pagination: "offset" }).success).toBe(false);
  const filter = {
    combinator: "and",
    rules: [{ field: "status", operator: "in", value: ["bounced", "unknown"] }],
  };
  expect(input.parse({ pagination: "cursor", filter }).filter).toStrictEqual(filter);
  const rejected = [
    { field: "status", operator: "=", value: "opened" },
    { field: "recipient", operator: "contains", value: "ada" },
    { field: "sendStatus", operator: "=", value: "sent" },
  ];
  expect(rejected).toHaveLength(3);
  for (const rule of rejected) {
    expect(
      input.safeParse({ pagination: "cursor", filter: { combinator: "and", rules: [rule] } })
        .success,
    ).toBe(false);
  }
  expect(input.safeParse({ pagination: "cursor", sort: "recipient" }).success).toBe(false);
});
