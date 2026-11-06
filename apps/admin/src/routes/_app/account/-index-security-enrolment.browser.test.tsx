import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getTwoFactorStatusQueryOptions } from "#/lib/apis/account/get-two-factor-status.api.ts";
import {
  FACTOR_URI,
  FACTOR_CODES,
  mockFactorRequests,
  getInput,
  ACCOUNT,
  renderAccount,
  resetAccount,
  readJsonBody,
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

it("places Passkeys after two-factor authentication on the security pane", async () => {
  vi.stubGlobal("PublicKeyCredential", undefined);
  await renderAccount(900, "/account?section=security");
  await expect
    .poll(() => document.body.textContent)
    .toContain("Use a browser or device that supports passkeys to add one.");
  expect(
    [...page.getByRole("main").getByRole("heading", { level: 3 }).elements()].map(
      (heading) => heading.textContent,
    ),
  ).toStrictEqual(["Password", "Two-factor authentication", "Passkeys"]);
});
it("names passkeys in the phone section summary", async () => {
  await renderAccount(390, "/account");
  await expect
    .poll(() => document.body.textContent)
    .toContain("Manage your password, second factor and passkeys");
});

const BACKUP_CODE_LISTS = [
  { codes: FACTOR_CODES },
  { codes: ["One/opaque_CASE-sensitive-code"] },
  { codes: ["Short", "Next/Form+Case", "Legacy-AbCdE-FgHiJ"] },
];
it.each(BACKUP_CODE_LISTS)(
  "enrols email-only and presents the native backup list %j only after proof",
  async ({ codes }) => {
    expect(BACKUP_CODE_LISTS).toHaveLength(3);
    const router = await renderAccount(390, "/account?section=security");
    let hasEnabled = false;
    const paths: string[] = [];
    const bodies: unknown[] = [];
    mockFactorRequests(
      (path, options) => {
        paths.push(path);
        bodies.push(readJsonBody(options?.body));
        if (path.endsWith("/enable")) {
          return Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: codes });
        }
        if (path.endsWith("/send-otp")) {
          return Response.json({ status: true });
        }
        if (path.endsWith("/verify-otp")) {
          hasEnabled = true;
          return Response.json({ token: "secret-native-token", user: { id: ACCOUNT.id } });
        }
        throw new Error("Unexpected factor request");
      },
      () => ({
        twoFactorEnabled: hasEnabled,
        hasAuthenticator: false,
        backupCodesRemaining: hasEnabled ? codes.length : 0,
      }),
    );
    await expect.poll(() => button("Turn on")).toBeDefined();
    await userEvent.click(button("Turn on"), { force: true });
    await expect
      .poll(() => page.getByLabelText("Current password", { exact: true }).query())
      .not.toBeNull();
    await userEvent.click(button("Email code"), { force: true });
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
    await expect
      .poll(() => page.getByLabelText("6-digit code", { exact: true }).query())
      .not.toBeNull();
    expect(paths).toStrictEqual(["/api/auth/two-factor/enable", "/api/auth/two-factor/send-otp"]);
    expect(hasEnabled).toBe(false);
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", {
        name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
      }),
      { force: true },
    );
    expect(paths).toHaveLength(2);
    expect(getInput("6-digit code")?.required).toBe(true);
    expect(getInput("6-digit code")?.maxLength).toBe(6);
    expect(document.body.textContent).not.toContain(codes[0]);
    expect(page.getByRole("img", { name: "Authenticator setup QR code" }).query()).toBeNull();
    for (const invalid of ["12345", "ab1234"]) {
      await userEvent.fill(
        page.getByRole("textbox", { name: "6-digit code", exact: true }),
        invalid,
      );
      await userEvent.click(
        page.getByRole("dialog").getByRole("button", {
          name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
        }),
        { force: true },
      );
      expect(paths).toHaveLength(2);
    }
    await userEvent.fill(
      page.getByRole("textbox", { name: "6-digit code", exact: true }),
      "012345",
    );
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", {
        name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
      }),
      { force: true },
    );
    await expect.poll(() => document.body.textContent).toContain(codes[0]);
    expect(
      [...page.getByRole("list", { name: "Backup codes" }).getByRole("listitem").elements()].map(
        (item) => item.textContent,
      ),
    ).toStrictEqual(codes);
    expect(bodies).toStrictEqual([
      { password: "secret-current-password", method: "totp" },
      {},
      { code: "012345" },
    ]);
    expect(document.body.textContent).toContain("Save these codes somewhere safe");
    expect(page.getByLabelText("6-digit code", { exact: true }).query()).toBeNull();
    const state = JSON.stringify(
      router.options.context.queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => ({ state: mutation.state, options: mutation.options })),
    );
    expect(state).not.toMatch(/secret-current-password|secret-native-token|JBSWY3|Code0|012345/);
    for (const code of codes) {
      expect(state).not.toContain(code);
    }
    await userEvent.click(button("Done"), { force: true });
    await expect.poll(() => document.body.textContent).not.toContain(codes[0]);
    expect(button("Turn off")).toBeDefined();
  },
);

