import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import {
  button,
  columnCheckbox,
  dialog,
  enter,
  field,
  mountSettings,
  selectMenu,
  setUpSettings,
} from "#test/table-settings.tsx";

afterEach(() => {
  localStorage.clear();
});

// Rows of the unpinned section, in their rendered order; rows carry no role of their own.
function centerIds() {
  return [...document.querySelectorAll('[data-column-section="center"] [data-column-id]')].map(
    (row) => row.getAttribute("data-column-id"),
  );
}

const WIDTHS = [390, 639, 640, 1440];
it.each(WIDTHS)(
  "hands column selection to details only on narrow screens and preserves the draft (width=%s)",
  async (viewportWidth) => {
    expect(WIDTHS).toHaveLength(4);
    const isNarrow = viewportWidth < 640;
    await setUpSettings(viewportWidth);
    // Records the real calls; each still scrolls.
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView");
    const fixture = await mountSettings();
    const write = vi.spyOn(Storage.prototype, "setItem");
    scroll.mockClear();
    const emailRow = button("Email");
    const email = emailRow.element();
    const columns = button("Columns");
    await userEvent.click(emailRow);
    await expect
      .element(page.getByRole("complementary", { name: "Settings for Email" }))
      .toBeInTheDocument();
    await expect.element(isNarrow ? columns : emailRow).toHaveFocus();
    expect(scroll.mock.calls).toStrictEqual(
      isNarrow ? [[{ block: "start", behavior: "instant" }]] : [],
    );
    await enter("Email base width", "320");
    if (isNarrow) {
      await userEvent.click(columns);
    }
    // Typing focuses the field; on narrow screens Columns hands focus back to the Email row.
    await expect
      .poll(() => document.activeElement)
      .toBe(isNarrow ? email : field("Email base width").element());
    expect(scroll.mock.lastCall).toStrictEqual(
      isNarrow ? [{ block: "nearest", behavior: "instant" }] : undefined,
    );
    await userEvent.click(emailRow);
    await expect.element(isNarrow ? columns : emailRow).toHaveFocus();
    await expect.element(field("Email base width")).toHaveValue(320);
    if (isNarrow) {
      await selectMenu("Email", "Move up");
      await userEvent.click(columns);
    }
    await expect.element(isNarrow ? emailRow : button("Email")).toHaveFocus();
    if (isNarrow) {
      await selectMenu("Email", "Pin left");
      await userEvent.click(columns);
    }
    await expect.poll(() => email.isConnected).toBe(!isNarrow);
    await expect.element(button("Email")).toHaveFocus();
    expect(fixture.result().value.sizes.email).toBe(280);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    await userEvent.click(button("Save"));
    expect(fixture.changed).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce();
    expect(fixture.result().value.sizes.email).toBe(320);
  },
);

it("keeps always-visible columns sortable by keyboard and menu, with independent checkbox naming", async () => {
  await setUpSettings();
  const fixture = await mountSettings();
  const checkbox = columnCheckbox("Name");
  await expect.element(checkbox).toHaveAttribute("aria-disabled", "true");
  const labelId = checkbox.element().getAttribute("aria-labelledby");
  expect(labelId ? document.getElementById(labelId)?.textContent : null).toBe("Name");
  const grip = button("Reorder Name");
  await expect.element(grip).toBeEnabled();
  // Focus the grip by script, then press the key under test.
  grip.element().focus();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(grip).toHaveFocus();
  expect(fixture.changed).not.toHaveBeenCalled();
  await selectMenu("Name", "Move down");
  await userEvent.click(button("Save"));
  expect(fixture.result().value.order).toStrictEqual(["email", "status", "name", "actions"]);
});

it("names global resizing and selected-column growth once through explicit visible labels", async () => {
  await setUpSettings();
  await mountSettings();
  const NAMES = ["Allow header resizing", "Name Auto-fill remaining space"];
  expect(NAMES).toHaveLength(2);
  for (const name of NAMES) {
    const control = dialog.getByRole("checkbox", { name, exact: true });
    await expect.element(control).toBeInTheDocument();
    await expect.element(control).not.toHaveAttribute("aria-label");
    expect(control.element().getAttribute("aria-labelledby")).toBeTruthy();
  }
});

