import { beforeAll, expect, it } from "vite-plus/test";

import { createTestRuntime } from "#test/runtime.ts";

import {
  completeInitialPassword,
  findCredentialPasswordHash,
  hashPassword,
  verifyPassword,
} from "./password.util.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return async () => {
    await runtime.pool.end();
  };
});

it("lets only one of two concurrent first-password completions succeed", async () => {
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@example.test`,
      password: crypto.randomUUID(),
      name: "Concurrent setup",
      data: { isPasswordSetupRequired: true },
    },
  });
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  const [firstHash, secondHash] = await Promise.all([
    hashPassword(runtime.auth, first),
    hashPassword(runtime.auth, second),
  ]);
  const complete = (hash: string) =>
    completeInitialPassword(runtime.db, user.id, crypto.randomUUID(), hash);

  const [isFirstCompleted, isSecondCompleted] = await Promise.all([
    complete(firstHash),
    complete(secondHash),
  ]);

  expect(isFirstCompleted).not.toBe(isSecondCompleted);
  const stored = (await findCredentialPasswordHash(runtime.db, user.id)) ?? "";
  await expect(verifyPassword(runtime.auth, stored, first)).resolves.toBe(isFirstCompleted);
  await expect(verifyPassword(runtime.auth, stored, second)).resolves.toBe(isSecondCompleted);
  await expect(complete(firstHash)).resolves.toBe(false);
});
