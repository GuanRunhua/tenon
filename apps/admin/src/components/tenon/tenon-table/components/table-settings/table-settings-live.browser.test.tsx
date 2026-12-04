import { flushSync } from "react-dom";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";

import { centre, mouse, stopTouchEmulation, touch } from "#test/pointer.ts";
import {
  button,
  columnCheckbox,
  gear,
  mountSettings,
  popover,
  sectionIds,
  setUpSettings,
  waitForClosed,
} from "#test/table-settings.tsx";

const STORAGE_KEY = "tenon.table:settings-owner:settings-dialog";
const CAP_NOTE = "Some pinned columns are temporarily unpinned to leave room for scrolling.";
beforeEach(() => setUpSettings());
afterEach(async () => {
  localStorage.clear();
  await stopTouchEmulation();
});

function stored() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
}
// The rendered groups, in order; an empty pin group is not rendered.
function sections() {
  return [...document.querySelectorAll<HTMLElement>("[data-column-section]")].map(
    (section) => section.dataset.columnSection,
  );
}
// A real mouse tap on a grip: press and release in place, under the drag's pointer capture.
async function tap(name: string) {
  const point = centre(button(name));
  await mouse("mousePressed", point.x, point.y);
  await mouse("mouseReleased", point.x, point.y);
}

it("writes visibility at once through the owner and storage, from the checkbox or its name", async () => {
  const fixture = await mountSettings();
  const write = vi.spyOn(Storage.prototype, "setItem");
  await userEvent.click(columnCheckbox("Email"));
  await expect.element(columnCheckbox("Email")).toHaveAttribute("aria-checked", "false");
  expect(fixture.changed).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledOnce();
  expect(fixture.result().value.hidden).toStrictEqual(["email", "status"]);
  expect(stored().hidden).toStrictEqual(["status", "email"]);
  // The column name is the checkbox's label.
  await userEvent.click(popover.getByText("Email", { exact: true }));
  await expect.element(columnCheckbox("Email")).toHaveAttribute("aria-checked", "true");
  expect(fixture.changed).toHaveBeenCalledTimes(2);
  expect(stored().hidden).toStrictEqual(["status"]);
  await expect.element(popover).toBeVisible();
});

it("writes keyboard moves and pins at once, and Escape restores a picked-up order", async () => {
  const fixture = await mountSettings();
  const grip = button("Reorder Email");
  grip.element().focus();
  await userEvent.keyboard(" ");
  await expect.element(grip).toHaveAttribute("aria-pressed", "true");
  await userEvent.keyboard("{ArrowUp}");
  await userEvent.keyboard(" ");
  await expect.element(grip).toHaveAttribute("aria-pressed", "false");
  expect(sectionIds("center")).toStrictEqual(["email", "name", "status"]);
  expect(stored().order).toStrictEqual(["email", "name", "status", "actions"]);
  await userEvent.keyboard(" ");
  await userEvent.keyboard("{ArrowDown}");
  expect(stored().order).toStrictEqual(["name", "email", "status", "actions"]);
  await userEvent.keyboard("{Escape}");
  await expect.element(grip).toHaveAttribute("aria-pressed", "false");
  expect(stored().order).toStrictEqual(["email", "name", "status", "actions"]);
  await expect.element(popover).toBeVisible();
  await userEvent.click(button("Pin Email right"));
  expect(fixture.result().value.pinning.end).toStrictEqual(["email", "actions"]);
  expect(stored().pinning).toStrictEqual({ start: [], end: ["email", "actions"] });
});

