import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { z } from "zod";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import type { emailTemplateSearchConfig, EmailProviderKind } from "@tenon/contracts";
import type { Permission } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

// Render the generated route inside the test page instead of replacing its document shell.
Reflect.deleteProperty(routeTree.options, "shellComponent");

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
type Page = z.output<typeof emailTemplateSearchConfig.offsetOutput>;
type SendResponse = () => Promise<Response>;

// oRPC's reply for a procedure whose output is void.
const VOID_REPLY = { json: null, meta: [["undefined"]] };
const HASH = "9f3a1c2e".repeat(8);
const PAGE: Page = {
  items: [
    {
      id: "auth.password-reset",
      templateKey: "auth.password-reset",
      status: "active",
      currentContentHash: HASH,
      isCurrentVersionRegistered: true,
      versionCount: 2,
      lastSentAt: "2026-11-13T08:57:00.000Z",
    },
    {
      id: "email.test",
      templateKey: "email.test",
      status: "active",
      currentContentHash: "4b7d2c95".repeat(8),
      isCurrentVersionRegistered: false,
      versionCount: 1,
      lastSentAt: null,
    },
  ],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 2,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
  provider: "resend",
};
const ACCOUNT: Account = {
  id: "019a17e4-3c4b-7000-8000-000000000097",
  name: "Mail admin",
  email: "admin@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};

let screen: Awaited<ReturnType<typeof render>> | undefined;
let router: ReturnType<typeof getRouter> | undefined;

afterEach(async () => {
  await screen?.unmount();
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  screen = undefined;
  router = undefined;
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
});

// The actual list route inside the signed-in layout, its RPC answered here.
async function renderList({
  provider = "resend",
  permissions = ["email.read"],
  isSuperAdmin = true,
  send = async () => Response.json(VOID_REPLY),
}: {
  provider?: EmailProviderKind;
  permissions?: Permission[];
  isSuperAdmin?: boolean;
  send?: SendResponse;
} = {}) {
  await page.viewport(1280, 900);
  const sends: { input: unknown; idempotencyKey: string | null }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
    if (path === "/api/rpc/email/listTemplates") {
      return Response.json({ json: { ...PAGE, provider } });
    }
    if (path === "/api/rpc/email/sendTestEmail") {
      sends.push({
        input: JSON.parse(typeof options?.body === "string" ? options.body : "null").json,
        idempotencyKey: new Headers(options?.headers).get("Idempotency-Key"),
      });
      return send();
    }
    if (path === "/api/rpc/email/listMessages") {
      return Response.json({
        json: {
          items: [],
          pagination: {
            pageSize: 20,
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            endCursor: null,
          },
        },
      });
    }
    throw new Error(`Unexpected request ${path}`);
  });
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    history: createMemoryHistory({ initialEntries: ["/system/email-templates"] }),
    context: instance.options.context,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, {
    ...ACCOUNT,
    isSuperAdmin,
    permissions,
  });
  await instance.load();
  screen = await render(<RouterProvider router={instance} />);
  await expect
    .element(page.getByRole("heading", { name: "Email templates", level: 1 }))
    .toBeVisible();
  await expect.element(page.getByRole("row").filter({ hasText: "email.test" })).toBeVisible();
  return { instance, sends };
}

const sendButton = page.getByRole("button", { name: "Send test email", exact: true });
const dialog = page.getByRole("dialog", { name: "Send test email" });

it("lists each template with its current version, marking an unregistered one, under one crumb", async () => {
  await renderList({ isSuperAdmin: false, permissions: ["email.read"] });
  const rows = page.getByRole("rowgroup").nth(1).getByRole("row");
  const cells = (index: number) =>
    rows
      .nth(index)
      .getByRole("cell")
      .elements()
      .map((cell) => cell.textContent);
  expect(cells(0).slice(0, 3)).toStrictEqual([
    "Password reset (self-service)auth.password-reset",
    "9f3a1c2e",
    "2",
  ]);
  expect(cells(1).slice(0, 4)).toStrictEqual([
    "Test emailemail.test",
    "4b7d2c95Unregistered",
    "1",
    "—Empty",
  ]);
  await expect
    .element(rows.nth(0).getByRole("button", { name: "View" }))
    .toHaveAttribute("href", "/system/email-templates/auth.password-reset");
  // The layout and its index page share one address, so the trail names the list once.
  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect.element(trail).toHaveTextContent("SystemEmail templates");
  expect(trail.getByText("Email templates", { exact: true }).elements()).toHaveLength(1);
  // Only a super administrator sends a test email.
  expect(sendButton.query()).toBeNull();
});

