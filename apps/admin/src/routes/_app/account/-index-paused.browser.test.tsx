import { focusManager, onlineManager } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getPasskeysQueryOptions } from "#/lib/apis/account/get-passkeys.api.ts";
import { getSecurityActivityQueryOptions } from "#/lib/apis/account/get-security-activity.api.ts";
import { CURRENT_DEVICE, renderAccount, resetAccount } from "#test/account.tsx";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
const WAITING = "You're offline. Loading will continue when you're back online.";
const SECTIONS = ["devices", "activity", "security"] as const;
afterEach(async () => {
  await resetAccount();
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
});

it("covers each account read pane", () => {
  expect(SECTIONS).toHaveLength(3);
});
it.each(SECTIONS)(
  "replaces paused initial %s reads without claiming an empty result",
  async (section) => {
    onlineManager.setOnline(false);
    const router = await renderAccount(390, `/account?section=${section}`);
    const waiting = page.getByText(WAITING, { exact: true });
    await expect.poll(() => waiting.elements().length).toBe(section === "security" ? 2 : 1);
    const text = document.body.textContent ?? "";
    await expect
      .element(page.getByText(/^Loading(?:…|\.{3})?$/, { exact: true }))
      .not.toBeInTheDocument();
    expect(text).not.toContain("No signed-in devices");
    expect(text).not.toContain("No security activity");
    expect(text).not.toContain("No passkeys yet");
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    await router.options.context.i18n.changeLanguage("zh-CN");
    await expect
      .poll(
        () =>
          page.getByText("网络已断开，恢复连接后将继续加载。", { exact: true }).elements().length,
      )
      .toBe(section === "security" ? 2 : 1);
    onlineManager.setOnline(true);
    await expect
      .element(page.getByText("网络已断开，恢复连接后将继续加载。", { exact: true }))
      .not.toBeInTheDocument();
  },
);

it("retains cached devices and existing controls during paused background reads", async () => {
  const router = await renderAccount(900, "/account?section=devices", [CURRENT_DEVICE]);
  const device = page.getByText("Chrome · macOS", { exact: true });
  await expect.element(device).toBeVisible();
  const control = page.getByRole("button", { name: "Sign out other devices", exact: true });
  onlineManager.setOnline(false);
  void router.options.context.queryClient.refetchQueries({ type: "active" });
  await expect.element(page.getByText(WAITING, { exact: true })).toBeVisible();
  await expect.element(device).toBeVisible();
  await expect.element(control).toBeInTheDocument();
});

it("continues paused activity append at the bottom despite refetchOnReconnect false", async () => {
  const event = {
    id: "019a17e4-3c4b-7000-8000-000000000099",
    occurredAt: "2026-10-14T00:00:00Z",
    action: "user.signIn",
    outcome: "success",
    errorCode: null,
    ipAddress: "192.0.2.1",
    userAgent: null,
    administratorName: null,
    revokedSessionCount: null,
    affectedUserAgent: null,
    passkeyName: null,
  };
  const response = {
    items: [event],
    pagination: {
      pageSize: 20,
      hasNextPage: true,
      hasPreviousPage: false,
      startCursor: "first",
      endCursor: "second",
    },
  };
  const answer = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({ json: response }))
    .mockResolvedValueOnce(
      Response.json({
        json: {
          ...response,
          items: [{ ...event, id: "019a17e4-3c4b-7000-8000-000000000100" }],
          pagination: { ...response.pagination, hasNextPage: false },
        },
      }),
    );
  const router = await renderAccount(900, "/account?section=activity", [], false, answer);
  const region = page.getByRole("region", { name: "Recent activity", exact: true });
  await expect.poll(() => region.getByRole("listitem").elements().length).toBe(1);
  onlineManager.setOnline(false);
  await userEvent.click(page.getByRole("button", { name: "Load more", exact: true }));
  const waiting = page.getByText(WAITING, { exact: true });
  await expect.element(waiting).toBeVisible();
  expect(answer).toHaveBeenCalledTimes(1);
  expect(region.getByRole("listitem").elements()).toHaveLength(1);
  expect(
    region.getByRole("list").element().compareDocumentPosition(waiting.element()) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(getSecurityActivityQueryOptions().refetchOnReconnect).toBe(false);
  focusManager.setFocused(true);
  onlineManager.setOnline(true);
  await expect.poll(() => region.getByRole("listitem").elements().length).toBe(2);
  await expect.element(waiting).not.toBeInTheDocument();
  expect(
    router.options.context.queryClient.getQueryState(getSecurityActivityQueryOptions().queryKey)
      ?.fetchStatus,
  ).toBe("idle");
  expect(answer).toHaveBeenCalledTimes(2);
});

it("retains unsupported empty-passkey instructions during a paused cached-empty refresh", async () => {
  vi.stubGlobal("PublicKeyCredential", undefined);
  const router = await renderAccount(900, "/account?section=security");
  const emptyInstructions = page.getByText(
    "This browser can't create passkeys. Use a browser or device that supports passkeys to add one.",
    { exact: true },
  );
  await expect.element(emptyInstructions).toBeVisible();
  onlineManager.setOnline(false);
  void router.options.context.queryClient.refetchQueries({
    queryKey: getPasskeysQueryOptions().queryKey,
    exact: true,
  });
  await expect.element(page.getByText(WAITING, { exact: true })).toBeVisible();
  await expect.element(emptyInstructions).toBeVisible();
  await expect
    .element(
      page.getByText(
        "This browser can't create passkeys. You can still rename or delete your passkeys here.",
        { exact: true },
      ),
    )
    .not.toBeInTheDocument();
  await expect.element(page.getByText("No passkeys yet.", { exact: true })).not.toBeInTheDocument();
});
