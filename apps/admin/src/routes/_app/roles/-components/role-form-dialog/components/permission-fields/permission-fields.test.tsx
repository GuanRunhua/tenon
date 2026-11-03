// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { Permission } from "@tenon/contracts/permissions";

import { PermissionFields } from "./permission-fields.tsx";
it("selecting a write checks and locks its module read until writes are removed", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function Probe() {
    const [value, setValue] = useState<Permission[]>([]);
    return <PermissionFields value={value} onChange={setValue} />;
  }
  try {
    await act(async () =>
      root.render(
        <I18nextProvider i18n={i18n}>
          <Probe />
        </I18nextProvider>,
      ),
    );
    const write = document.querySelector<HTMLElement>('[aria-label="Create users"]');
    const read = document.querySelector<HTMLElement>('[aria-label="Read users"]');
    if (!write || !read) {
      throw new Error("Expected permission controls");
    }
    await act(async () => write.click());
    expect(read.getAttribute("aria-checked")).toBe("true");
    expect(read.getAttribute("aria-disabled")).toBe("true");
    await act(async () => write.click());
    expect(read.getAttribute("aria-checked")).toBe("true");
    expect(read.getAttribute("aria-disabled")).not.toBe("true");
    await act(async () => read.click());
    expect(read.getAttribute("aria-checked")).toBe("false");
  } finally {
    await act(async () => root.unmount());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  }
});

it("allows repairing a historical write-only permission set before locking its checked read", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function Probe() {
    const [value, setValue] = useState<Permission[]>(["user.create"]);
    return <PermissionFields value={value} onChange={setValue} />;
  }
  try {
    await act(async () =>
      root.render(
        <I18nextProvider i18n={i18n}>
          <Probe />
        </I18nextProvider>,
      ),
    );
    const read = document.querySelector<HTMLElement>('[aria-label="Read users"]');
    if (!read) {
      throw new Error("Expected read grant");
    }
    expect(read.getAttribute("aria-checked")).toBe("false");
    expect(read.getAttribute("aria-disabled")).not.toBe("true");
    await act(async () => read.click());
    expect(read.getAttribute("aria-checked")).toBe("true");
    expect(read.getAttribute("aria-disabled")).toBe("true");
  } finally {
    await act(async () => root.unmount());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  }
});

