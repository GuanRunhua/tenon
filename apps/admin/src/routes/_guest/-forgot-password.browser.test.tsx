import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { getRouter } from "#/router.tsx";
import { getPath, resetSignIn, setUpSignIn } from "#test/sign-in.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";

const REQUEST_PATH = "/api/auth/request-password-reset";
const ADDRESS = "member@example.test";
const routers: ReturnType<typeof getRouter>[] = [];

beforeEach(setUpSignIn);
afterEach(async () => {
  for (const router of routers.splice(0)) {
    router.history.destroy();
    router.options.context.queryClient.clear();
  }
  await resetSignIn();
});

// The generated forgot-password route for a signed-out visitor; each reset request is answered by
// `respond`.
async function renderForgotPassword(respond: (attempt: number) => Response | Promise<Response>) {
  let requests = 0;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = getPath(url);
    if (path === "/api/rpc/account/me") {
      return Response.json(
        {
          json: {
            defined: true,
            code: "UNAUTHORIZED",
            message: "Authentication required.",
            data: { tenon: { ...TENON_ERRORS.UNAUTHORIZED } },
          },
        },
        { status: 401 },
      );
    }
    if (path === REQUEST_PATH) {
      return respond(++requests);
    }
    throw new Error(`Unexpected request ${path}`);
  });
  const router = getRouter();
  routers.push(router);
  router.history.destroy();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/forgot-password"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  await router.load();
  await render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await expect.element(email).toBeVisible();
  return { getRequests: () => fetch.mock.calls.filter(([url]) => getPath(url) === REQUEST_PATH) };
}

const email = page.getByRole("textbox", { name: "Email" });
const send = page.getByRole("button", { name: "Send reset link", exact: true });

async function submitAddress() {
  await userEvent.fill(email, ADDRESS);
  await userEvent.click(send);
}

it("keeps the submit pending until the request settles, then confirms it was sent", async () => {
  const reply = Promise.withResolvers<Response>();
  await renderForgotPassword(() => reply.promise);
  await submitAddress();
  await expect.element(send).toHaveAttribute("aria-busy", "true");
  await expect.element(email).toBeDisabled();
  reply.resolve(Response.json({ status: true }));
  await expect.element(page.getByText(/a password reset link has been sent/)).toBeVisible();
  await expect.element(send).toHaveAttribute("aria-busy", "false");
  await expect.element(email).not.toBeDisabled();
});

it("shows a plain rejection once and sends again", async () => {
  const { getRequests } = await renderForgotPassword((attempt) =>
    attempt === 1 ? new Response(null, { status: 500 }) : Response.json({ status: true }),
  );
  await submitAddress();
  const failure = page.getByText("Something went wrong. Please try again.", { exact: true });
  await expect.element(failure).toBeVisible();
  expect(failure.elements()).toHaveLength(1);
  await expect.element(send).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.click(send);
  await expect.element(page.getByText(/a password reset link has been sent/)).toBeVisible();
  expect(getRequests()).toHaveLength(2);
});

it("locks an unconfirmed request with Reload instead of sending it again", async () => {
  const { getRequests } = await renderForgotPassword(() => {
    throw new TypeError("Failed to fetch");
  });
  await submitAddress();
  await expect.element(page.getByText("We could not confirm the result.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Reload page" })).toBeVisible();
  await expect.element(send).toHaveAttribute("aria-disabled", "true");
  email.element().closest("form")?.requestSubmit();
  // One real input round trip lets a started request reach the transport before counting.
  await userEvent.hover(document.body);
  expect(getRequests()).toHaveLength(1);
});
