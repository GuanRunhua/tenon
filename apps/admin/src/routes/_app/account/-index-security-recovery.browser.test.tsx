import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getTwoFactorStatusQueryOptions } from "#/lib/apis/account/get-two-factor-status.api.ts";
import {
  FACTOR_URI,
  FACTOR_CODES,
  mockFactorRequests,
  renderAccount,
  resetAccount,
  getRequestPath,
} from "#test/account.tsx";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
afterEach(resetAccount);
function button(name: string) {
  const element = page.getByRole("button", { name, exact: true }).element();
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Expected ${name} button`);
  }
  return element;
}

const MALFORMED_BACKUP_RESULTS = [
  { name: "missing list", response: {} },

  { name: "empty list", response: { backupCodes: [] } },
  { name: "empty code", response: { backupCodes: [""] } },
  { name: "missing result", response: null },
];
const MALFORMED_BACKUP_WRITES = MALFORMED_BACKUP_RESULTS.flatMap((result) =>
  (["enable", "regenerate"] as const).map((operation) => ({ ...result, operation })),
);
it.each(MALFORMED_BACKUP_WRITES)(
  "locks $operation after a $name ACK without repeating the native write",
  async ({ operation, response }) => {
    expect(MALFORMED_BACKUP_WRITES).toHaveLength(8);
    const router = await renderAccount(900, "/account?section=security");
    await expect.poll(() => button("Turn on")).toBeDefined();
    let attempts = 0;
    const isEnabled = operation === "regenerate";
    mockFactorRequests(
      () => {
        attempts++;
        return Response.json(response === null ? null : { ...response, totpURI: FACTOR_URI });
      },
      () => ({
        twoFactorEnabled: isEnabled,
        hasAuthenticator: isEnabled,
        backupCodesRemaining: isEnabled ? 5 : 0,
      }),
    );
    await router.options.context.queryClient.refetchQueries({
      queryKey: getTwoFactorStatusQueryOptions().queryKey,
    });
    await expect.poll(() => button(isEnabled ? "Regenerate" : "Turn on")).toBeDefined();
    await userEvent.click(button(isEnabled ? "Regenerate" : "Turn on"), { force: true });
    await expect
      .poll(() => page.getByLabelText("Current password", { exact: true }).query())
      .not.toBeNull();
    await userEvent.fill(
      page.getByLabelText("Current password", { exact: true }),
      "secret-current-password",
    );
    const submitButton = page
      .getByRole("dialog")
      .getByRole("button", { name: isEnabled ? "Regenerate" : "Continue", exact: true })
      .element();
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", {
        name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
      }),
      { force: true },
    );
    await expect.poll(() => document.body.textContent).toContain("We could not confirm the result");
    expect(button("Reload page")).toBeDefined();
    // The warning can commit before the busy label returns; retain the original control.
    await expect.poll(() => submitButton.getAttribute("aria-busy")).toBe("false");
    expect(
      page
        .getByRole("dialog")
        .getByRole("button", { name: isEnabled ? "Regenerate" : "Continue", exact: true })
        .element(),
    ).toBe(submitButton);
    expect(submitButton.getAttribute("aria-disabled")).toBe("true");
    expect(page.getByRole("list", { name: "Backup codes" }).query()).toBeNull();
    expect(page.getByLabelText("6-digit code", { exact: true }).query()).toBeNull();
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", {
        name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
      }),
      { force: true },
    );
    expect(attempts).toBe(1);
    const state = JSON.stringify(
      router.options.context.queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state),
    );
    expect(state).not.toContain("secret-current-password");
    expect(state).not.toContain(FACTOR_URI);
  },
);

it("locks unconfirmed enrolment instead of repeating the native write", async () => {
  await renderAccount(900, "/account?section=security");
  let attempts = 0;
  mockFactorRequests(
    () => {
      attempts++;
      throw new TypeError("offline");
    },
    () => ({ twoFactorEnabled: false, hasAuthenticator: false, backupCodesRemaining: 0 }),
  );
  await expect.poll(() => button("Turn on")).toBeDefined();
  await userEvent.click(button("Turn on"), { force: true });
  await expect
    .poll(() => page.getByLabelText("Current password", { exact: true }).query())
    .not.toBeNull();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(
    page.getByRole("dialog").getByRole("button", {
      name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
    }),
    { force: true },
  );
  await expect.poll(() => document.body.textContent).toContain("We could not confirm the result");
  expect(button("Reload page")).toBeDefined();
  await expect.poll(() => button("Continue").getAttribute("aria-disabled")).toBe("true");
  await userEvent.click(
    page.getByRole("dialog").getByRole("button", {
      name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
    }),
    { force: true },
  );
  expect(attempts).toBe(1);
});

const PASSWORD_FACTOR_OPERATIONS = ["disable", "regenerate"] as const;
it.each(PASSWORD_FACTOR_OPERATIONS)(
  "blocks an open %s dialog after failed/changed status reads and keeps read-only recovery reachable",
  async (operation) => {
    expect(PASSWORD_FACTOR_OPERATIONS).toHaveLength(2);
    const router = await renderAccount(900, "/account?section=security");
    await expect.poll(() => button("Turn on")).toBeDefined();
    let isEnabled = true;
    let hasReadFailed = false;
    let nativeWrites = 0;
    const previous = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (url, options) => {
      const path = getRequestPath(url);
      if (path === "/api/rpc/account/getTwoFactorStatus") {
        if (hasReadFailed) {
          throw new TypeError("offline");
        }
        return Response.json({
          json: {
            twoFactorEnabled: isEnabled,
            hasAuthenticator: isEnabled,
            backupCodesRemaining: isEnabled ? 10 : 0,
          },
        });
      }
      if (path.startsWith("/api/auth/two-factor/")) {
        nativeWrites++;
        return Response.json({ status: true, backupCodes: FACTOR_CODES });
      }
      if (previous) {
        return previous(url, options);
      }
      throw new Error("Expected existing request");
    });
    const cache = router.options.context.queryClient;
    const key = getTwoFactorStatusQueryOptions().queryKey;
    await cache.refetchQueries({ queryKey: key });
    await expect
      .poll(() => button(operation === "disable" ? "Turn off" : "Regenerate"))
      .toBeDefined();
    await userEvent.click(button(operation === "disable" ? "Turn off" : "Regenerate"), {
      force: true,
    });
    await expect
      .poll(() => page.getByLabelText("Current password", { exact: true }).query())
      .not.toBeNull();
    await userEvent.fill(
      page.getByLabelText("Current password", { exact: true }),
      "secret-current-password",
    );
    hasReadFailed = true;
    await cache.refetchQueries({ queryKey: key });
    const submit = page
      .getByRole("dialog")
      .getByRole("button", {
        name: operation === "disable" ? "Turn off" : "Regenerate",
        exact: true,
      })
      .element();
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", {
        name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
      }),
      { force: true },
    );
    expect(nativeWrites).toBe(0);
    await expect.poll(() => submit?.getAttribute("aria-disabled")).toBe("true");
    const retry = page.getByRole("dialog").getByRole("button", { name: "Try again", exact: true });
    await expect.element(retry).toBeVisible();
    hasReadFailed = false;
    await userEvent.click(retry, { force: true });
    await expect.poll(() => submit?.getAttribute("aria-disabled")).toBe("false");
    expect(nativeWrites).toBe(0);
    isEnabled = false;
    await cache.refetchQueries({ queryKey: key });
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", {
        name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
      }),
      { force: true },
    );
    expect(nativeWrites).toBe(0);
    await expect.poll(() => submit?.getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("Your security settings changed");
  },
);
