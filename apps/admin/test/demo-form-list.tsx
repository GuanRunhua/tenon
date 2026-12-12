import { MotionConfig } from "motion/react";
import { I18nextProvider } from "react-i18next";
import { expect } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { FormListDemo } from "#/routes/_app/demo/-components/form-list-demo/form-list-demo.tsx";

const i18n = createI18n();

// The Demo runs as the app frame provides Motion; the project's reduced motion settles a drop at
// once. `paddingBlock` gives the window room to scroll around the list.
export async function renderFormListDemo({
  config = {},
  paddingBlock,
}: { config?: TenonFormConfig; paddingBlock?: number } = {}) {
  await i18n.loadNamespaces("demo");
  const demo = (config: TenonFormConfig) => (
    <div style={{ paddingBlock }}>
      <I18nextProvider i18n={i18n}>
        <MotionConfig reducedMotion="user">
          <FormListDemo config={config} />
        </MotionConfig>
      </I18nextProvider>
    </div>
  );
  const screen = await render(demo(config));
  const disclosure = page.getByText("View data", { exact: true }).element();
  if (!(disclosure instanceof HTMLElement)) {
    throw new Error("Missing form data disclosure");
  }
  disclosure.focus({ preventScroll: true });
  await userEvent.keyboard("{Enter}");
  await expect
    .element(page.getByRole("group", { name: "Current model", exact: true }))
    .toBeVisible();
  return { rerender: (next: TenonFormConfig) => screen.rerender(demo(next)) };
}

// Parse a state panel's JSON from the real viewer; empty means nothing has been submitted yet.
export function readPanel(name: "Current model" | "Last submitted payload"): unknown {
  const text = page.getByRole("group", { name, exact: true }).elements()[0]?.textContent ?? "";
  return text === "" ? null : JSON.parse(text);
}
export function isModel(value: unknown): value is { items: { id?: number; name: string }[] } {
  return typeof value === "object" && value !== null && "items" in value;
}
export function modelIds() {
  const model = readPanel("Current model");
  if (!isModel(model)) {
    throw new Error("model missing");
  }
  return model.items.map((item) => item.id ?? null);
}
export function lines() {
  return [...document.querySelectorAll<HTMLElement>("[data-line-key]")];
}
// The rendered line order, by each line's name input.
export function renderedNames() {
  return lines().map((line) => line.querySelector("input")?.value);
}
export function button(name: string) {
  const element = page.getByRole("button", { name, exact: true }).element();
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error("Missing button " + name);
  }
  return element;
}
export function input(name: string) {
  const match = /^items\[(\d+)\]\.name$/.exec(name);
  if (!match) {
    throw new Error("Unexpected item name " + name);
  }
  const element = page
    .getByRole("textbox", { name: "Item " + (Number(match[1]) + 1), exact: true })
    .element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}

// CDP uses the outer test page's coordinates; the rendered Demo lives in a scaled iframe.
function framePoint(point: { x: number; y: number }) {
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  return { x: (frame?.left ?? 0) + point.x * scale, y: (frame?.top ?? 0) + point.y * scale };
}
export async function mouse(input: {
  type: "mouseMoved" | "mousePressed" | "mouseReleased";
  x: number;
  y: number;
}) {
  await cdp().send("Input.dispatchMouseEvent", {
    type: input.type,
    ...framePoint(input),
    button: "left",
    buttons: input.type === "mouseReleased" ? 0 : 1,
    clickCount: input.type === "mouseMoved" ? 0 : 1,
  });
}
export async function touch(input: {
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel";
  touchPoints: { id: number; x: number; y: number }[];
}) {
  await cdp().send("Input.dispatchTouchEvent", {
    type: input.type,
    touchPoints: input.touchPoints.map((point) => ({ id: point.id, ...framePoint(point) })),
  });
}
// The centre of a row's drag handle.
export function handlePoint(row: number) {
  const box = button(`Drag row ${row}`).getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
// Runs a press and fails unless its pointerdown reached the row's drag handle.
export async function pressOnHandle(row: number, press: () => Promise<void>) {
  const handle = button(`Drag row ${row}`);
  const hit: { event?: PointerEvent } = {};
  const record = (event: PointerEvent) => {
    hit.event = event;
  };
  window.addEventListener("pointerdown", record, { capture: true, once: true });
  await press();
  window.removeEventListener("pointerdown", record, { capture: true });
  const target = hit.event?.target;
  if (!(target instanceof Node && handle.contains(target))) {
    // Where the press landed and where the handle is now, to tell a stale point from a lost event.
    const box = handle.getBoundingClientRect();
    const landed = hit.event
      ? `at ${hit.event.clientX},${hit.event.clientY} on ${target instanceof Element ? target.outerHTML.slice(0, 80) : "a non-element target"}`
      : "without a pointerdown in the page";
    throw new Error(
      `The press missed the Drag row ${row} handle: it landed ${landed}; the handle is at ` +
        `${box.x},${box.y} ${box.width}x${box.height} with the window scrolled to ${window.scrollY}`,
    );
  }
}
// Presses a row's handle with the mouse and moves to clientY, past the 4px drag threshold.
export async function dragTo(row: number, y: number) {
  const start = handlePoint(row);
  await mouse({ type: "mouseMoved", ...start });
  await pressOnHandle(row, () => mouse({ type: "mousePressed", ...start }));
  await mouse({ type: "mouseMoved", x: start.x, y });
  return { x: start.x, y };
}
// The clientY just above a line's bottom edge.
export function lineBottom(index: number) {
  const line = lines()[index];
  if (!line) {
    throw new Error(`Missing line ${index + 1}`);
  }
  return line.getBoundingClientRect().bottom - 2;
}
