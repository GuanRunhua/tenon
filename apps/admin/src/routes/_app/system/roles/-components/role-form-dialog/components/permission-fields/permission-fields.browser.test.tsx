import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { Permission } from "@tenon/contracts/permissions";

import { PermissionFields } from "./permission-fields.tsx";

// The catalog's controlled value follows the same state boundary as its real form consumer.
async function renderEditor(initial: Permission[]) {
  await page.viewport(1280, 900);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  function Editor() {
    const [value, setValue] = useState(initial);
    return (
      <>
        <PermissionFields value={value} onChange={setValue} />
        <output aria-label="Selection">{JSON.stringify(value)}</output>
      </>
    );
  }
  return render(
    <I18nextProvider i18n={i18n}>
      <Editor />
    </I18nextProvider>,
  );
}
const search = page.getByRole("searchbox", { name: "Search permissions, modules or keys" });
const selection = page.getByRole("status", { name: "Selection" });
const read = page.getByRole("checkbox", { name: "Read users", exact: true });
const write = page.getByRole("checkbox", { name: "Create users", exact: true });
const selectedOnly = page.getByRole("checkbox", { name: "Show selected only", exact: true });
const group = page.getByRole("checkbox", { name: "Select or clear Users current results" });
const button = (name: string) => page.getByRole("button", { name, exact: true });

it("selecting a write checks and locks its module read until writes are removed", async () => {
  await renderEditor([]);
  await userEvent.click(write);
  await expect.element(read).toHaveAttribute("aria-checked", "true");
  await expect.element(read).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(write);
  await expect.element(read).toHaveAttribute("aria-checked", "true");
  await expect.element(read).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.click(read);
  await expect.element(read).toHaveAttribute("aria-checked", "false");
});
it("allows repairing a historical write-only permission set before locking its checked read", async () => {
  await renderEditor(["user.create"]);
  await expect.element(read).toHaveAttribute("aria-checked", "false");
  await expect.element(read).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.click(read);
  await expect.element(read).toHaveAttribute("aria-checked", "true");
  await expect.element(read).toHaveAttribute("aria-disabled", "true");
});
it("scopes filtered batch changes to current results and retains unrelated writes and other modules", async () => {
  await renderEditor(["user.read", "user.update", "role.read"]);
  await userEvent.fill(search, "create");
  await userEvent.click(button("Select current results"));
  await expect
    .element(selection)
    .toHaveTextContent(JSON.stringify(["user.read", "user.create", "user.update", "role.read"]));
  await userEvent.click(button("Clear current results"));
  await expect
    .element(selection)
    .toHaveTextContent(JSON.stringify(["user.read", "user.update", "role.read"]));
  await userEvent.fill(search, "user.read");
  await userEvent.click(button("Clear current results"));
  await expect.element(read).toHaveAttribute("aria-checked", "true");
  await expect.element(read).toHaveAttribute("aria-disabled", "true");
  await userEvent.fill(search, "update");
  await userEvent.click(button("Read only in current results"));
  await expect.element(selection).toHaveTextContent(JSON.stringify(["user.read", "role.read"]));
});
it("shows partial module selection, supports selected-only empty recovery and never invents catalog permissions", async () => {
  await renderEditor(["user.read", "role.read"]);
  await expect.element(group).toHaveAttribute("aria-checked", "mixed");
  await userEvent.click(button("Clear module"));
  await userEvent.click(selectedOnly);
  await expect
    .element(page.getByRole("checkbox", { name: "Read roles", exact: true }))
    .toBeVisible();
  // Marked catalog rows have no individual accessible region.
  expect(document.querySelectorAll("[data-permission-key]")).toHaveLength(1);
  await userEvent.click(button("Clear current results"));
  await expect.element(page.getByText("No selected permissions", { exact: true })).toBeVisible();
  await userEvent.click(button("Show all permissions"));
  await expect.poll(() => document.querySelectorAll("[data-permission-key]").length).toBe(6);
  await expect.element(page.getByText("0 of 9 selected", { exact: true }).first()).toBeVisible();
  await userEvent.fill(search, "not-a-permission");
  await expect.element(page.getByText("No matching permissions", { exact: true })).toBeVisible();
  // The shared compact empty-state marker has no role.
  expect(document.querySelector('[data-slot="empty"]')?.getAttribute("data-size")).toBe("compact");
  await userEvent.click(button("Clear search and filters"));
  await expect.poll(() => document.querySelectorAll("[data-permission-key]").length).toBe(6);
});
it("editing another module preserves a historical write-only grant without normalizing its missing Read", async () => {
  await renderEditor(["user.create"]);
  await userEvent.fill(search, "role.read");
  await userEvent.click(button("Select current results"));
  await expect.element(selection).toHaveTextContent(JSON.stringify(["user.create", "role.read"]));
  await userEvent.click(button("Clear current results"));
  await expect.element(selection).toHaveTextContent(JSON.stringify(["user.create"]));
});
it("module checkbox selects and clears the whole current module while retaining other modules", async () => {
  await renderEditor(["role.read"]);
  await userEvent.click(group);
  await expect.element(group).toHaveAttribute("aria-checked", "true");
  await expect
    .element(selection)
    .toHaveTextContent(
      JSON.stringify([
        "user.read",
        "user.create",
        "user.update",
        "user.disable",
        "user.revokeSessions",
        "user.delete",
        "role.read",
      ]),
    );
  await userEvent.click(group);
  await expect.element(group).toHaveAttribute("aria-checked", "false");
  await expect.element(selection).toHaveTextContent(JSON.stringify(["role.read"]));
});
it("returns keyboard focus to search when selected-only removal retires the final visible permission", async () => {
  await renderEditor(["user.read"]);
  await userEvent.click(selectedOnly);
  read.element().focus();
  await userEvent.keyboard(" ");
  await expect.element(page.getByText("No selected permissions", { exact: true })).toBeVisible();
  await expect.element(search).toHaveFocus();
  await expect.element(selection).toHaveTextContent("[]");
});
it("labels checkboxes with only their visible title while retaining descriptions and whole-row clicks", async () => {
  await renderEditor(["user.read", "user.create"]);
  for (const [control, title] of [
    [write, "Create users"],
    [read, "Read users"],
    [selectedOnly, "Show selected only"],
  ] as const) {
    const element = control.element();
    const labelId = element.getAttribute("aria-labelledby");
    const label = labelId ? document.getElementById(labelId) : null;
    expect(label?.textContent).toBe(title);
    expect(label?.contains(element)).toBe(false);
    await expect.element(control).toHaveAccessibleName(title);
  }
  await expect
    .element(write)
    .toHaveAccessibleDescription("Create an ordinary user account and send its welcome email.");
  await expect
    .element(read)
    .toHaveAccessibleDescription(
      "View users and their assigned roles. Required by selected write permissions",
    );
  await userEvent.click(
    page.getByText("Create an ordinary user account and send its welcome email.", { exact: true }),
  );
  await expect.element(write).toHaveAttribute("aria-checked", "false");
  await expect.element(read).toHaveAttribute("aria-checked", "true");
  await userEvent.click(page.getByText("Show selected only", { exact: true }));
  await expect.element(selectedOnly).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => document.querySelectorAll("[data-permission-key]").length).toBe(1);
});
