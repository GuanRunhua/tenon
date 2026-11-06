import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanups,
  tabs,
  guard,
  pageMounts,
  renderAccount,
  resetAccount,
  getAccountTabPath,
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

function activityPage(start: number, hasNextPage = true) {
  return {
    items: Array.from({ length: 20 }, (_, index) => ({
      id: `019a17e4-3c4b-7000-8000-${String(start + index).padStart(12, "0")}`,
      occurredAt: "2026-10-14T00:00:00Z",
      action: "user.revokeSession",
      outcome: "success",
      errorCode: null,
      ipAddress: "192.0.2.1",
      userAgent: "Mozilla/5.0 (Macintosh) Chrome/130",
      administratorName: index === 0 ? "Grace" : null,
      revokedSessionCount: 0,
      affectedUserAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/140",
      passkeyName: null,
    })),
    pagination: {
      pageSize: 20,
      hasNextPage,
      hasPreviousPage: start > 0,
      startCursor: `start-${start}`,
      endCursor: `next-${start + 20}`,
    },
  };
}
function activityBody() {
  const body = page
    .getByRole("region", { name: /^(Recent activity|最近活动)$/, exact: true })
    .element();
  if (!body) {
    throw new Error("Expected accessible internal activity scrollport");
  }
  return body;
}

it("reads authenticator addition in the account security history in both languages", async () => {
  const page = activityPage(0, false);
  const router = await renderAccount(900, "/account?section=activity", [], false, async () =>
    Response.json({
      json: {
        ...page,
        items: [{ ...page.items[0], action: "user.addAuthenticator" }],
      },
    }),
  );
  await expect.poll(() => activityBody().textContent).toContain("Add authenticator");
  await router.options.context.i18n.changeLanguage("zh-CN");
  expect(activityBody().textContent).toContain("添加验证器");
  expect(activityBody().textContent).not.toContain("user.addAuthenticator");
});

it("names the passkey of added and removed passkeys in the account security history", async () => {
  const page = activityPage(0, false);
  const router = await renderAccount(900, "/account?section=activity", [], false, async () =>
    Response.json({
      json: {
        ...page,
        items: [
          { ...page.items[0], action: "user.addPasskey", passkeyName: "Safari · iOS" },
          { ...page.items[1], action: "user.removePasskey", passkeyName: "Chrome · macOS" },
        ],
      },
    }),
  );
  await expect.poll(() => activityBody().textContent).toContain("Add passkey");
  expect(activityBody().textContent).toContain("Passkey: Safari · iOS");
  expect(activityBody().textContent).toContain("Remove passkey");
  expect(activityBody().textContent).toContain("Passkey: Chrome · macOS");
  await router.options.context.i18n.changeLanguage("zh-CN");
  expect(activityBody().textContent).toContain("通行密钥：Safari · iOS");
  expect(activityBody().textContent).toContain("删除通行密钥");
});
it("keeps activity scroll position on append/error and resets successful refresh/reentry to 20", async () => {
  const answer = vi
    .fn<(options?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({ json: activityPage(0) }));
  const router = await renderAccount(900, "/account?section=activity", [], false, answer);
  await expect
    .poll(() => page.elementLocator(activityBody()).getByRole("listitem").elements())
    .toHaveLength(20);
  const body = activityBody();
  const scrollCapture = new AbortController();
  cleanups.push(() => scrollCapture.abort());
  expect(body.textContent).toContain("Sessions signed out: 0");
  expect(body.textContent).toContain("Administrator: Grace");
  expect(body.textContent).toContain("Signed-out device: Firefox · Windows");
  body.style.overflowAnchor = "none";
  body.scrollTop = 135;
  let scrollAtAction = body.scrollTop;
  document.addEventListener(
    "click",
    () => {
      scrollAtAction = body.scrollTop;
    },
    { signal: scrollCapture.signal, capture: true },
  );
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(20) }));
  await userEvent.click(button("Load more"), { force: true });
  await expect
    .poll(() => page.elementLocator(body).getByRole("listitem").elements())
    .toHaveLength(40);
  expect(body.scrollTop).toBe(scrollAtAction);
  answer.mockRejectedValueOnce(new TypeError("offline"));
  await userEvent.click(button("Load more"), { force: true });
  await expect.poll(() => body.textContent).toContain("Could not load earlier activity");
  expect(page.elementLocator(body).getByRole("listitem").elements()).toHaveLength(40);
  expect(body.contains(button("Try again"))).toBe(true);
  expect(body.scrollTop).toBe(scrollAtAction);
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(40, false) }));
  await userEvent.click(button("Try again"), { force: true });
  await expect
    .poll(() => page.elementLocator(body).getByRole("listitem").elements())
    .toHaveLength(60);
  expect(body.scrollTop).toBe(scrollAtAction);
  answer.mockRejectedValueOnce(new TypeError("offline"));
  await userEvent.click(button("Refresh"), { force: true });
  await expect.poll(() => document.body.textContent).toContain("Could not refresh.");
  expect(page.elementLocator(body).getByRole("listitem").elements()).toHaveLength(60);
  expect(body.contains(button("Try again"))).toBe(false);
  expect(body.scrollTop).toBe(scrollAtAction);
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(100, false) }));
  await userEvent.click(button("Try again"), { force: true });
  await expect
    .poll(() => page.elementLocator(body).getByRole("listitem").elements())
    .toHaveLength(20);
  expect(body.scrollTop).toBe(0);
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(120, false) }));
  await router.navigate({ to: "/account", search: { section: "devices" } });
  // Devices loads in place of Activity, whose scrollport unmounts; coming back starts afresh.
  await expect
    .poll(() => document.body.textContent)
    .toContain("No signed-in devices are available.");
  expect(body.isConnected).toBe(false);
  await router.navigate({ to: "/account", search: { section: "activity" } });
  await expect
    .poll(() => page.elementLocator(activityBody()).getByRole("listitem").elements())
    .toHaveLength(20);
  expect(activityBody().scrollTop).toBe(0);
});
it("vetoes tab refresh on failed activity read with retained pages and supports initial Retry/empty", async () => {
  const answer = vi
    .fn<(options?: RequestInit) => Promise<Response>>()
    .mockRejectedValueOnce(new TypeError("offline"));
  const router = await renderAccount(390, "/account?section=activity", [], false, answer);
  await expect.poll(() => document.body.textContent).toContain("Could not load recent activity");
  expect(activityBody().contains(button("Try again"))).toBe(false);
  answer.mockResolvedValueOnce(Response.json({ json: { ...activityPage(0, false), items: [] } }));
  await userEvent.click(button("Try again"), { force: true });
  await expect.poll(() => activityBody().textContent).toContain("No security activity yet");
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(0) }));
  await userEvent.click(button("Refresh"), { force: true });
  await expect
    .poll(() => page.elementLocator(activityBody()).getByRole("listitem").elements())
    .toHaveLength(20);
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(20) }));
  await userEvent.click(button("Load more"), { force: true });
  await expect
    .poll(() => page.elementLocator(activityBody()).getByRole("listitem").elements())
    .toHaveLength(40);
  if (!tabs) {
    throw new Error("Expected ambient tabs");
  }
  const mounts = pageMounts;
  answer.mockRejectedValueOnce(new TypeError("offline"));
  await tabs
    ?.getState()
    .refreshTab(
      tabs.getState().tabs.find((tab) => tab.path.startsWith("/account"))?.path ?? "missing",
    );
  expect(pageMounts).toBe(mounts);
  expect(router.state.location.search).toMatchObject({ section: "activity" });
  expect(page.elementLocator(activityBody()).getByRole("listitem").elements()).toHaveLength(40);
});