it("reorders and persists a pointer drag past 4px without a pick-up, and a cancel restores it", async () => {
  const fixture = await mountSettings();
  const grip = button("Reorder Name");
  const start = centre(grip);
  const email = document.querySelector('[data-column-id="email"]')?.getBoundingClientRect();
  if (!email) {
    throw new Error("Expected the Email row");
  }
  const below = email.top + email.height * 0.75;
  await mouse("mousePressed", start.x, start.y);
  await mouse("mouseMoved", start.x, (start.y + below) / 2);
  await mouse("mouseMoved", start.x, below);
  await expect.poll(() => stored()?.order).toStrictEqual(["email", "name", "status", "actions"]);
  // The platform cancels the pointer (for example, the system takes over the gesture); the drag
  // listens for it natively on the window. A mouse is pointer 1 in Chromium.
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true }));
  await expect.poll(() => sectionIds("center")).toStrictEqual(["name", "email", "status"]);
  expect(stored().order).toStrictEqual(["name", "email", "status", "actions"]);
  await mouse("mouseReleased", start.x, below);
  // Motion holds Email over Name's slot until its next layout frame; a press before then grabs Email.
  await expect
    .poll(() => grip.element().contains(document.elementFromPoint(start.x, start.y)))
    .toBe(true);
  await mouse("mousePressed", start.x, start.y);
  await mouse("mouseMoved", start.x, (start.y + below) / 2);
  await mouse("mouseMoved", start.x, below);
  await mouse("mouseReleased", start.x, below);
  await expect.poll(() => sectionIds("center")).toStrictEqual(["email", "name", "status"]);
  expect(fixture.result().value.order).toStrictEqual(["email", "name", "status", "actions"]);
  expect(stored().order).toStrictEqual(["email", "name", "status", "actions"]);
  await expect.element(grip).toHaveAttribute("aria-pressed", "false");
  await expect.element(grip).toHaveFocus();
});

it("writes nothing from a drag that the column lock outlives", async () => {
  const fixture = await mountSettings();
  const start = centre(button("Reorder Name"));
  const email = document.querySelector('[data-column-id="email"]')?.getBoundingClientRect();
  if (!email) {
    throw new Error("Expected the Email row");
  }
  const below = email.top + email.height * 0.75;
  await mouse("mousePressed", start.x, start.y);
  // Past the 4px pick-up, short of Email's midpoint: dragging, with nothing written yet.
  await mouse("mouseMoved", start.x, start.y + 8);
  await expect
    .poll(
      () =>
        getComputedStyle(document.querySelector('[data-column-id="name"]') ?? document.body)
          .opacity,
    )
    .toBe("0");
  // Commit the lock at once; the closing popover stays mounted until its exit frame, so the drag's
  // window listeners still run.
  flushSync(() => fixture.lock(true));
  expect(document.querySelector('[data-column-id="email"]')).not.toBeNull();
  for (const type of ["pointermove", "pointerup"]) {
    window.dispatchEvent(
      new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: start.x, clientY: below }),
    );
  }
  await waitForClosed();
  await mouse("mouseReleased", start.x, below);
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(stored()).toBeNull();
});

it("picks a row up with a tap on its grip and drops it on a tapped grip of its group, writing once", async () => {
  const fixture = await mountSettings();
  const grip = button("Reorder Name");
  await tap("Reorder Name");
  await expect.element(grip).toHaveAttribute("aria-pressed", "true");
  await expect.element(grip).toHaveFocus();
  expect(fixture.changed).not.toHaveBeenCalled();
  await tap("Reorder Status");
  await expect.element(grip).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => sectionIds("center")).toStrictEqual(["email", "status", "name"]);
  expect(fixture.changed).toHaveBeenCalledOnce();
  expect(stored().order).toStrictEqual(["email", "status", "name", "actions"]);
});