it("restores focus to the replacement column grip after pinning and unpinning across sections", async () => {
  await setUpSettings();
  const fixture = await mountSettings();
  // An empty group shows the compact empty state until a column is pinned into it.
  const emptyGroups = () =>
    [...document.querySelectorAll('[role="dialog"] [data-slot="empty"]')].map((empty) => [
      empty.getAttribute("data-size"),
      empty.textContent,
    ]);
  expect(emptyGroups()).toStrictEqual([["compact", "No columns in this group."]]);
  const tooltip = () => document.querySelector('[data-slot="tooltip-content"]')?.textContent;
  // A key press puts the page in keyboard modality, so focusing by script shows the hint.
  await userEvent.keyboard("{Shift}");
  button("Pin Email left").element().focus();
  await expect.poll(tooltip).toBe("Pin Email left");
  await userEvent.click(button("Pin Email left"));
  await expect.element(button("Reorder Email")).toHaveFocus();
  expect(emptyGroups()).toStrictEqual([]);
  await userEvent.keyboard("{Shift}");
  button("Unpin Email").element().focus();
  await expect.poll(tooltip).toBe("Unpin Email");
  await userEvent.click(button("Unpin Email"));
  await expect.element(button("Reorder Email")).toHaveFocus();
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("moves the pressed selection between rows, density and pin choices without applying the draft", async () => {
  await setUpSettings();
  const fixture = await mountSettings();
  const name = button("Name");
  const email = button("Email");
  await expect.element(name).toHaveAttribute("aria-pressed", "true");
  await expect.element(email).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(email);
  await expect.element(name).toHaveAttribute("aria-pressed", "false");
  await expect.element(email).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(button("Compact"));
  await expect.element(button("Compact")).toHaveAttribute("aria-pressed", "true");
  await expect.element(button("Standard")).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(button("Pin Email left"));
  await expect.element(button("Unpin Email")).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(button("Unpin Email"));
  await expect.element(button("Pin Email left")).toHaveAttribute("aria-pressed", "false");
  expect(fixture.changed).not.toHaveBeenCalled();
});

// CDP takes page coordinates, so the test frame's offset and scale are added to a frame point.
async function mouse(type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) {
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  await cdp().send("Input.dispatchMouseEvent", {
    type,
    x: (frame?.left ?? 0) + x * scale,
    y: (frame?.top ?? 0) + y * scale,
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: type === "mouseMoved" ? 0 : 1,
  });
}

it("supports pointer drag/cancel and keyboard pickup/cancel entirely in the local draft", async () => {
  await setUpSettings();
  const fixture = await mountSettings();
  const grip = button("Reorder Name");
  // Drag the Name grip from its centre to below the middle of the Email row.
  const start = grip.element().getBoundingClientRect();
  const emailRow = document.querySelector('[data-column-id="email"]')?.getBoundingClientRect();
  if (!emailRow) {
    throw new Error("Expected the Email row");
  }
  const x = start.left + start.width / 2;
  const y = start.top + start.height / 2;
  const below = emailRow.top + emailRow.height * 0.75;
  await mouse("mousePressed", x, y);
  await mouse("mouseMoved", x, (y + below) / 2);
  await mouse("mouseMoved", x, below);
  await expect.poll(centerIds).toStrictEqual(["email", "name", "status"]);
  expect(fixture.changed).not.toHaveBeenCalled();
  // The platform cancels the pointer (for example, the system takes over the gesture); the drag
  // listens for it natively on the window. A mouse is pointer 1 in Chromium.
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true }));
  await expect.poll(centerIds).toStrictEqual(["name", "email", "status"]);
  await mouse("mouseReleased", x, below);
  await expect.element(grip).toHaveFocus();
  await userEvent.keyboard(" ");
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(centerIds).toStrictEqual(["email", "name", "status"]);
  await userEvent.keyboard("{Escape}");
  await expect.poll(centerIds).toStrictEqual(["name", "email", "status"]);
  await expect.element(dialog).toBeInTheDocument();
  await expect.element(button("Save")).toBeDisabled();
  const again = grip.element().getBoundingClientRect();
  await mouse("mousePressed", again.left + again.width / 2, again.top + again.height / 2);
  await mouse("mouseMoved", x, (y + below) / 2);
  await mouse("mouseMoved", x, below);
  await mouse("mouseReleased", x, below);
  await expect.poll(centerIds).toStrictEqual(["email", "name", "status"]);
  await userEvent.click(button("Save"));
  expect(fixture.result().value.order).toStrictEqual(["email", "name", "status", "actions"]);
  expect(fixture.changed).toHaveBeenCalledOnce();
});

it("retains the selected column context in Base UI input names", async () => {
  await setUpSettings();
  await mountSettings();
  await expect.element(field("Name base width")).toHaveAccessibleName("Name base width");
  await expect.element(field("Name growth weight")).toHaveAccessibleName("Name growth weight");
});
