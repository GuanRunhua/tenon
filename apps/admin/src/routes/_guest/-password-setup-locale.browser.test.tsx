import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import type { Locale } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";
import type { TenonErrorCode } from "@tenon/exceptions";

const PENDING: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: true,
  isSuperAdmin: false,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const PASSWORD = "Valid-password-123!";
let screen: Awaited<ReturnType<typeof render>> | undefined;
const routers: ReturnType<typeof getRouter>[] = [];
const rootAttributes = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
// Replies a test holds open. `afterEach` releases any still held, including after a timeout,
// which can run it before the test body ends.
const heldReplies: PromiseWithResolvers<void>[] = [];
function holdReply() {
  const reply = Promise.withResolvers<void>();
  heldReplies.push(reply);
  return reply;
}
Reflect.deleteProperty(routeTree.options, "shellComponent");
// Each test seeds its own remembered language; another file's must not reach it.
beforeEach(() => {
  localStorage.clear();
});
afterEach(async () => {
  // A released setup continues into its language save and the application's account read, so let
  // it finish before `fetch` is restored.
  for (const reply of heldReplies.splice(0)) {
    reply.resolve();
  }
  for (const router of routers) {
    await vi.waitFor(
      () => {
        if (router.options.context.queryClient.isMutating() > 0) {
          throw new Error("A released setup is still running");
        }
      },
      { timeout: 5000 },
    );
  }
  await screen?.unmount();
  for (const router of routers.splice(0)) {
    router.history.destroy();
    router.options.context.queryClient.clear();
  }
  localStorage.clear();
  // The real application layout stores its tabs.
  sessionStorage.removeItem(TABS_STORAGE_KEY);
  for (const name of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(name);
  }
  for (const attribute of rootAttributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
  vi.restoreAllMocks();
});

function rejectRpc(code: TenonErrorCode, status: number) {
  return Response.json(
    {
      json: {
        defined: true,
        code,
        message: TENON_ERRORS[code].message,
        data: { tenon: TENON_ERRORS[code] },
      },
    },
    { status },
  );
}

// The actual router from setup into the application, against a server that keeps the account's
// setup state and language and, as the API does, refuses a language save before setup. Each
// language save, which these tests send in Chinese, is saved, refused or saved with its reply lost.
// `setupReply` and `saveReply` hold those requests open until the test settles them.
async function renderSetup(
  locale: Locale,
  {
    saveOutcome = "saved",
    setupReply,
    saveReply,
  }: {
    saveOutcome?: "saved" | "refused" | "lost";
    setupReply?: Promise<void>;
    saveReply?: Promise<void>;
  } = {},
) {
  const server = { ...PENDING, locale };
  const requests: string[] = [];
  const localeSaves: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (url === "/api/rpc/account/completePasswordSetup") {
      requests.push("completePasswordSetup");
      await setupReply;
      server.isPasswordSetupRequired = false;
      return new Response(null);
    }
    if (url === "/api/rpc/account/updateLocale" && typeof options?.body === "string") {
      requests.push("updateLocale");
      localeSaves.push(JSON.parse(options.body));
      // The server reads the account when the save arrives, even if its reply is held.
      const isSetupRequired = server.isPasswordSetupRequired;
      await saveReply;
      if (isSetupRequired) {
        return rejectRpc("PASSWORD_SETUP_REQUIRED", 403);
      }
      if (saveOutcome === "refused") {
        return rejectRpc("BAD_REQUEST", 400);
      }
      server.locale = "zh-CN";
      if (saveOutcome === "lost") {
        throw new TypeError("Failed to fetch");
      }
      return Response.json({ json: server });
    }
    if (url === "/api/rpc/account/me") {
      requests.push("me");
      return Response.json({ json: server });
    }
    throw new Error("Unexpected request");
  });
  const router = getRouter();
  routers.push(router);
  router.history.destroy();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/password-setup"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, { ...PENDING, locale });
  await router.load();
  // The guest and application headers open their language menus on hover.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  screen = await render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return { router, requests, localeSaves };
}

async function completeSetupInChinese() {
  await userEvent.fill(page.getByLabelText(/^新密码/), PASSWORD);
  await userEvent.fill(page.getByLabelText(/^确认新密码/), PASSWORD);
  await userEvent.click(page.getByRole("button", { name: "设置密码", exact: true }));
}

it("keeps a language chosen before sign-in through setup and saves it once setup succeeded, before leaving the page", async () => {
  const setupReply = holdReply();
  const saveReply = holdReply();
  // The guest chose 中文 in the language selector before signing in as an English account.
  localStorage.setItem("tenon.locale", "zh-CN");
  const { router, requests, localeSaves } = await renderSetup("en", {
    setupReply: setupReply.promise,
    saveReply: saveReply.promise,
  });
  await completeSetupInChinese();
  await expect.poll(() => requests).toStrictEqual(["completePasswordSetup"]);
  // One real input round trip lets a save started alongside setup reach the transport.
  await userEvent.hover(document.body);
  expect(requests).toStrictEqual(["completePasswordSetup"]);

  setupReply.resolve();
  await expect.poll(() => requests).toStrictEqual(["completePasswordSetup", "updateLocale"]);
  await expect.element(page.getByText("正在打开页面…")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "继续", exact: true }))
    .not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/password-setup");

  saveReply.resolve();
  await expect.element(page.getByText("欢迎，Member", { exact: true })).toBeVisible();
  expect(router.state.location.pathname).toBe("/");
  expect(requests).toStrictEqual(["completePasswordSetup", "updateLocale", "me"]);
  expect(localeSaves).toStrictEqual([{ json: { locale: "zh-CN" } }]);
});

it("opens the application in the account's language when the server refuses the save", async () => {
  localStorage.setItem("tenon.locale", "zh-CN");
  const { localeSaves } = await renderSetup("en", { saveOutcome: "refused" });
  await completeSetupInChinese();
  await expect.element(page.getByText("Welcome, Member", { exact: true })).toBeVisible();
  expect(localeSaves).toHaveLength(1);
  expect(localStorage.getItem("tenon.locale")).toBe("en");
});

it("opens the application in the saved language when the save's reply is lost", async () => {
  localStorage.setItem("tenon.locale", "zh-CN");
  const { localeSaves } = await renderSetup("en", { saveOutcome: "lost" });
  await completeSetupInChinese();
  await expect.element(page.getByText("欢迎，Member", { exact: true })).toBeVisible();
  expect(localeSaves).toHaveLength(1);
});

it("shows a pending account's language without remembering it until the application loads", async () => {
  const { localeSaves } = await renderSetup("zh-CN");
  await expect.element(page.getByLabelText(/^新密码/)).toBeVisible();
  // The next pending account on this browser must not inherit it.
  expect(localStorage.getItem("tenon.locale")).toBeNull();
  await completeSetupInChinese();
  await expect.element(page.getByText("欢迎，Member", { exact: true })).toBeVisible();
  expect(localeSaves).toHaveLength(0);
  expect(localStorage.getItem("tenon.locale")).toBe("zh-CN");
});
