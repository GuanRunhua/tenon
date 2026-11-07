import { expect, it } from "vite-plus/test";

import type { EmailMessage } from "#/infra/email/types/email.types.ts";

import { createEmailIdempotencyKey } from "./email-idempotency.util.ts";

const MESSAGE: EmailMessage = {
  templateKey: "user.welcome",
  templateContentHash: "a".repeat(64),
  locale: "en",
  to: "person@example.test",
  userId: "user-1",
  subject: "Subject",
  html: "<p>Body</p>",
  text: "Body",
};

it("generates a different default key for each logical email", async () => {
  const first = await createEmailIdempotencyKey(MESSAGE);
  const second = await createEmailIdempotencyKey(MESSAGE);
  expect(first).toMatch(/^email\/[0-9a-f-]{36}$/);
  expect(second).toMatch(/^email\/[0-9a-f-]{36}$/);
  expect(first).not.toBe(second);
});

it("hashes caller keys with unambiguous actor, operation and message boundaries", async () => {
  const first = await createEmailIdempotencyKey(MESSAGE, {
    idempotencyKey: "action-1",
    actor: { id: "a", procedure: "bc" },
  });
  const second = await createEmailIdempotencyKey(MESSAGE, {
    idempotencyKey: "action-1",
    actor: { id: "ab", procedure: "c" },
  });
  expect(first).toBe("9455cec0cc78f3b29db18341d9b72a02f51f7148c4053a38f3b57d343756a4b0");
  expect(second).not.toBe(first);
  expect(
    await createEmailIdempotencyKey(MESSAGE, {
      idempotencyKey: "action-2",
      actor: { id: "a", procedure: "bc" },
    }),
  ).not.toBe(first);
  expect(
    await createEmailIdempotencyKey(MESSAGE, {
      idempotencyKey: "action-1",
      actor: { id: "other", procedure: "bc" },
    }),
  ).not.toBe(first);
  expect(
    await createEmailIdempotencyKey(MESSAGE, {
      idempotencyKey: "action-1",
      actor: { id: "a", procedure: "other" },
    }),
  ).not.toBe(first);
  expect(
    await createEmailIdempotencyKey(
      { ...MESSAGE, to: "renamed@example.test" },
      { idempotencyKey: "action-1", actor: { id: "a", procedure: "bc" } },
    ),
  ).toBe(first);
  const anonymous = await createEmailIdempotencyKey(
    { ...MESSAGE, userId: null },
    { idempotencyKey: "action-1", actor: { id: "a", procedure: "bc" } },
  );
  expect(anonymous).not.toBe(first);
  expect(
    await createEmailIdempotencyKey(
      { ...MESSAGE, userId: null, to: "other@example.test" },
      { idempotencyKey: "action-1", actor: { id: "a", procedure: "bc" } },
    ),
  ).not.toBe(anonymous);
  expect(
    await createEmailIdempotencyKey(
      { ...MESSAGE, templateKey: "user.password-reset" },
      { idempotencyKey: "action-1", actor: { id: "a", procedure: "bc" } },
    ),
  ).not.toBe(first);
});

it.each(["", "has space", "line\nbreak", "中文", "x".repeat(257)])(
  "rejects a malformed caller key %j",
  async (idempotencyKey) => {
    await expect(
      createEmailIdempotencyKey(MESSAGE, {
        idempotencyKey,
        actor: { id: "actor", procedure: "user.sendWelcomeEmail" },
      }),
    ).rejects.toThrow(/Invalid string/);
  },
);