it("shows a real QR/manual key and adds an authenticator without replacing backup codes", async () => {
  const router = await renderAccount(900, "/account?section=security");
  const statusOptions = getTwoFactorStatusQueryOptions();
  const nativePaths: string[] = [];
  let hasAuthenticator = false;
  mockFactorRequests(
    (path) => {
      nativePaths.push(path);
      if (path.endsWith("/get-totp-uri")) {
        return Response.json({ totpURI: FACTOR_URI });
      }
      if (path.endsWith("/verify-totp")) {
        hasAuthenticator = true;
        return Response.json({ token: "native", user: { id: ACCOUNT.id } });
      }
      throw new Error("Unexpected factor request");
    },
    () => ({ twoFactorEnabled: true, hasAuthenticator, backupCodesRemaining: 7 }),
  );
  await expect.poll(() => button("Turn on")).toBeDefined();
  router.options.context.queryClient.setQueryData(statusOptions.queryKey, {
    twoFactorEnabled: true,
    hasAuthenticator: false,
    backupCodesRemaining: 7,
  });
  await expect.poll(() => button("Add authenticator")).toBeDefined();
  await userEvent.click(button("Add authenticator"), { force: true });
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
  await expect.poll(() => document.body.textContent).toContain("JBSWY3DPEHPK3PXP");
  const qr = page.getByRole("img", { name: "Authenticator setup QR code" }).element();
  // The QR's title and vector paths are drawing nodes without roles.
  expect(qr?.querySelector("title")?.textContent).toBe("Authenticator setup QR code");
  expect(qr?.querySelector("path")?.getAttribute("fill")).toBe("#ffffff");
  await userEvent.fill(page.getByRole("textbox", { name: "6-digit code", exact: true }), "012345");
  await userEvent.click(
    page.getByRole("dialog").getByRole("button", {
      name: /^(Continue|Verify and turn on|Verify and add|Verify and add authenticator|Verify authenticator|Regenerate|Turn off)$/,
    }),
    { force: true },
  );
  await expect.poll(() => page.getByLabelText("6-digit code", { exact: true }).query()).toBeNull();
  expect(nativePaths).toStrictEqual([
    "/api/auth/two-factor/get-totp-uri",
    "/api/auth/two-factor/verify-totp",
  ]);
  expect(document.body.textContent).toContain("Backup codes remaining: 7");
});

it.each(BACKUP_CODE_LISTS)(
  "regenerates and displays the native backup list %j, then disables with password only",
  async ({ codes }) => {
    expect(BACKUP_CODE_LISTS).toHaveLength(3);
    const router = await renderAccount(900, "/account?section=security");
    let isEnabled = true;
    const paths: string[] = [];
    mockFactorRequests(
      (path, options) => {
        paths.push(path);
        expect(readJsonBody(options?.body)).toStrictEqual({
          password: "secret-current-password",
        });
        if (path.endsWith("/generate-backup-codes")) {
          return Response.json({ status: true, backupCodes: codes });
        }
        if (path.endsWith("/disable")) {
          isEnabled = false;
          return Response.json({ status: true });
        }
        throw new Error("Unexpected native endpoint");
      },
      () => ({
        twoFactorEnabled: isEnabled,
        hasAuthenticator: isEnabled,
        backupCodesRemaining: isEnabled ? codes.length : 0,
      }),
    );
    await expect.poll(() => button("Turn on")).toBeDefined();
    router.options.context.queryClient.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
      twoFactorEnabled: true,
      hasAuthenticator: true,
      backupCodesRemaining: 5,
    });
    await expect.poll(() => button("Regenerate")).toBeDefined();
    await userEvent.click(button("Regenerate"), { force: true });
    await expect
      .poll(() => page.getByLabelText("Current password", { exact: true }).query())
      .not.toBeNull();
    expect(document.body.textContent).toContain("Every old backup code will stop working");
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
    await expect.poll(() => document.body.textContent).toContain(codes[0]);
    expect(
      [...page.getByRole("list", { name: "Backup codes" }).getByRole("listitem").elements()].map(
        (item) => item.textContent,
      ),
    ).toStrictEqual(codes);
    expect(page.getByLabelText("6-digit code", { exact: true }).query()).toBeNull();
    const state = JSON.stringify(
      router.options.context.queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state),
    );
    for (const code of codes) {
      expect(state).not.toContain(code);
    }
    await userEvent.click(button("Done"), { force: true });
    await expect.poll(() => document.body.textContent).not.toContain(codes[0]);
    await userEvent.click(button("Turn off"), { force: true });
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
    await expect.poll(() => button("Turn on")).toBeDefined();
    expect(paths).toStrictEqual([
      "/api/auth/two-factor/generate-backup-codes",
      "/api/auth/two-factor/disable",
    ]);
  },
);
