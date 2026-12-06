import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { Route } from "#/routes/_app/system/logs/email-delivery/index.tsx";
import type { EmailMessage, emailMessageSearchConfig } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";

const BOUNCED: EmailMessage = {
  id: "019a17e4-3c4b-7000-8000-000000000031",
  createdAt: "2026-11-10T08:30:15.000Z",
  finishedAt: "2026-11-10T08:30:16.000Z",
  recipient: "ada@example.test",
  userId: "019a17e4-3c4b-7000-8000-00000000a0a1",
  userName: "Ada",
  isUserDeleted: true,
  templateKey: "user.welcome",
  templateContentHash: "0123456789abcdef0123456789abcdef",
  locale: "zh-CN",
  status: "bounced",
  sendStatus: "sent",
  failureKind: null,
  failureCode: null,
  attempts: 1,
  providerMessageId: "resend-email-1",
  requestId: "request-welcome",
  commitHash: "abc1234",
  idempotencyKey: "email/019a17e4-3c4b-7000-8000-000000000031",
  events: [
    {
      type: "bounced",
      occurredAt: "2026-11-10T08:30:20.000Z",
      reasonType: "Permanent",
      reasonSubType: null,
      reason: null,
    },
  ],
};
// A send without an account, still waiting for its first delivery event.
const SUBMITTED: EmailMessage = {
  ...BOUNCED,
  id: "019a17e4-3c4b-7000-8000-000000000032",
  recipient: "guest@example.test",
  userId: null,
  userName: null,
  isUserDeleted: false,
  templateKey: "auth.password-reset",
  locale: "en",
  status: "submitted",
  events: [],
};
const PAGE: z.output<typeof emailMessageSearchConfig.cursorOutput> = {
  items: [BOUNCED, SUBMITTED],
  pagination: {
    pageSize: 20,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: "start-1",
    endCursor: "end-1",
  },
};
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

// The table's desktop layout, with every column.
beforeEach(async () => {
  await page.viewport(1280, 800);
});
afterEach(() => {
  queryClient.clear();
  localStorage.clear();
});

// The real page component, search validation and API hook under an account that may read the log.
async function renderPage(respond: () => typeof PAGE = () => PAGE) {
  const inputs: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    inputs.push(JSON.parse(typeof options?.body === "string" ? options.body : "null").json);
    return Response.json({ json: respond() });
  });
  const i18n = createI18n();
  await i18n.loadNamespaces("email");
  const component = Route.options.component;
  if (!component) {
    throw new Error("Expected the email delivery log page component");
  }
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({ ability: defineAbilityFor(["email.read"]) }),
    component: Outlet,
  });
  const route = createRoute({
    getParentRoute: () => app,
    path: "system/logs/email-delivery",
    validateSearch: Route.options.validateSearch,
    component,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([route])]),
    history: createMemoryHistory({ initialEntries: ["/system/logs/email-delivery"] }),
  });
  await router.load();
  await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.element(page.getByText(BOUNCED.recipient, { exact: true })).toBeVisible();
  return inputs;
}

// A record's row, found by its recipient.
function findRow(recipient: string) {
  return page.getByRole("row").filter({ hasText: recipient });
}
function cellTexts(recipient: string) {
  return findRow(recipient)
    .getByRole("cell")
    .elements()
    .map((cell) => cell.textContent);
}

