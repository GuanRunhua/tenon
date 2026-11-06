import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  button,
  COLUMNS,
  columnCheckbox,
  dialog,
  enter,
  field,
  HELPER,
  mountSettings,
  selectMenu,
  settingsButton,
  setUpSettings,
  waitForClosed,
} from "#test/table-settings.tsx";

beforeEach(() => setUpSettings());
afterEach(() => {
  localStorage.clear();
});

it("starts unchanged, edits a local draft and saves all preferences in one owner/storage write", async () => {
  const fixture = await mountSettings();
  const write = vi.spyOn(Storage.prototype, "setItem");
  await expect.element(button("Save")).toBeDisabled();
  await userEvent.click(columnCheckbox("Email"));
  await userEvent.click(button("Compact"));
  await enter("Name base width", "330.5");
  expect(fixture.result().value.hidden).toStrictEqual(["status"]);
  expect(fixture.result().density).toBe("standard");
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  await userEvent.click(button("Save"));
  expect(fixture.changed).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledOnce();
  expect(fixture.result().value).toMatchObject({
    hidden: ["email", "status"],
    density: "compact",
    sizes: { name: 330.5 },
    resized: ["name"],
  });
  await waitForClosed();
  await expect.element(settingsButton).toHaveFocus();
});

it("describes the draft density and restores the committed explanation after Cancel", async () => {
  const fixture = await mountSettings();
  const write = vi.spyOn(Storage.prototype, "setItem");
  // The density fieldset is described by its own paragraph, which no role reaches.
  const group = button("Standard").element().closest("fieldset");
  const description = group?.querySelector("p");
  expect(description?.textContent).toBe("Default vertical spacing");
  expect(group?.getAttribute("aria-describedby")).toBe(description?.id);
  await userEvent.click(button("Compact"));
  await expect.poll(() => description?.textContent).toBe("Less vertical spacing");
  await userEvent.click(button("Comfortable"));
  await expect.poll(() => description?.textContent).toBe("More vertical spacing");
  expect(fixture.result().density).toBe("standard");
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  await userEvent.click(button("Cancel"));
  await waitForClosed();
  await userEvent.click(settingsButton);
  await expect
    .poll(() => button("Standard").element().closest("fieldset")?.querySelector("p")?.textContent)
    .toBe("Default vertical spacing");
  await expect.element(button("Save")).toBeDisabled();
});

const EXITS = ["Cancel", "Close", "Escape", "Backdrop"] as const;
it.each(EXITS)("discards draft on %s and reopens committed values", async (exit) => {
  expect(EXITS).toHaveLength(4);
  const fixture = await mountSettings();
  await userEvent.click(columnCheckbox("Email"));
  await userEvent.click(button("Comfortable"));
  if (exit === "Escape") {
    await userEvent.keyboard("{Escape}");
  } else if (exit === "Backdrop") {
    // A press on the backdrop's corner, outside the centred popup.
    const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
    if (!backdrop) {
      throw new Error("Expected the dialog backdrop");
    }
    await userEvent.click(page.elementLocator(backdrop), { position: { x: 4, y: 4 } });
  } else {
    await userEvent.click(button(exit));
  }
  await waitForClosed();
  expect(fixture.changed).not.toHaveBeenCalled();
  await userEvent.click(settingsButton);
  await expect.element(button("Save")).toBeDisabled();
  await expect.element(columnCheckbox("Email")).toHaveAttribute("aria-checked", "true");
});

it("resets every draft preference and preserves controlled absent ids through one Save", async () => {
  const fixture = await mountSettings({
    controlled: true,
    initial: {
      order: ["email", "name", "status", "actions", "absent"],
      hidden: ["email", "absent"],
      density: "comfortable",
      enableColumnResizing: false,
      sizes: { name: 350, absent: 111 },
      grow: { name: 3, absent: 7 },
      resized: ["name", "absent"],
    },
  });
  await userEvent.click(button("Reset to default"));
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(fixture.result().density).toBe("comfortable");
  await userEvent.click(button("Save"));
  expect(fixture.changed).toHaveBeenCalledOnce();
  expect(fixture.result().value).toMatchObject({
    density: "standard",
    enableColumnResizing: true,
    sizes: { name: 280 },
    grow: { name: 0.5 },
    resized: [],
  });
  expect(fixture.changed.mock.calls[0]?.[0]).toMatchObject({
    sizes: { absent: 111 },
    grow: { absent: 7 },
    resized: ["absent"],
  });
  expect(localStorage.length).toBe(0);
});

it("honors resize bounds/flags and validates fractional positive growth without imposing an arbitrary cap", async () => {
  const fixture = await mountSettings({ enableColumnResizing: false });
  await expect
    .element(dialog.getByRole("checkbox", { name: "Allow header resizing", exact: true }))
    .toHaveAttribute("aria-disabled", "true");
  await userEvent.click(button("Actions"));
  await expect.element(field("Actions base width")).toBeDisabled();
  await expect.element(button("Reorder Actions")).toBeEnabled();
  await userEvent.click(button("Name"));
  await enter("Name base width", "900");
  await expect.element(button("Save")).toBeDisabled();
  await enter("Name base width", "280.5");
  await userEvent.click(
    dialog.getByRole("checkbox", { name: "Name Auto-fill remaining space", exact: true }),
  );
  await enter("Name growth weight", "0.25");
  await expect.element(button("Save")).toBeEnabled();
  await enter("Name growth weight", "0");
  await expect.element(button("Save")).toBeDisabled();
  await enter("Name growth weight", "12.5");
  await userEvent.click(button("Save"));
  expect(fixture.result().value.grow.name).toBe(12.5);
  expect(fixture.result().value.resized).not.toContain("name");
});

it("rechecks changed native capabilities before saving a draft", async () => {
  const fixture = await mountSettings();
  await userEvent.click(columnCheckbox("Email"));
  await selectMenu("Email", "Pin left");
  fixture.updateColumns(
    HELPER.columns([
      HELPER.accessor("name", { header: "Name", enableHiding: false }),
      HELPER.accessor("email", { header: "Email", enableHiding: false, enablePinning: false }),
      ...COLUMNS.slice(2),
    ]),
  );
  // Email can no longer be hidden, so its checkbox becomes unavailable.
  await expect.element(columnCheckbox("Email")).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(button("Compact"));
  await userEvent.click(button("Save"));
  expect(fixture.result().value.hidden).not.toContain("email");
  expect(fixture.result().value.pinning.start).not.toContain("email");
});
