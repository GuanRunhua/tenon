import { cdp } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";

// Real mouse and touch input through CDP, shared by the TenonTable harness and the TenonTable and
// DataTable preference tests.

// CDP takes page coordinates, so the test frame's offset and scale are added to a frame point.
function framePoint(x: number, y: number) {
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  return { x: (frame?.left ?? 0) + x * scale, y: (frame?.top ?? 0) + y * scale };
}
// The centre of a control in frame coordinates.
export function centre(locator: Locator | Element) {
  const element = locator instanceof Element ? locator : locator.element();
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}
// A real mouse, driven step by step so a test can act between press, moves and release.
export async function mouse(
  type: "mousePressed" | "mouseMoved" | "mouseReleased",
  x: number,
  y: number,
  clickCount = 1,
) {
  await cdp().send("Input.dispatchMouseEvent", {
    type,
    ...framePoint(x, y),
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: type === "mouseMoved" ? 0 : clickCount,
  });
}
// A real finger through Chromium's touch emulation; an empty point list ends or cancels it.
export async function touch(
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  point?: { x: number; y: number },
) {
  const session = cdp();
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await session.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: point ? [framePoint(point.x, point.y)] : [],
  });
}
export async function stopTouchEmulation() {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
}