it("renders time, recipient, user, template, language and status cells, with a row-open chevron and no row menu", async () => {
  const inputs = await renderPage();
  expect(inputs[0]).toStrictEqual({ pagination: "cursor", pageSize: 20, sort: "-createdAt" });
  // A time element has no role; its machine-readable value is in its datetime attribute.
  expect(document.querySelector("tbody time")?.getAttribute("datetime")).toBe(BOUNCED.createdAt);
  expect(cellTexts(BOUNCED.recipient).slice(1)).toStrictEqual([
    "ada@example.test",
    "AdaDeleted",
    "Welcome",
    "中文",
    "Bounced",
    "",
  ]);
  // An email without an account shows the kit's empty value in the User cell.
  expect(cellTexts(SUBMITTED.recipient).slice(1)).toStrictEqual([
    "guest@example.test",
    "—Empty",
    "Password reset (self-service)",
    "English",
    "Submitted",
    "",
  ]);
  expect(
    page
      .getByRole("row")
      .first()
      .getByRole("cell")
      .elements()
      .some((cell) => cell.textContent === "Details"),
  ).toBe(false);
  // The row's chevron is its only control: the recipient is plain text.
  const controls = findRow(BOUNCED.recipient).getByRole("button").elements();
  expect(controls.map((button) => button.getAttribute("aria-label"))).toStrictEqual([
    "View details",
  ]);
  expect(controls[0]?.getAttribute("aria-haspopup")).toBe("dialog");
  // Without an end pin the chevron column stays in normal flow.
  expect(
    getComputedStyle(findRow(BOUNCED.recipient).getByRole("cell").last().element()).position,
  ).not.toBe("sticky");
  await expect.element(page.getByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();
});

it("fits the table card of a 1440px screen without horizontal scrolling, chevron included", async () => {
  // With the sidebar expanded, a 1440px screen leaves the table card 1110px wide.
  await page.viewport(1110, 800);
  await renderPage();
  const scroller = document.querySelector<HTMLElement>('[data-slot="table-container"]');
  if (!scroller) {
    throw new Error("Expected the table scroll container");
  }
  expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
  const chevron = findRow(BOUNCED.recipient).getByRole("cell").last().element();
  expect(chevron.getBoundingClientRect().right).toBeLessThanOrEqual(
    scroller.getBoundingClientRect().right,
  );
});

it("titles each phone card with its recipient", async () => {
  await page.viewport(390, 800);
  await renderPage();
  expect(
    page
      .getByRole("article")
      .elements()
      .map(
        (card) => document.getElementById(card.getAttribute("aria-labelledby") ?? "")?.textContent,
      ),
  ).toStrictEqual([BOUNCED.recipient, SUBMITTED.recipient]);
  expect(page.getByRole("table").query()).toBeNull();
});

it("opens the record Sheet from a row click without a request and returns focus to the row's chevron", async () => {
  const inputs = await renderPage();
  const chevron = findRow(BOUNCED.recipient).getByRole("button", { name: "View details" });
  const reads = inputs.length;
  await userEvent.click(findRow(BOUNCED.recipient).getByRole("cell").nth(1));
  const sheet = page.getByRole("dialog");
  await expect
    .element(sheet.getByRole("heading", { level: 2 }))
    .toHaveTextContent(BOUNCED.recipient);
  await expect.element(sheet).toMatchTextContent("Permanent");
  expect(inputs).toHaveLength(reads);
  // Focus enters the modal on Close as it opens, before Base UI hides the table.
  await expect.element(sheet.getByRole("button", { name: "Close details" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.element(chevron).toHaveFocus();
});

it("updates the open Sheet from a refetched list and keeps its last copy once the record leaves the page", async () => {
  let current = PAGE;
  await renderPage(() => current);
  await userEvent.click(findRow(BOUNCED.recipient).getByRole("button", { name: "View details" }));
  const sheet = page.getByRole("dialog");
  await expect.element(sheet).toMatchTextContent("Bounced");
  const deliveredEvent: EmailMessage["events"][number] = {
    type: "delivered",
    occurredAt: "2026-11-10T08:30:20.000Z",
    reasonType: null,
    reasonSubType: null,
    reason: null,
  };
  const delivered: EmailMessage = { ...BOUNCED, status: "delivered", events: [deliveredEvent] };
  current = { ...PAGE, items: [delivered, SUBMITTED] };
  await queryClient.invalidateQueries();
  await expect.element(sheet).toMatchTextContent("Delivered");
  expect(sheet.element().textContent).not.toContain("Bounced");
  // Only an event changes; the status stays the same.
  const reason = "250 2.0.0 Accepted by the recipient's server";
  current = {
    ...PAGE,
    items: [{ ...delivered, events: [{ ...deliveredEvent, reason }] }, SUBMITTED],
  };
  await queryClient.invalidateQueries();
  await expect.element(sheet).toMatchTextContent(reason);
  current = { ...PAGE, items: [SUBMITTED] };
  await queryClient.invalidateQueries();
  // The table behind the modal Sheet leaves the accessibility tree, so read its body directly.
  await expect
    .poll(() => document.querySelector("tbody")?.textContent)
    .not.toContain(BOUNCED.recipient);
  await expect
    .element(sheet.getByRole("heading", { level: 2 }))
    .toHaveTextContent(BOUNCED.recipient);
  await expect.element(sheet).toMatchTextContent("Delivered");
  await expect.element(sheet).toMatchTextContent(reason);
});
