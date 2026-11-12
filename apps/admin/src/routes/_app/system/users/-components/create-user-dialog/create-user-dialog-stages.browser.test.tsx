import { afterEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanupUserDialogs,
  renderDialogs,
  userDialogs,
  openCreateDialog,
  button,
  nameInput,
  emailInput,
  passwordInput,
  emailChoice,
} from "#test/user-dialogs.tsx";
import { INITIAL_EDIT_VERSION } from "@tenon/contracts";
import { TENON_ERRORS } from "@tenon/exceptions";
afterEach(cleanupUserDialogs);
const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}
it.each(["roles", "email"] as const)(
  "retries a rejected %s stage without repeating known creation or acknowledged assignment",
  async (stage) => {
    const { i18n } = await renderDialogs(true);
    let hasFailed = false;
    let rejectedKey: string | null | undefined;
    const calls: string[] = [];
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
      const path = requestPath(url);
      const key = new Headers(options?.headers).get("idempotency-key");
      calls.push(path);
      if (path.endsWith("signInOptions")) {
        return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
      }
      if (path.endsWith("role/list")) {
        return Response.json({
          json: {
            items: [
              {
                id: ROLE_ID,
                key: "editors",
                name: { en: "Editors" },
                status: "active",
                permissions: [],
                memberCount: 0,
                createdAt: "2026-10-01T00:00:00Z",
                version: 0,
              },
            ],
            pagination: {
              page: 1,
              pageSize: 20,
              total: 1,
              pageCount: 1,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          },
        });
      }
      const failing = stage === "roles" ? "user/setRoles" : "user/sendWelcomeEmail";
      if (path.endsWith(failing) && (!hasFailed || key === rejectedKey)) {
        hasFailed = true;
        rejectedKey = key;
        return Response.json(
          {
            json: {
              defined: true,
              code: stage === "roles" ? "USER_STATE_CONFLICT" : "EMAIL_DELIVERY_FAILED",
              message: "Refused",
              data: {
                tenon:
                  stage === "roles"
                    ? TENON_ERRORS.USER_STATE_CONFLICT
                    : {
                        ...TENON_ERRORS.EMAIL_DELIVERY_FAILED,
                        data: { kind: "quota" },
                      },
              },
            },
          },
          { status: stage === "roles" ? 409 : 502 },
        );
      }
      return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
    });
    const acknowledge = vi.fn<() => void>();
    void openCreateDialog({ onViewDeleted() {}, onAcknowledged: acknowledge });
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.fill(nameInput, "New Person");
    await userEvent.fill(emailInput, "new@example.test");
    await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
    await expect.poll(() => page.getByRole("checkbox", { name: /Editors/ }).query()).not.toBeNull();
    await userEvent.click(page.getByRole("checkbox", { name: /Editors/ }));
    await userEvent.click(emailChoice);
    const submit = button("Create user").element();
    await userEvent.click(submit);
    await expect.poll(() => hasFailed).toBe(true);
    await expect.element(submit).toHaveAttribute("aria-busy", "false");
    await expect.poll(() => document.body.textContent).toContain("Retry remaining steps");
    expect(acknowledge).not.toHaveBeenCalled();
    const failureKey =
      stage === "roles" ? "common:errors.userStateConflict" : "common:errors.emailDelivery.quota";
    await expect.element(page.getByText(i18n.t(failureKey))).toBeVisible();
    // The identity locks, Generate included; only what stays unfinished keeps its skip.
    for (const control of [nameInput, emailInput, passwordInput]) {
      await expect.element(control).toBeDisabled();
    }
    await expect.element(button("Generate")).toBeDisabled();
    expect(document.body.textContent?.includes("Continue without assigning roles")).toBe(
      stage === "roles",
    );
    expect(document.body.textContent).toContain("Continue without email");
    expect(calls.filter((path) => path.endsWith("sendWelcomeEmail"))).toHaveLength(
      stage === "roles" ? 0 : 1,
    );
    expect(
      page
        .getByRole("checkbox", { name: /Editors/ })
        .query()
        ?.getAttribute("aria-disabled") === "true",
    ).toBe(stage === "email");
    const createBody = request.mock.calls.find(([url]) =>
      requestPath(url).endsWith("user/create"),
    )?.[1]?.body;
    if (typeof createBody !== "string") {
      throw new Error("Expected serialized creation input");
    }
    expect(JSON.parse(createBody).json).toStrictEqual({
      name: "New Person",
      email: "new@example.test",
      password: "AbcD2345EfgH6789",
    });
    const assignBody = request.mock.calls.find(([url]) =>
      requestPath(url).endsWith("user/setRoles"),
    )?.[1]?.body;
    if (typeof assignBody !== "string") {
      throw new Error("Expected serialized assignment input");
    }
    expect(JSON.parse(assignBody).json).toStrictEqual({
      userId: "019a17e4-3c4b-7000-8000-000000000002",
      roleIds: [ROLE_ID],
      version: INITIAL_EDIT_VERSION,
    });
    await userEvent.click(button("Retry remaining steps"));
    await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
    await expect
      .element(page.getByText(i18n.t("user:welcomeEmail.sent", { email: "new@example.test" })))
      .toBeVisible();
    expect(calls.filter((path) => path.endsWith("user/create"))).toHaveLength(1);
    expect(calls.filter((path) => path.endsWith("user/setRoles"))).toHaveLength(
      stage === "roles" ? 2 : 1,
    );
    expect(calls.filter((path) => path.endsWith("user/sendWelcomeEmail"))).toHaveLength(
      stage === "email" ? 2 : 1,
    );
    const writeKeys = request.mock.calls
      .filter(([url]) =>
        ["user/create", "user/setRoles", "user/sendWelcomeEmail"].some((operation) =>
          requestPath(url).endsWith(operation),
        ),
      )
      .map(([, options]) => new Headers(options?.headers).get("idempotency-key"));
    const firstKey = writeKeys[0];
    const retryKey = writeKeys.at(-1);
    expect(firstKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(retryKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(retryKey).not.toBe(firstKey);
    expect(writeKeys).toStrictEqual(
      stage === "roles"
        ? [firstKey, firstKey, retryKey, retryKey]
        : [firstKey, firstKey, firstKey, retryKey],
    );
    expect(
      JSON.stringify(
        userDialogs.cache
          ?.getMutationCache()
          .getAll()
          .map((mutation) => mutation.state),
      ),
    ).not.toContain("AbcD2345EfgH6789");
    request.mockRestore();
  },
);

it("skips an unfinished role stage on request, finishing without another write or a claim", async () => {
  await renderDialogs(true);
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = requestPath(url);
    calls.push(path);
    if (path.endsWith("signInOptions")) {
      return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
    }
    if (path.endsWith("role/list")) {
      return Response.json({
        json: {
          items: [
            {
              id: ROLE_ID,
              key: "editors",
              name: { en: "Editors" },
              status: "active",
              permissions: [],
              memberCount: 0,
              createdAt: "2026-10-01T00:00:00Z",
              version: 0,
            },
          ],
          pagination: {
            page: 1,
            pageSize: 20,
            total: 1,
            pageCount: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
      });
    }
    if (path.endsWith("user/setRoles")) {
      return Response.json(
        {
          json: {
            defined: true,
            code: "USER_STATE_CONFLICT",
            message: "Conflict",
            data: { tenon: TENON_ERRORS.USER_STATE_CONFLICT },
          },
        },
        { status: 409 },
      );
    }
    return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
  });
  const acknowledge = vi.fn<() => void>();
  void openCreateDialog({ onViewDeleted() {}, onAcknowledged: acknowledge });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "New Person");
  await userEvent.fill(emailInput, "new@example.test");
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await expect.poll(() => page.getByRole("checkbox", { name: /Editors/ }).query()).not.toBeNull();
  await userEvent.click(page.getByRole("checkbox", { name: /Editors/ }));
  await userEvent.click(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("Continue without assigning roles");
  expect(document.body.textContent).toContain("Role assignment not confirmed.");
  await userEvent.click(button("Continue without assigning roles"));
  await expect
    .poll(() => document.body.textContent)
    .not.toContain("Continue without assigning roles");
  await userEvent.click(button("Retry remaining steps"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(calls.filter((path) => path.endsWith("user/create"))).toHaveLength(1);
  expect(calls.filter((path) => path.endsWith("user/setRoles"))).toHaveLength(1);
  expect(document.body.textContent).not.toContain("Role assignment confirmed.");
  expect(document.body.textContent).toContain("AbcD 2345 EfgH 6789");
});

it("can explicitly finish without an unavailable email and cannot create twice synchronously", async () => {
  await renderDialogs();
  let sends = 0;
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = requestPath(url);
    calls.push(path);
    if (path.endsWith("signInOptions")) {
      return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
    }
    if (path.endsWith("sendWelcomeEmail")) {
      sends++;
      return Response.json(
        {
          json: {
            defined: true,
            code: "SETUP_EMAIL_UNAVAILABLE",
            message: "Unavailable",
            data: { tenon: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE },
          },
        },
        { status: 409 },
      );
    }
    return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
  });
  const acknowledge = vi.fn<() => void>();
  void openCreateDialog({ onViewDeleted() {}, onAcknowledged: acknowledge });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "New Person");
  await userEvent.fill(emailInput, "new@example.test");
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await userEvent.click(emailChoice);
  await userEvent.dblClick(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("Continue without email");
  expect(acknowledge).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain("Role assignment confirmed.");
  await userEvent.click(button("Continue without email"));
  await userEvent.click(button("Retry remaining steps"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(calls.filter((path) => path.endsWith("user/create"))).toHaveLength(1);
  expect(calls.filter((path) => path.endsWith("role/list"))).toHaveLength(0);
  expect(calls.filter((path) => path.endsWith("setRoles"))).toHaveLength(0);
  expect(sends).toBe(1);
  expect(document.body.textContent).not.toContain("A welcome email was sent");
});

it("says the email service is slow once the welcome stage has waited 9 seconds, until it ends", async () => {
  await renderDialogs();
  const sending = Promise.withResolvers<Response>();
  const sendStarted = Promise.withResolvers<void>();
  const created = Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = requestPath(url);
    if (path.endsWith("signInOptions")) {
      return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
    }
    if (path.endsWith("sendWelcomeEmail")) {
      sendStarted.resolve();
      return await sending.promise;
    }
    return created.clone();
  });
  const acknowledge = vi.fn<() => void>();
  void openCreateDialog({ onViewDeleted() {}, onAcknowledged: acknowledge });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "New Person");
  await userEvent.fill(emailInput, "new@example.test");
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await userEvent.click(emailChoice);
  const slow = page.getByText("The email service is responding slowly. Retrying…");
  const finishSend = () => sending.resolve(created.clone());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // A request left pending, even by a failed run, slows the next fake-clock test in this file.
  onTestFinished(() => {
    vi.useRealTimers();
    finishSend();
  });
  await userEvent.click(button("Create user"));
  // The create stage settles first; the 9 seconds count from the welcome request.
  await sendStarted.promise;
  expect(slow.query()).toBeNull();
  await vi.advanceTimersByTimeAsync(9_000);
  vi.useRealTimers();
  await expect.element(slow).toBeVisible();
  finishSend();
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(slow.query()).toBeNull();
});