// Mount the actual catalog editor; selection state belongs to its real form-facing value prop.
async function mountEditor(initial: Permission[]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function Probe() {
    const [value, setValue] = useState(initial);
    return (
      <>
        <PermissionFields value={value} onChange={setValue} />
        <output data-selection={JSON.stringify(value)} />
      </>
    );
  }
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <Probe />
      </I18nextProvider>,
    ),
  );
  return {
    close: async () => {
      await act(async () => root.unmount());
      document.body.replaceChildren();
      vi.unstubAllGlobals();
    },
  };
}
// Drive the search as a native controlled input without altering any permission value.
async function searchPermissions(value: string) {
  const input = document.querySelector<HTMLInputElement>(
    'input[aria-label="Search permissions, modules or keys"]',
  );
  if (!input) {
    throw new Error("Expected permission search");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function editorButton(label: string) {
  const button = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  if (!button) {
    throw new Error(`Expected ${label}`);
  }
  return button;
}
it("scopes filtered batch changes to current results and retains unrelated writes and other modules", async () => {
  const fixture = await mountEditor(["user.read", "user.update", "role.read"]);
  try {
    await searchPermissions("create");
    await act(async () => editorButton("Select current results").click());
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual(["user.read", "user.create", "user.update", "role.read"]);
    await act(async () => editorButton("Clear current results").click());
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual(["user.read", "user.update", "role.read"]);
    await searchPermissions("user.read");
    await act(async () => editorButton("Clear current results").click());
    expect(document.querySelector('[aria-label="Read users"]')?.getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(document.querySelector('[aria-label="Read users"]')?.getAttribute("aria-disabled")).toBe(
      "true",
    );
    await searchPermissions("update");
    await act(async () => editorButton("Read only in current results").click());
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual(["user.read", "role.read"]);
  } finally {
    await fixture.close();
  }
});
it("shows partial module selection, supports selected-only empty recovery and never invents catalog permissions", async () => {
  const fixture = await mountEditor(["user.read", "role.read"]);
  try {
    const group = document.querySelector('[aria-label="Select or clear Users current results"]');
    expect(group?.getAttribute("aria-checked")).toBe("mixed");
    await act(async () => editorButton("Clear module").click());
    await act(async () =>
      document.querySelector<HTMLElement>('[aria-label="Show selected only"]')?.click(),
    );
    expect(document.querySelectorAll("[data-permission-key]")).toHaveLength(1);
    expect(document.body.textContent).toContain("role.read");
    await act(async () => editorButton("Clear current results").click());
    expect(document.body.textContent).toContain("No selected permissions");
    await act(async () => editorButton("Show all permissions").click());
    expect(document.querySelectorAll("[data-permission-key]")).toHaveLength(6);
    expect(document.body.textContent).toContain("0 of 8 selected");
    await searchPermissions("not-a-permission");
    expect(document.body.textContent).toContain("No matching permissions");
    // The dialog's small list area takes the compact empty state with a small action.
    const empty = document.querySelector('[data-slot="empty"]');
    expect(empty?.getAttribute("data-size")).toBe("compact");
    expect(empty?.querySelector('[data-slot="empty-content"] button')?.className).toContain(
      "h-(--button-height,--spacing(7))",
    );
    await act(async () => editorButton("Clear search and filters").click());
    expect(document.querySelectorAll("[data-permission-key]")).toHaveLength(6);
  } finally {
    await fixture.close();
  }
});

it("editing another module preserves a historical write-only grant without normalizing its missing Read", async () => {
  const fixture = await mountEditor(["user.create"]);
  try {
    await searchPermissions("role.read");
    await act(async () => editorButton("Select current results").click());
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual(["user.create", "role.read"]);
    await act(async () => editorButton("Clear current results").click());
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual(["user.create"]);
  } finally {
    await fixture.close();
  }
});

it("module checkbox selects and clears the whole current module while retaining other modules", async () => {
  const fixture = await mountEditor(["role.read"]);
  try {
    const group = document.querySelector<HTMLElement>(
      '[aria-label="Select or clear Users current results"]',
    );
    if (!group) {
      throw new Error("Expected User module checkbox");
    }
    await act(async () => group.click());
    expect(group.getAttribute("aria-checked")).toBe("true");
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual([
      "user.read",
      "user.create",
      "user.update",
      "user.disable",
      "user.delete",
      "user.resetPassword",
      "role.read",
    ]);
    await act(async () => group.click());
    expect(group.getAttribute("aria-checked")).toBe("false");
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual(["role.read"]);
  } finally {
    await fixture.close();
  }
});

it("returns keyboard focus to search when selected-only removal retires the final visible permission", async () => {
  const fixture = await mountEditor(["user.read"]);
  try {
    await act(async () =>
      document.querySelector<HTMLElement>('[aria-label="Show selected only"]')?.click(),
    );
    const read = document.querySelector<HTMLElement>('[aria-label="Read users"]');
    if (!read) {
      throw new Error("Expected selected Read");
    }
    await act(async () => {
      read.focus();
      read.click();
    });
    expect(document.body.textContent).toContain("No selected permissions");
    expect(document.activeElement).toBe(document.querySelector('input[type="search"]'));
    expect(
      JSON.parse(document.querySelector("output")?.getAttribute("data-selection") ?? "null"),
    ).toStrictEqual([]);
  } finally {
    await fixture.close();
  }
});

it("labels checkboxes with only their visible title while retaining descriptions and whole-row clicks", async () => {
  const fixture = await mountEditor(["user.read", "user.create"]);
  try {
    const create = document.querySelector<HTMLElement>(
      '[data-permission-key="user.create"] [role="checkbox"]',
    );
    const read = document.querySelector<HTMLElement>(
      '[data-permission-key="user.read"] [role="checkbox"]',
    );
    const selectedOnly = document.querySelector<HTMLElement>('[aria-label="Show selected only"]');
    if (!create || !read || !selectedOnly) {
      throw new Error("Expected labeled permission controls");
    }
    for (const [control, title] of [
      [create, "Create users"],
      [read, "Read users"],
      [selectedOnly, "Show selected only"],
    ] as const) {
      const labelId = control.getAttribute("aria-labelledby");
      const label = labelId ? document.getElementById(labelId) : null;
      expect(label?.textContent).toBe(title);
      expect(label?.contains(control)).toBe(false);
    }
    const descriptionId = create.getAttribute("aria-describedby");
    expect(descriptionId ? document.getElementById(descriptionId)?.textContent : null).toBe(
      "Create an ordinary user account.",
    );
    const readDescriptionId = read.getAttribute("aria-describedby");
    expect(readDescriptionId ? document.getElementById(readDescriptionId)?.textContent : null).toBe(
      "View users and their assigned roles.Required by selected write permissions",
    );
    await act(async () => create.closest("label")?.click());
    expect(create.getAttribute("aria-checked")).toBe("false");
    expect(read.getAttribute("aria-checked")).toBe("true");
    await act(async () => selectedOnly.closest("label")?.click());
    expect(selectedOnly.getAttribute("aria-checked")).toBe("true");
    expect(document.querySelectorAll("[data-permission-key]")).toHaveLength(1);
  } finally {
    await fixture.close();
  }
});
