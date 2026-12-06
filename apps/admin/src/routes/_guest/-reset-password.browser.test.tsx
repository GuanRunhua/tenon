import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { getRouter } from "#/router.tsx";
import { getPath, resetSignIn, setUpSignIn } from "#test/sign-in.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";

const RESET_PATH = "/api/auth/reset-password";
const PASSWORD = "Valid-password-123!";
const routers: ReturnType<typeof getRouter>[] = [];

beforeEach(setUpSignIn);
afterEach(async () => {
  for (const router of routers.splice(0)) {
    router.history.destroy();
    router.options.context.queryClient.clear();
  }
  await resetSignIn();
});

// The generated reset-password route for a signed-out visitor at `entry`; each reset is answered by
// `respond`.
async function renderResetPassword(
  respond: (attempt: number) => Response | Promise<Response>,
  entry = "/reset-password?token=reset-token",
) {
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
    if (path === RESET_PATH) {
      return respond(++requests);
    }
    if (path === "/api/rpc/account/getSignInOptions") {
      return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
    }
    throw new Error(`Unexpected request ${path}`);
  });
  const router = getRouter();
  routers.push(router);
  router.history.destroy();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: [entry] }),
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
  await expect.element(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  return {
    router,
    getRequests: () => fetch.mock.calls.filter(([url]) => getPath(url) === RESET_PATH),
  };
}

const newPassword = page.getByLabelText(/^New password/);
const confirmation = page.getByLabelText(/^Confirm new password/);
const submit = page.getByRole("button", { name: "Reset password", exact: true });
const newLink = page.getByRole("link", { name: "Request a new link" });

async function submitPassword() {
  await userEvent.fill(newPassword, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(submit);
}

it("keeps the submit pending until the reset settles, then returns to sign-in", async () => {
  const reply = Promise.withResolvers<Response>();
  const { router, getRequests } = await renderResetPassword(() => reply.promise);
  await submitPassword();
  await expect.element(submit).toHaveAttribute("aria-busy", "true");
  await expect.element(newPassword).toBeDisabled();
  reply.resolve(Response.json({ status: true }));
  await expect.poll(() => router.state.location.pathname).toBe("/sign-in");
  expect(router.state.location.search.reason).toBe("password-reset");
  // Native Auth sends JSON text.
  const body = getRequests()[0]?.[1]?.body;
  expect(typeof body === "string" ? JSON.parse(body) : body).toStrictEqual({
    newPassword: PASSWORD,
    token: "reset-token",
  });
});

it("shows the reset's result while sign-in opens, and retries only the navigation when it fails", async () => {
  const { router, getRequests } = await renderResetPassword(() => Response.json({ status: true }));
  const opening = Promise.withResolvers<never>();
  const navigate = vi.spyOn(router, "navigate").mockReturnValueOnce(opening.promise);
  await submitPassword();
  // The result replaces the heading, the form and the way back; nothing to press while it opens.
  await expect.element(page.getByText("Opening sign-in…")).toBeVisible();
  expect(
    page
      .getByRole("heading", { level: 1 })
      .elements()
      .map((heading) => heading.textContent),
  ).toStrictEqual(["Password reset"]);
  // The finished steps lead to the one still running.
  expect(
    page
      .getByRole("main")
      .getByRole("listitem")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["Password changed", "Opening sign-in…"]);
  const main = page.getByRole("main");
  expect(main.getByRole("button").elements()).toHaveLength(0);
  expect(main.getByRole("link").elements()).toHaveLength(0);
  // The page opens after the next one has preloaded.
  await expect.poll(() => navigate).toHaveBeenCalled();
  opening.reject(new Error("navigation failed"));
  await expect
    .element(page.getByText("The sign-in page didn't open. Your password is already reset."))
    .toBeVisible();
  const continueButton = page.getByRole("button", { name: "Continue", exact: true });
  await expect.element(continueButton).toHaveFocus();
  await userEvent.click(continueButton);
  await expect.poll(() => router.state.location.pathname).toBe("/sign-in");
  expect(navigate).toHaveBeenCalledTimes(2);
  expect(getRequests()).toHaveLength(1);
});

it("shows a plain rejection once and resets again", async () => {
  const { router, getRequests } = await renderResetPassword((attempt) =>
    attempt === 1 ? new Response(null, { status: 500 }) : Response.json({ status: true }),
  );
  await submitPassword();
  const failure = page.getByText("Something went wrong. Please try again.", { exact: true });
  await expect.element(failure).toBeVisible();
  expect(failure.elements()).toHaveLength(1);
  await expect.element(submit).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.click(submit);
  await expect.poll(() => router.state.location.pathname).toBe("/sign-in");
  expect(getRequests()).toHaveLength(2);
});

it("locks an unconfirmed reset with Reload instead of sending it again", async () => {
  const { getRequests } = await renderResetPassword(() => {
    throw new TypeError("Failed to fetch");
  });
  await submitPassword();
  await expect.element(page.getByText("We could not confirm the result.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Reload page" })).toBeVisible();
  await expect.element(submit).toHaveAttribute("aria-disabled", "true");
  newPassword.element().closest("form")?.requestSubmit();
  // One real input round trip lets a started reset reach the transport before counting.
  await userEvent.hover(document.body);
  expect(getRequests()).toHaveLength(1);
});

it("offers a new link when the server calls the link invalid", async () => {
  const { getRequests } = await renderResetPassword(() =>
    Response.json({ code: "INVALID_TOKEN", message: "private" }, { status: 400 }),
  );
  await submitPassword();
  await expect.element(newLink).toBeVisible();
  await expect.element(newPassword).not.toBeInTheDocument();
  expect(getRequests()).toHaveLength(1);
});

it("offers a new link at once when the reset link redirect reports an invalid token", async () => {
  await renderResetPassword(() => {
    throw new Error("Unexpected reset");
  }, "/reset-password?error=INVALID_TOKEN");
  await expect.element(newLink).toBeVisible();
  await expect.element(newPassword).not.toBeInTheDocument();
});