it("drops a tapped row in place on a second tap of its grip, by finger too", async () => {
  const fixture = await mountSettings();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(() => matchMedia("(pointer: coarse)").matches).toBe(true);
  const grip = button("Reorder Email");
  for (const pressed of ["true", "false"]) {
    await touch("touchStart", centre(grip));
    await touch("touchEnd");
    await expect.element(grip).toHaveAttribute("aria-pressed", pressed);
  }
  expect(sectionIds("center")).toStrictEqual(["name", "email", "status"]);
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("does not move a tapped row into another group", async () => {
  const fixture = await mountSettings();
  await tap("Reorder Email");
  await expect.element(button("Reorder Email")).toHaveAttribute("aria-pressed", "true");
  await tap("Reorder Actions");
  await expect.element(button("Reorder Email")).toHaveAttribute("aria-pressed", "false");
  await expect.element(button("Reorder Actions")).toHaveAttribute("aria-pressed", "false");
  expect(sectionIds("center")).toStrictEqual(["name", "email", "status"]);
  expect(sectionIds("end")).toStrictEqual(["actions"]);
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("moves a tapped row with arrow keys and restores it with Escape", async () => {
  await mountSettings();
  const grip = button("Reorder Status");
  await tap("Reorder Status");
  await expect.element(grip).toHaveAttribute("aria-pressed", "true");
  await userEvent.keyboard("{ArrowUp}");
  await expect.poll(() => stored()?.order).toStrictEqual(["name", "status", "email", "actions"]);
  await userEvent.keyboard("{Escape}");
  await expect.element(grip).toHaveAttribute("aria-pressed", "false");
  expect(stored().order).toStrictEqual(["name", "email", "status", "actions"]);
  await expect.element(popover).toBeVisible();
});

it("puts a tapped row down when a pointer drag moves another, so Escape keeps the drag", async () => {
  await mountSettings();
  await tap("Reorder Status");
  await expect.element(button("Reorder Status")).toHaveAttribute("aria-pressed", "true");
  const start = centre(button("Reorder Name"));
  const email = document.querySelector('[data-column-id="email"]')?.getBoundingClientRect();
  if (!email) {
    throw new Error("Expected the Email row");
  }
  const below = email.top + email.height * 0.75;
  await mouse("mousePressed", start.x, start.y);
  await mouse("mouseMoved", start.x, (start.y + below) / 2);
  await mouse("mouseMoved", start.x, below);
  await mouse("mouseReleased", start.x, below);
  await expect.poll(() => stored()?.order).toStrictEqual(["email", "name", "status", "actions"]);
  await expect.element(button("Reorder Status")).toHaveAttribute("aria-pressed", "false");
  await userEvent.keyboard("{Escape}");
  expect(stored().order).toStrictEqual(["email", "name", "status", "actions"]);
});

it("puts a picked-up row down on Reset, so Escape cannot restore its old group", async () => {
  const fixture = await mountSettings({
    controlled: true,
    initial: {
      order: ["email", "name", "status", "actions"],
      hidden: [],
      pinning: { start: ["email"], end: ["actions"] },
      density: "standard",
      sizes: {},
    },
  });
  const grip = button("Reorder Email");
  grip.element().focus();
  await userEvent.keyboard(" ");
  await expect.element(grip).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(button("Reset"));
  await expect.poll(() => fixture.result().value.pinning.start).toStrictEqual([]);
  button("Reorder Email").element().focus();
  await userEvent.keyboard("{Escape}");
  expect(fixture.result().value.pinning.start).toStrictEqual([]);
});

it("resets order, visibility, pins and widths, keeping density and absent ids", async () => {
  const fixture = await mountSettings({
    controlled: true,
    initial: {
      order: ["email", "name", "status", "actions", "absent"],
      hidden: ["email", "absent"],
      pinning: { start: ["email"], end: [] },
      density: "comfortable",
      sizes: { name: 350, absent: 111 },
    },
  });
  await userEvent.click(button("Reset"));
  expect(fixture.changed).toHaveBeenCalledOnce();
  expect(fixture.result().value).toStrictEqual({
    order: ["name", "email", "status", "actions"],
    hidden: ["status"],
    pinning: { start: [], end: ["actions"] },
    sizes: { name: 280, email: 280, status: 200, actions: 96 },
    density: "comfortable",
  });
  expect(fixture.changed.mock.calls[0]?.[0]).toMatchObject({
    hidden: ["absent", "status"],
    sizes: { absent: 111 },
  });
  expect(localStorage.length).toBe(0);
});

it("renders only non-empty pin groups and always the unpinned group", async () => {
  await mountSettings();
  expect(sections()).toStrictEqual(["center", "end"]);
  await expect.element(popover.getByRole("region", { name: "Not pinned" })).toBeVisible();
  await userEvent.click(button("Pin Email left"));
  expect(sections()).toStrictEqual(["start", "center", "end"]);
  await userEvent.click(button("Unpin Email"));
  await userEvent.click(button("Unpin Actions"));
  expect(sections()).toStrictEqual(["center"]);
  await userEvent.click(button("Pin Name left"));
  await userEvent.click(button("Pin Email left"));
  expect(sections()).toStrictEqual(["start", "center"]);
  expect(popover.getByText(CAP_NOTE).query()).toBeNull();
});

it("draws an arrow to each edge, Unpin on the pinned side, and names each side", async () => {
  await mountSettings();
  const svg = (name: string) => button(name).element().querySelector("svg");
  const path = (name: string) => svg(name)?.querySelector("path")?.getAttribute("d");
  const left = path("Pin Email left");
  const right = path("Pin Email right");
  expect(right).not.toBe(left);
  // Actions is pinned right by default.
  const unpin = path("Unpin Actions");
  expect([left, right]).not.toContain(unpin);
  expect(path("Pin Actions left")).toBe(left);
  await expect.element(button("Unpin Actions")).toHaveAttribute("aria-pressed", "true");
  expect(getComputedStyle(svg("Pin Email left") ?? document.body).scale).toBe("none");
  await userEvent.click(button("Pin Email left"));
  expect(path("Unpin Email")).toBe(unpin);
  expect(path("Pin Email right")).toBe(right);
  const tooltip = () => document.querySelector('[data-slot="tooltip-content"]')?.textContent;
  // A key press puts the page in keyboard modality, so focusing by script shows the hint.
  await userEvent.keyboard("{Shift}");
  button("Pin Name right").element().focus();
  await expect.poll(tooltip).toBe("Pin Name right");
  await userEvent.keyboard("{Shift}");
  button("Pin Name left").element().focus();
  await expect.poll(tooltip).toBe("Pin Name left");
});

it("reveals pin toggles on hover or keyboard focus, and always on coarse pointers 44px apart", async () => {
  await mountSettings();
  const pins = () => button("Pin Email left").element().parentElement ?? document.body;
  const opacity = () => getComputedStyle(pins()).opacity;
  // Leave the pointer on the gear, outside every row.
  await userEvent.hover(gear);
  await expect.poll(opacity).toBe("0");
  await userEvent.hover(popover.getByText("Email", { exact: true }));
  await expect.poll(opacity).toBe("1");
  // A mouse click leaves focus on the row's checkbox; the toggles still hide once the pointer leaves.
  await userEvent.click(columnCheckbox("Email"));
  expect(document.activeElement).toBe(columnCheckbox("Email").element());
  await userEvent.hover(gear);
  await expect.poll(opacity).toBe("0");
  // Tab into the toggles reveals them; tabbing on into the next row hides them.
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(button("Pin Email left").element());
  await expect.poll(opacity).toBe("1");
  await userEvent.keyboard("{Tab}{Tab}");
  expect(pins().contains(document.activeElement)).toBe(false);
  await expect.poll(opacity).toBe("0");
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(opacity).toBe("1");
  const row = document.querySelector('[data-column-id="email"]')?.getBoundingClientRect();
  expect(row?.height).toBeGreaterThanOrEqual(44);
  expect(centre(button("Pin Email right")).x - centre(button("Pin Email left")).x).toBe(44);
});

it("shows the cap note while pins are capped", async () => {
  await mountSettings({ isCapped: true });
  await expect.element(popover.getByText(CAP_NOTE)).toBeVisible();
});
