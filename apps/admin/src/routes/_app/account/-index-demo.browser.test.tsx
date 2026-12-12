import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getInput, getRequestPath, renderAccount, resetAccount } from "#test/account.tsx";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("MODE", "demo");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await resetAccount();
});

it("validates a demo profile draft and resets it locally after rejecting a save", async () => {
  await renderAccount();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  const save = page.getByRole("button", { name: "Save", exact: true });
  const refusal = page.getByText("Changes can’t be saved in this demo.");
  const original = getInput("Name").value;

  await userEvent.fill(name, "");
  await userEvent.click(save);
  await expect.element(page.getByText("This field is required.")).toBeVisible();
  await expect.element(refusal).not.toBeInTheDocument();
  await userEvent.fill(name, "My unsent draft");
  await userEvent.click(save);
  await expect.element(refusal).toBeVisible();
  await expect.element(name).toHaveValue("My unsent draft");
  await expect.element(save).toHaveFocus();
  await expect.element(page.getByText("Your profile was saved.")).not.toBeInTheDocument();

  await userEvent.click(page.getByRole("button", { name: "Reset", exact: true }));
  await expect.element(name).toHaveValue(original);
  await expect.element(refusal).not.toBeInTheDocument();
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  expect(
    vi
      .mocked(globalThis.fetch)
      .mock.calls.some(([url]) => getRequestPath(url).endsWith("/updateProfile")),
  ).toBe(false);
});
