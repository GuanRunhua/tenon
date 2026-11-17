import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import type { GetEmailTemplateContentInput, GetEmailTemplateOutput } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

// Render the generated route inside the test page instead of replacing its document shell.
Reflect.deleteProperty(routeTree.options, "shellComponent");

const CURRENT = "a8e2f310".repeat(8);
const OLDER = "2c81e0aa".repeat(8);
const TEMPLATE: GetEmailTemplateOutput = {
  templateKey: "user.welcome",
  status: "active",
  currentContentHash: CURRENT,
  lastSentAt: "2026-11-13T08:57:00.000Z",
  versions: [
    {
      contentHash: CURRENT,
      registeredAt: null,
      commitHash: null,
      isCurrent: true,
      counts: { sent: 0, delivered: 0, bouncedOrComplained: 0, failed: 0 },
    },
    {
      contentHash: OLDER,
      registeredAt: "2026-11-06T16:40:00.000Z",
      commitHash: "973ac99d0e",
      isCurrent: false,
      counts: { sent: 40, delivered: 39, bouncedOrComplained: 0, failed: 1 },
    },
  ],
};
const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000098",
  name: "Mail reader",
  email: "reader@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: ["email.read"],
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

// A version's email: the current one is taller than the older one, so switching shrinks the frame.
function createContent({ contentHash, locale }: GetEmailTemplateContentInput) {
  const height = contentHash === CURRENT ? 600 : 200;
  const subject = `${locale === "en" ? "Welcome" : "欢迎"} ${contentHash.slice(0, 8)}`;
  return {
    subject,
    html: `<html><body style="margin:0"><div style="height:${height}px"><a href="https://example.com/link">${subject}</a></div></body></html>`,
    text: `${subject}\n\nhttps://example.com/link`,
  };
}

// The actual template route inside the signed-in layout, its RPC answered here.
async function renderTemplate(href: string, heading: string, template: unknown = TEMPLATE) {
  await page.viewport(1280, 900);
  const contentRequests: GetEmailTemplateContentInput[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    if (path === "/api/rpc/email/getTemplate") {
      return template instanceof Response ? template : Response.json({ json: template });
    }
    if (path === "/api/rpc/email/getTemplateContent") {
      contentRequests.push(input);
      return Response.json({ json: createContent(input) });
    }
    throw new Error(`Unexpected request ${path}`);
  });
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    history: createMemoryHistory({ initialEntries: [href] }),
    context: instance.options.context,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, ACCOUNT);
  await instance.load();
  screen = await render(<RouterProvider router={instance} />);
  await expect.element(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  return { instance, contentRequests };
}

const versionLink = (hash: string) =>
  page.getByRole("link").filter({ hasText: new RegExp(`^${hash.slice(0, 8)}`) });
const frame = () => document.querySelector<HTMLIFrameElement>("main iframe");

it("shows the current version by default, ignoring an unknown one, and switches versions through the URL", async () => {
  const { instance, contentRequests } = await renderTemplate(
    "/system/email-templates/user.welcome?version=unknown",
    "Welcome",
  );
  const main = page.getByRole("main");
  await expect.element(main).toMatchTextContent("user.welcome");
  await expect
    .element(main)
    .toMatchTextContent(/Current version a8e2f310 · 2 versions · Last sent \S/);
  await expect
    .element(page.getByRole("navigation", { name: "Breadcrumb" }))
    .toHaveTextContent("SystemEmail templatesWelcome");
  await expect
    .element(main.getByRole("button", { name: "View in delivery log" }))
    .toHaveAttribute("href", "/system/logs/email-delivery?templateKey=user.welcome");
  // An unregistered current version leads the list, marked, with no registration or commit.
  await expect.element(versionLink(CURRENT)).toHaveAttribute("aria-current", "page");
  await expect
    .element(versionLink(CURRENT))
    .toHaveTextContent(
      "a8e2f310CurrentUnregisteredNot registered yetSent 0Delivered 0Bounced or spam 0Failed 0",
    );
  await expect
    .element(versionLink(OLDER))
    .toMatchTextContent(/^2c81e0aaRegistered .+ · commit 973ac99Sent 40Delivered 39.*Failed 1$/);
  await expect
    .poll(() => contentRequests.at(-1))
    .toStrictEqual({
      templateKey: "user.welcome",
      contentHash: CURRENT,
      locale: "en",
    });
  expect(main.getByText(/^This is an older version/).query()).toBeNull();

  await userEvent.click(versionLink(OLDER));
  await expect.poll(() => instance.state.location.search).toEqual({ version: OLDER });
  await expect.element(versionLink(OLDER)).toHaveAttribute("aria-current", "page");
  await expect
    .element(main.getByText(/^This is an older version/))
    .toHaveTextContent(
      "This is an older version, 2c81e0aa. Emails are now sent with the current version, a8e2f310.",
    );
  await expect.poll(() => contentRequests.at(-1)?.contentHash).toBe(OLDER);
});

it("previews the email in an inert, script-free frame sized to its content, in either language or as plain text", async () => {
  const { contentRequests } = await renderTemplate(
    "/system/email-templates/user.welcome",
    "Welcome",
  );
  const main = page.getByRole("main");
  await expect.poll(() => frame()?.getBoundingClientRect().height).toBe(600);
  const preview = frame();
  expect(preview?.getAttribute("sandbox")).toBe("allow-same-origin");
  expect(preview?.inert).toBe(true);
  expect(preview?.getAttribute("srcdoc")).toBe(
    createContent({ templateKey: "user.welcome", contentHash: CURRENT, locale: "en" }).html,
  );
  await expect.element(main).toMatchTextContent("SubjectWelcome a8e2f310");
  // Tab moves past the email: its links take no keyboard focus.
  main.getByRole("tab", { name: "Plain text" }).element().focus();
  for (let step = 0; step < 4; step += 1) {
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).not.toBe(preview);
  }

  // A shorter version shrinks the frame, also when both are read and the frame stays in place.
  await userEvent.click(versionLink(OLDER));
  await expect.poll(() => frame()?.getBoundingClientRect().height).toBe(200);
  await userEvent.click(versionLink(CURRENT));
  await expect.poll(() => frame()?.getBoundingClientRect().height).toBe(600);
  const kept = frame();
  await userEvent.click(versionLink(OLDER));
  await expect.poll(() => frame()?.getBoundingClientRect().height).toBe(200);
  expect(frame()).toBe(kept);

  await userEvent.click(main.getByRole("tab", { name: "中文" }));
  await expect.element(main).toMatchTextContent("Subject欢迎 2c81e0aa");
  expect(contentRequests.at(-1)).toStrictEqual({
    templateKey: "user.welcome",
    contentHash: OLDER,
    locale: "zh-CN",
  });
  await userEvent.click(main.getByRole("tab", { name: "Plain text" }));
  await expect
    .element(main.getByRole("tabpanel"))
    .toHaveTextContent("欢迎 2c81e0aa https://example.com/link");
  expect(frame()).toBeNull();
});

it("answers an unknown template with the 404 page leading back to the list", async () => {
  await renderTemplate(
    "/system/email-templates/user.unknown",
    "This item can't be found",
    Response.json(
      {
        json: {
          defined: true,
          code: "NOT_FOUND",
          message: TENON_ERRORS.NOT_FOUND.message,
          data: { tenon: { ...TENON_ERRORS.NOT_FOUND, requestId: "req_unknown_template" } },
        },
      },
      { status: 404 },
    ),
  );
  await expect
    .element(page.getByRole("main").getByText("Back to Email templates"))
    .toHaveAttribute("href", "/system/email-templates");
});
