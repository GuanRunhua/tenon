import { beforeAll, expect, it } from "vite-plus/test";

import { createTestRuntime } from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

const CONTENT = {
  en: { subject: "Subject", html: "<p>Message</p>", text: "Message" },
  "zh-CN": { subject: "主题", html: "<p>邮件</p>", text: "邮件" },
};

const INSERT_VERSION =
  "insert into email_template_versions (template_key, content_hash, hash_format, content, variables, commit_hash) values ($1, $2, 1, $3, $4, $5) returning content_hash";

it("archives a template version with database-generated identity and runtime provenance", async () => {
  const hash = crypto.randomUUID().replaceAll("-", "").repeat(2);
  const result = await runtime.pool.query<{
    id: string;
    created_at: Date;
    commit_hash: string | null;
  }>(
    "insert into email_template_versions (template_key, content_hash, hash_format, content, variables) values ('user.welcome', $1, 1, $2, '{}') returning id, created_at, commit_hash",
    [hash, CONTENT],
  );
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]?.id[14]).toBe("7");
  expect(result.rows[0]?.created_at).toBeInstanceOf(Date);
  expect(result.rows[0]?.commit_hash).toBeNull();
});

it("rejects a template key whose group and name are not separated by a dot", async () => {
  await expect(
    runtime.pool.query(
      "insert into email_template_versions (template_key, content_hash, hash_format, content, variables) values ('user/welcome', $1, 1, $2, '{}')",
      [crypto.randomUUID().replaceAll("-", "").repeat(2), CONTENT],
    ),
  ).rejects.toMatchObject({
    code: "23514",
    constraint: "email_template_versions_template_key_check",
  });
});

it("rejects malformed and oversized template keys and content or commit hashes", async () => {
  const invalidKeys = [
    "welcome",
    "User.welcome",
    "user.welcome.extra",
    "user..welcome",
    "-user.welcome",
    `a.${"b".repeat(63)}`,
  ];
  expect(invalidKeys).toHaveLength(6);
  for (const key of invalidKeys) {
    await expect(
      runtime.pool.query(INSERT_VERSION, [key, randomHash(), JSON.stringify(CONTENT), "{}", null]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "email_template_versions_template_key_check",
    });
  }
  const invalidHashes = ["", "a".repeat(63), "a".repeat(65), "A".repeat(64), "g".repeat(64)];
  expect(invalidHashes).toHaveLength(5);
  for (const hash of invalidHashes) {
    await expect(
      runtime.pool.query(INSERT_VERSION, [
        "user.welcome",
        hash,
        JSON.stringify(CONTENT),
        "{}",
        null,
      ]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "email_template_versions_content_hash_check",
    });
  }
  const invalidCommits = ["development", "a".repeat(39), "a".repeat(41), "A".repeat(40)];
  expect(invalidCommits).toHaveLength(4);
  for (const commit of invalidCommits) {
    await expect(
      runtime.pool.query(INSERT_VERSION, [
        "user.welcome",
        randomHash(),
        JSON.stringify(CONTENT),
        "{}",
        commit,
      ]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "email_template_versions_commit_hash_check",
    });
  }
  expect(
    (
      await runtime.pool.query(INSERT_VERSION, [
        `a.${"b".repeat(62)}`,
        randomHash(),
        JSON.stringify(CONTENT),
        "{}",
        "a".repeat(40),
      ])
    ).rowCount,
  ).toBe(1);
});

