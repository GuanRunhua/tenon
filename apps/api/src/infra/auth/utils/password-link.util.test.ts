import { eq } from "drizzle-orm";
import { expect, it } from "vite-plus/test";

import { users, verifications } from "#/infra/db/schema/auth.table.ts";
import {
  createAuthRequest,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";

import { issuePasswordLink } from "./password-link.util.ts";

it.each([TEST_ORIGIN, `${TEST_ORIGIN}/`])(
  "issues a link Better Auth accepts and invalidates old recovery access (%s)",
  async (baseUrl) => {
    const runtime = createTestRuntime({ origin: baseUrl });
    try {
      const email = `password-link-${crypto.randomUUID()}@example.test`;
      const password = crypto.randomUUID();
      const { user } = await runtime.auth.api.createUser({
        body: { email, password, name: "Password link" },
      });
      await runtime.db
        .update(users)
        .set({ isPasswordSetupRequired: true })
        .where(eq(users.id, user.id));
      const signedIn = await runtime.request(
        createAuthRequest(
          "/api/auth/sign-in/email",
          { email, password },
          { "x-real-ip": "198.18.79.1" },
        ),
      );
      expect(signedIn.status).toBe(200);
      const cookie = getSessionCookie(signedIn);
      expect(cookie).not.toBe("");
      expect(
        await runtime.db.query.sessions.findMany({
          columns: { id: true },
          where: { userId: user.id },
        }),
      ).toHaveLength(1);

      const oldLink = new URL(
        await issuePasswordLink(runtime.db, {
          userId: user.id,
          expiresInSeconds: 3600,
          baseUrl,
        }),
      );
      const oldToken = oldLink.pathname.split("/").at(-1);
      const oldOpenedBeforeReset = await runtime.request(new Request(oldLink));
      expect(oldOpenedBeforeReset.status).toBe(302);
      expect(
        new URL(oldOpenedBeforeReset.headers.get("location") ?? "").searchParams.get("token"),
      ).toBe(oldToken);
      const unrelatedIdentifier = `email-verification:${crypto.randomUUID()}`;
      await runtime.db.insert(verifications).values({
        identifier: unrelatedIdentifier,
        value: user.id,
        expiresAt: new Date(Date.now() + 3_600_000),
      });
      const before = Date.now();
      const link = new URL(
        await issuePasswordLink(runtime.db, {
          userId: user.id,
          expiresInSeconds: 1800,
          baseUrl,
        }),
      );
      const after = Date.now();
      const token = link.pathname.split("/").at(-1);
      if (!token) {
        throw new Error("Expected the issued password-reset token");
      }
      expect(token).toMatch(/^[a-f0-9]{64}$/);
      expect(link.origin).toBe(TEST_ORIGIN);
      expect(link.pathname).toBe(`/api/auth/reset-password/${token}`);
      expect(link.searchParams.get("callbackURL")).toBe("/reset-password");
      expect(link.href).not.toBe(oldLink.href);
      const stored = await runtime.db.query.verifications.findFirst({
        columns: { value: true, expiresAt: true },
        where: { identifier: `reset-password:${token}` },
      });
      if (!stored) {
        throw new Error("Expected the persisted password-reset verification");
      }
      expect(stored.value).toBe(user.id);
      expect(stored.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 1_800_000);
      expect(stored.expiresAt.getTime()).toBeLessThanOrEqual(after + 1_800_000);
      const opened = await runtime.request(new Request(link));
      expect(opened.status).toBe(302);
      const redirect = new URL(opened.headers.get("location") ?? "");
      expect(redirect.origin).toBe(TEST_ORIGIN);
      expect(redirect.pathname).toBe("/reset-password");
      expect(redirect.searchParams.get("token")).toBe(token);

      const newPassword = crypto.randomUUID();
      const reset = await runtime.request(
        createAuthRequest("/api/auth/reset-password", {
          token,
          newPassword,
        }),
      );
      expect(reset.status).toBe(200);
      await expect(reset.json()).resolves.toStrictEqual({ status: true });
      expect(
        (
          await runtime.db.query.users.findFirst({
            columns: { isPasswordSetupRequired: true },
            where: { id: user.id },
          })
        )?.isPasswordSetupRequired,
      ).toBe(false);
      expect(
        await runtime.db.query.sessions.findMany({
          columns: { id: true },
          where: { userId: user.id },
        }),
      ).toStrictEqual([]);
      expect(
        await runtime.db.query.verifications.findMany({
          columns: { identifier: true },
          where: { value: user.id },
        }),
      ).toStrictEqual([{ identifier: unrelatedIdentifier }]);
      const oldOpened = await runtime.request(new Request(oldLink));
      expect(oldOpened.status).toBe(302);
      expect(new URL(oldOpened.headers.get("location") ?? "").searchParams.get("error")).toBe(
        "INVALID_TOKEN",
      );
      const oldReset = await runtime.request(
        createAuthRequest("/api/auth/reset-password", {
          token: oldToken,
          newPassword: crypto.randomUUID(),
        }),
      );
      expect(oldReset.status).toBe(400);
      await expect(oldReset.json()).resolves.toMatchObject({ code: "INVALID_TOKEN" });
      const signIn = await runtime.request(
        createAuthRequest(
          "/api/auth/sign-in/email",
          {
            email,
            password: newPassword,
          },
          { "x-real-ip": "198.18.79.2" },
        ),
      );
      expect(signIn.status).toBe(200);
    } finally {
      await runtime.pool.end();
    }
  },
);