it("disables Send test email without a provider and names the missing setting", async () => {
  await renderList({ provider: null });
  await expect.element(sendButton).toHaveAttribute("aria-disabled", "true");
  await userEvent.hover(sendButton);
  await expect
    .element(page.getByText("Email provider not configured (EMAIL_PROVIDER)"))
    .toBeVisible();
  await userEvent.click(sendButton, { force: true });
  expect(dialog.query()).toBeNull();
});

it("sends to the edited recipient in the chosen language and toasts by provider kind", async () => {
  const cases = [
    { provider: "log", title: "Test email written to the API log" },
    { provider: "resend", title: "Test email submitted" },
  ] as const;
  expect(cases).toHaveLength(2);
  for (const { provider, title } of cases) {
    await screen?.unmount();
    vi.restoreAllMocks();
    const { instance, sends } = await renderList({ provider });
    await userEvent.click(sendButton);
    const recipient = dialog.getByRole("textbox", { name: "Recipient" });
    // The sender's own address and the interface language come first.
    await expect.element(recipient).toHaveValue(ACCOUNT.email);
    await expect.element(dialog.getByRole("radio", { name: "English" })).toBeChecked();
    await userEvent.fill(recipient, "delivered@resend.dev");
    await userEvent.click(dialog.getByRole("radio", { name: "中文" }));
    await userEvent.click(dialog.getByRole("button", { name: "Send", exact: true }));
    await expect.element(page.getByText(title)).toBeVisible();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(sends).toHaveLength(1);
    expect(sends[0]?.input).toStrictEqual({ recipient: "delivered@resend.dev", locale: "zh-CN" });
    expect(sends[0]?.idempotencyKey).toMatch(/^[\da-f-]{36}$/);
    await userEvent.click(page.getByRole("button", { name: "View delivery record" }));
    await expect.poll(() => instance.state.location.pathname).toBe("/system/logs/email-delivery");
    expect(instance.state.location.search).toEqual({ q: "delivered@resend.dev" });
  }
});

it("keeps a failed send in the dialog with its reason and a link to the delivery log", async () => {
  const { sends } = await renderList({
    send: async () =>
      Response.json(
        {
          json: {
            defined: true,
            code: "EMAIL_SEND_FAILED",
            message: TENON_ERRORS.EMAIL_SEND_FAILED.message,
            data: { tenon: { ...TENON_ERRORS.EMAIL_SEND_FAILED, data: { kind: "rejected" } } },
          },
        },
        { status: 502 },
      ),
  });
  await userEvent.click(sendButton);
  // Base UI names a link rendered as a Button by the button role.
  const link = dialog.getByRole("button", { name: "View in delivery log" });
  expect(link.query()).toBeNull();
  await userEvent.click(dialog.getByRole("button", { name: "Send", exact: true }));
  await expect
    .element(dialog)
    .toMatchTextContent(/sender domain is not verified or the recipient address is invalid/);
  await expect
    .element(link)
    .toHaveAttribute("href", "/system/logs/email-delivery?q=admin%40example.test");
  expect(sends).toHaveLength(1);
  // The link keeps searching the failed send's recipient once the field names another.
  const recipient = dialog.getByRole("textbox", { name: "Recipient" });
  await userEvent.fill(recipient, "other@example.test");
  await expect.element(recipient).toHaveValue("other@example.test");
  await userEvent.hover(link);
  await expect
    .element(link)
    .toHaveAttribute("href", "/system/logs/email-delivery?q=admin%40example.test");
});

it("sends once when Send is pressed twice", async () => {
  const response = Promise.withResolvers<Response>();
  const { sends } = await renderList({ send: () => response.promise });
  await userEvent.click(sendButton);
  const submit = dialog.getByRole("button", { name: "Send", exact: true });
  await userEvent.click(submit);
  await userEvent.click(submit, { force: true });
  response.resolve(Response.json(VOID_REPLY));
  await expect.element(dialog).not.toBeInTheDocument();
  expect(sends).toHaveLength(1);
});
