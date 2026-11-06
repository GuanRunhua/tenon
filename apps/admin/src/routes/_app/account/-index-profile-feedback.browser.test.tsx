import { QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import {
  getInput,
  cleanups,
  renderAccount,
  resetAccount,
  getRequestPath,
  readJsonBody,
} from "#test/account.tsx";
import { TENON_ERRORS, VALIDATION_RULES } from "@tenon/exceptions";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
afterEach(resetAccount);
const nameInput = page.getByRole("textbox", { name: "Name", exact: true });
function button(name: string) {
  const element = page.getByRole("button", { name, exact: true }).element();
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Expected ${name} button`);
  }
  return element;
}

it("reads the Profile's last sign-in relatively, keeping the full time on hover", async () => {
  vi.setSystemTime(new Date("2026-10-14T00:05:30Z"));
  await renderAccount();
  // A timestamp has no role; poll its semantic datetime marker directly.
  await expect
    .poll(() => document.querySelector('time[datetime="2026-10-14T00:00:00.000Z"]'))
    .not.toBeNull();
  const time = document.querySelector('time[datetime="2026-10-14T00:00:00.000Z"]');
  expect(time?.parentElement?.textContent).toBe("Last sign-in: 5 minutes ago");
  expect(time?.getAttribute("title")).toMatch(/^Oct 14, 2026, /);
});

it("validates an empty Profile name with form feedback instead of native constraint UI", async () => {
  await renderAccount();
  await userEvent.fill(nameInput, "");
  await userEvent.click(button("Save"), { force: true });
  await expect.poll(() => nameInput.query()?.getAttribute("aria-invalid")).toBe("true");
  expect(fetch).not.toHaveBeenCalledWith("/api/rpc/account/updateProfile", expect.anything());
});

it("clears only edited Profile server feedback and keeps uncertain writes locked with reload recovery", async () => {
  await renderAccount();
  await userEvent.fill(nameInput, "Rejected name");
  let attempts = 0;
  vi.mocked(fetch).mockImplementation(async () => {
    attempts++;
    if (attempts > 1) {
      throw new TypeError("offline");
    }
    return Response.json(
      {
        json: {
          defined: true,
          code: "BAD_REQUEST",
          message: TENON_ERRORS.BAD_REQUEST.message,
          data: {
            tenon: {
              ...TENON_ERRORS.BAD_REQUEST,
              data: { issues: [{ path: ["name"], code: VALIDATION_RULES.INVALID_VALUE.code }] },
            },
          },
        },
      },
      { status: 400 },
    );
  });
  await userEvent.click(button("Save"), { force: true });
  await expect.poll(() => document.body.textContent).toContain("Check this field.");
  expect(nameInput.query()?.getAttribute("aria-invalid")).toBe("true");
  await userEvent.fill(nameInput, "Changed name");
  await expect.poll(() => document.body.textContent).not.toContain("Check this field.");
  await userEvent.click(button("Save"), { force: true });
  await expect.poll(() => document.body.textContent).toContain("We could not confirm the result");
  await userEvent.fill(nameInput, "Still uncertain");
  const input = getInput("Name");
  expect(button("Save").disabled).toBe(true);
  expect(button("Reload page")).toBeDefined();
  await userEvent.click(button("Save"), { force: true });
  // A programmatic submission also keeps the lock and its recovery feedback.
  input.form?.requestSubmit();
  // A write would start within the submission's validation microtasks; let a real edit commit
  // after them before counting writes.
  await userEvent.fill(nameInput, "After the locked submit");
  await expect.element(nameInput).toHaveValue("After the locked submit");
  expect(document.body.textContent).toContain("We could not confirm the result");
  expect(attempts).toBe(2);
});

// The Profile form's own feedback region, which holds form-level write failures.

function profileMessage() {
  return nameInput.query()?.closest("form")?.querySelector("[aria-live]")?.textContent ?? "";
}

it("keeps a Profile form-level rejection through edits until the next attempt, then saves once", async () => {
  const router = await renderAccount();
  const respond = vi.mocked(fetch).getMockImplementation();
  const writes: unknown[] = [];
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    if (getRequestPath(url) === "/api/rpc/account/updateProfile") {
      writes.push(readJsonBody(options?.body));
      if (writes.length === 1) {
        return Response.json(
          {
            json: {
              defined: true,
              code: "CONFLICT",
              message: TENON_ERRORS.CONFLICT.message,
              data: { tenon: TENON_ERRORS.CONFLICT },
            },
          },
          { status: 409 },
        );
      }
    }
    if (!respond) {
      throw new Error("Expected the mounted request handler");
    }
    return respond(url, options);
  });
  await userEvent.fill(nameInput, "Conflicting name");
  const input = getInput("Name");
  await userEvent.click(button("Save"), { force: true });
  await expect
    .poll(() => profileMessage())
    .toContain("This change conflicts with an existing record.");
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  // An unrelated edit keeps the form-level failure; the next attempt clears it before validating.
  await userEvent.fill(nameInput, "");
  expect(profileMessage()).toContain("This change conflicts with an existing record.");
  await userEvent.click(button("Save"), { force: true });
  await expect.poll(() => input.getAttribute("aria-invalid")).toBe("true");
  expect(profileMessage()).toBe("");
  expect(writes).toHaveLength(1);
  await userEvent.fill(nameInput, "Confirmed");
  await userEvent.click(button("Save"), { force: true });
  await expect.poll(() => document.body.textContent).toContain("Your profile was saved.");
  expect(profileMessage()).toBe("");
  expect(writes).toHaveLength(2);
  expect(getCachedAccount(router.options.context.queryClient)?.name).toBe("Confirmed");
  expect(button("Save").disabled).toBe(true);
});

it("keeps an acknowledged Profile save when its User list refresh fails, without a write error or another write", async () => {
  const router = await renderAccount();
  const { queryClient } = router.options.context;
  // A retained Users tab keeps its list observed, so the save's list refresh actually refetches.
  let listReads = 0;
  const lists = new QueryObserver(queryClient, {
    queryKey: orpcQuery.user.list.key(),
    queryFn: async () => {
      listReads++;
      if (listReads > 1) {
        throw new TypeError("list refresh failed");
      }
      return null;
    },
  });
  cleanups.push(lists.subscribe(() => {}));
  await expect.poll(() => lists.getCurrentResult().status).toBe("success");
  await userEvent.fill(nameInput, "Confirmed");
  const input = getInput("Name");
  await userEvent.click(button("Save"), { force: true });
  await expect.poll(() => document.body.textContent).toContain("Your profile was saved.");
  expect(lists.getCurrentResult().status).toBe("error");
  expect(listReads).toBe(2);
  expect(getCachedAccount(queryClient)?.name).toBe("Confirmed");
  expect(input.value).toBe("Confirmed");
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(profileMessage()).toBe("");
  expect(button("Save").disabled).toBe(true);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => getRequestPath(url) === "/api/rpc/account/updateProfile"),
  ).toHaveLength(1);
});

// The actual account route and observer exercise first/next/refresh failures without a UI seam.