it("preserves Activity's consumed-signal cancellation and one-page preparation under the shared refresh guard", async () => {
  let reads = 0;
  let abandonedSignal: AbortSignal | undefined;
  const pendingRead = Promise.withResolvers<void>();
  const answer = vi.fn<(options?: RequestInit) => Promise<Response>>((options) => {
    reads++;
    if (reads === 1) {
      return Promise.resolve(Response.json({ json: activityPage(0) }));
    }
    if (reads === 2) {
      const signal = options?.signal;
      if (!signal) {
        throw new Error("Expected consumed Activity signal");
      }
      abandonedSignal = signal;
      pendingRead.resolve();
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), {
          once: true,
        });
      });
    }
    return Promise.resolve(Response.json({ json: activityPage(100, false) }));
  });
  const router = await renderAccount(900, "/account?section=activity", [], false, answer);
  await expect
    .poll(() => page.elementLocator(activityBody()).getByRole("listitem").elements())
    .toHaveLength(20);
  activityBody().scrollTop = 135;
  await userEvent.click(button("Load more"), { force: true });
  await pendingRead.promise;
  if (!tabs || !guard) {
    throw new Error("Expected shared session owners");
  }
  const store = tabs;
  const scope = guard;
  const mounts = pageMounts;
  await store.getState().refreshTab(getAccountTabPath());
  expect(abandonedSignal?.aborted).toBe(true);
  expect(pageMounts).toBe(mounts + 1);
  expect(router.state.location.search).toMatchObject({ section: "activity" });
  expect(page.elementLocator(activityBody()).getByRole("listitem").elements()).toHaveLength(20);
  expect(activityBody().scrollTop).toBe(0);
  expect(page.getByRole("alertdialog").query()).toBeNull();
  expect(scope.isSealed()).toBe(false);
});

it("keeps heading, Refresh and narrow Back outside the keyboard-scrollable activity body while loading", async () => {
  const pending = Promise.withResolvers<Response>();
  await renderAccount(390, "/account?section=activity", [], false, () => pending.promise);
  const body = activityBody();
  expect(body.getAttribute("aria-busy")).toBe("true");
  expect(body.textContent).toContain("Loading");
  expect(page.elementLocator(body).getByRole("heading", { level: 2 }).query()).toBeNull();
  expect(body.contains(button("Refresh"))).toBe(false);
  const back = page.getByRole("button", { name: "My account", exact: true }).element();
  expect(back).toBeDefined();
  expect(back && body.contains(back)).toBe(false);
  pending.resolve(Response.json({ json: { ...activityPage(0, false), items: [] } }));
  await expect.poll(() => body.textContent).toContain("No security activity yet");
});