it("rejects missing, null, non-string and empty content parts and content over one MiB", async () => {
  const invalid = [
    null,
    [],
    {},
    { en: CONTENT.en },
    { ...CONTENT, en: null },
    { ...CONTENT, "zh-CN": null },
    { ...CONTENT, en: {} },
    { ...CONTENT, "zh-CN": {} },
    ...["en", "zh-CN"].flatMap((locale) =>
      ["subject", "html", "text"].flatMap((part) =>
        [null, 42, ""].map((value) => ({ ...CONTENT, [locale]: { ...CONTENT.en, [part]: value } })),
      ),
    ),
    { ...CONTENT, en: { ...CONTENT.en, html: "x".repeat(1048576) } },
  ];
  expect(invalid).toHaveLength(27);
  for (const content of invalid) {
    await expect(
      runtime.pool.query(INSERT_VERSION, [
        "user.welcome",
        randomHash(),
        JSON.stringify(content),
        "{}",
        null,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint: "email_template_versions_content_check" });
  }
  await expect(
    runtime.pool.query(INSERT_VERSION, ["user.welcome", randomHash(), null, "{}", null]),
  ).rejects.toMatchObject({ code: "23502", column: "content" });
});

it("requires a JSON object for the archived variables schema and a unique content hash", async () => {
  const invalid = [null, [], "schema", 1];
  expect(invalid).toHaveLength(4);
  for (const variables of invalid) {
    await expect(
      runtime.pool.query(INSERT_VERSION, [
        "user.welcome",
        randomHash(),
        JSON.stringify(CONTENT),
        JSON.stringify(variables),
        null,
      ]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "email_template_versions_variables_check",
    });
  }
  await expect(
    runtime.pool.query(INSERT_VERSION, [
      "user.welcome",
      randomHash(),
      JSON.stringify(CONTENT),
      null,
      null,
    ]),
  ).rejects.toMatchObject({ code: "23502", column: "variables" });
  const hash = await createVersion();
  await expect(
    runtime.pool.query(INSERT_VERSION, ["user.welcome", hash, JSON.stringify(CONTENT), "{}", null]),
  ).rejects.toMatchObject({
    code: "23505",
    constraint: "email_template_versions_content_hash_key",
  });
});

it("keeps message defaults and timezone-aware dates without adding message-body columns", async () => {
  const hash = await createVersion();
  const key = crypto.randomUUID();
  const result = await runtime.pool.query<{
    id: string;
    attempts: number;
    user_id: string | null;
    failure_kind: string | null;
    finished_at: Date | null;
    created_at: Date;
    request_id: string | null;
  }>(
    "insert into email_messages (idempotency_key, template_key, template_content_hash, locale, recipient, status, commit_hash) values ($1, 'user.welcome', $2, 'en', 'person@example.test', 'sending', 'development') returning id, attempts, user_id, failure_kind, finished_at, created_at, request_id",
    [key, hash],
  );
  expect(result.rows[0]).toStrictEqual({
    id: expect.any(String),
    attempts: 0,
    user_id: null,
    failure_kind: null,
    finished_at: null,
    created_at: expect.any(Date),
    request_id: null,
  });
  expect(result.rows[0]?.id[14]).toBe("7");
  const columns = await runtime.pool.query<{
    table_name: string;
    column_name: string;
    data_type: string;
  }>(
    "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and table_name in ('email_messages', 'email_template_versions') order by table_name, ordinal_position",
  );
  expect(
    columns.rows
      .filter((column) => column.data_type === "timestamp with time zone")
      .map((column) => `${column.table_name}.${column.column_name}`),
  ).toStrictEqual([
    "email_messages.created_at",
    "email_messages.finished_at",
    "email_template_versions.created_at",
  ]);
  expect(
    columns.rows
      .filter((column) => column.table_name === "email_messages")
      .map((column) => column.column_name),
  ).toStrictEqual([
    "id",
    "idempotency_key",
    "template_key",
    "template_content_hash",
    "locale",
    "user_id",
    "recipient",
    "status",
    "failure_kind",
    "failure_code",
    "attempts",
    "provider_message_id",
    "commit_hash",
    "request_id",
    "created_at",
    "finished_at",
  ]);
});

it("constrains message enums and idempotency length while preserving global uniqueness", async () => {
  const hash = await createVersion();
  const invalid = [
    { locale: "fr", constraint: "email_messages_locale_check" },
    { status: "delivered", constraint: "email_messages_status_check" },
    { failureKind: "fatal", constraint: "email_messages_failure_kind_check" },
    { idempotencyKey: "x".repeat(257), constraint: "email_messages_idempotency_key_check" },
  ];
  expect(invalid).toHaveLength(4);
  for (const entry of invalid) {
    const input = {
      locale: "en",
      status: "sending",
      failureKind: null,
      idempotencyKey: crypto.randomUUID(),
      ...entry,
    };
    await expect(
      runtime.pool.query(
        "insert into email_messages (idempotency_key, template_key, template_content_hash, locale, recipient, status, commit_hash, failure_kind) values ($1, 'user.welcome', $2, $3, 'person@example.test', $4, 'development', $5)",
        [input.idempotencyKey, hash, input.locale, input.status, input.failureKind],
      ),
    ).rejects.toMatchObject({ code: "23514", constraint: entry.constraint });
  }
  const key = "x".repeat(256);
  const write = () =>
    runtime.pool.query(
      "insert into email_messages (idempotency_key, template_key, template_content_hash, locale, recipient, status, commit_hash) values ($1, 'user.welcome', $2, 'zh-CN', 'person@example.test', 'sending', 'development')",
      [key, hash],
    );
  expect((await write()).rowCount).toBe(1);
  await expect(write()).rejects.toMatchObject({
    code: "23505",
    constraint: "email_messages_idempotency_key_key",
  });
});

it("requires an archived version, retains referenced history and clears a deleted recipient reference", async () => {
  const hash = await createVersion();
  const user = await runtime.pool.query<{ id: string }>(
    "insert into users (name, email) values ('Email recipient', $1) returning id",
    [`${crypto.randomUUID()}@example.test`],
  );
  const recipient = user.rows[0];
  if (!recipient) {
    throw new Error("Expected an email recipient");
  }
  const userId = recipient.id;
  const key = crypto.randomUUID();
  const write = (contentHash: string, recipientId: string) =>
    runtime.pool.query(
      "insert into email_messages (idempotency_key, template_key, template_content_hash, locale, recipient, status, commit_hash, user_id) values ($1, 'user.welcome', $2, 'en', 'person@example.test', 'sending', 'development', $3)",
      [key, contentHash, recipientId],
    );
  await expect(write(randomHash(), userId)).rejects.toMatchObject({
    code: "23503",
    constraint: "email_messages_template_content_hash_fkey",
  });
  await expect(write(hash, crypto.randomUUID())).rejects.toMatchObject({
    code: "23503",
    constraint: "email_messages_user_id_fkey",
  });
  expect((await write(hash, userId)).rowCount).toBe(1);
  await expect(
    runtime.pool.query("delete from email_template_versions where content_hash = $1", [hash]),
  ).rejects.toMatchObject({
    code: "23001",
    constraint: "email_messages_template_content_hash_fkey",
  });
  await runtime.pool.query("delete from users where id = $1", [userId]);
  const retained = await runtime.pool.query<{ user_id: string | null }>(
    "select user_id from email_messages where idempotency_key = $1",
    [key],
  );
  expect(retained.rows).toStrictEqual([{ user_id: null }]);
});

it("constrains delivery events, deduplicates a provider event and removes events with their message", async () => {
  const hash = await createVersion();
  const message = await runtime.pool.query<{ id: string }>(
    "insert into email_messages (idempotency_key, template_key, template_content_hash, locale, recipient, status, commit_hash) values ($1, 'user.welcome', $2, 'en', 'person@example.test', 'sent', 'development') returning id",
    [crypto.randomUUID(), hash],
  );
  const messageId = message.rows[0]?.id;
  if (!messageId) {
    throw new Error("Expected an email message");
  }
  const write = (
    event: Partial<Record<"id" | "type" | "reasonType" | "reasonSubType" | "reason", string>>,
    target = messageId,
  ) =>
    runtime.pool.query(
      "insert into email_events (email_message_id, provider_event_id, type, occurred_at, reason_type, reason_sub_type, reason) values ($1, $2, $3, now(), $4, $5, $6) returning id",
      [
        target,
        event.id ?? crypto.randomUUID(),
        event.type ?? "delivered",
        event.reasonType ?? null,
        event.reasonSubType ?? null,
        event.reason ?? null,
      ],
    );
  const invalid = [
    { type: "opened", constraint: "email_events_type_check" },
    { id: "x".repeat(257), constraint: "email_events_provider_event_id_check" },
    { reasonType: "x".repeat(65), constraint: "email_events_reason_type_check" },
    { reasonSubType: "x".repeat(65), constraint: "email_events_reason_sub_type_check" },
    { reason: "x".repeat(1001), constraint: "email_events_reason_check" },
  ];
  expect(invalid).toHaveLength(5);
  for (const { constraint, ...event } of invalid) {
    await expect(write(event)).rejects.toMatchObject({ code: "23514", constraint });
  }
  await expect(write({}, crypto.randomUUID())).rejects.toMatchObject({
    code: "23503",
    constraint: "email_events_email_message_id_fkey",
  });
  const providerEventId = crypto.randomUUID();
  const stored = await write({
    id: providerEventId,
    type: "bounced",
    reasonType: "x".repeat(64),
    reasonSubType: "x".repeat(64),
    reason: "x".repeat(1000),
  });
  expect(stored.rows[0]?.id[14]).toBe("7");
  await expect(write({ id: providerEventId })).rejects.toMatchObject({
    code: "23505",
    constraint: "email_events_provider_event_id_key",
  });
  await runtime.pool.query("delete from email_messages where id = $1", [messageId]);
  const remaining = await runtime.pool.query(
    "select 1 from email_events where provider_event_id = $1",
    [providerEventId],
  );
  expect(remaining.rowCount).toBe(0);
});

function randomHash() {
  return crypto.randomUUID().replaceAll("-", "").repeat(2);
}

async function createVersion() {
  const hash = randomHash();
  await runtime.pool.query(INSERT_VERSION, [
    "user.welcome",
    hash,
    JSON.stringify(CONTENT),
    "{}",
    null,
  ]);
  return hash;
}
