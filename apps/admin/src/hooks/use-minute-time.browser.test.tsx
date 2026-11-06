import { afterEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useMinuteTime } from "./use-minute-time.ts";

afterEach(() => {
  vi.useRealTimers();
});

function Clock({ isActive = true }: { isActive?: boolean }) {
  const minute = useMinuteTime(isActive);
  return <output>{new Date(minute).toISOString().slice(11, 16)}</output>;
}

// Each clock is an `output`, whose role is status.
function read() {
  return page
    .getByRole("status")
    .elements()
    .map((output) => output.textContent);
}

it("shares one minute-aligned timer and listener set across subscribers and releases them with the last one", async () => {
  vi.useFakeTimers({ now: new Date("2026-10-16T00:29:30Z") });
  const documentListen = vi.spyOn(document, "addEventListener");
  const windowListen = vi.spyOn(window, "addEventListener");
  const documentRemove = vi.spyOn(document, "removeEventListener");
  const baseline = vi.getTimerCount();
  const screen = await render(
    <>
      <Clock />
      <Clock />
      <Clock />
    </>,
  );
  expect(read()).toStrictEqual(["00:29", "00:29", "00:29"]);
  expect(documentListen.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
  expect(windowListen.mock.calls.map(([type]) => type).sort()).toStrictEqual(["focus", "pageshow"]);
  expect(vi.getTimerCount()).toBe(baseline + 1);
  // The first tick lands on the minute boundary, not 60 seconds after mounting.
  await vi.advanceTimersByTimeAsync(30_000);
  expect(read()).toStrictEqual(["00:30", "00:30", "00:30"]);
  await screen.rerender(<Clock />);
  expect(vi.getTimerCount()).toBe(baseline + 1);
  await screen.rerender(null);
  expect(vi.getTimerCount()).toBe(baseline);
  expect(documentRemove.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
});

// Headless Chromium keeps the test page visible and focused, so the page's visibility is set
// through its getter and the browser's visibility and focus events are sent to the page.
it("pauses while hidden and resynchronizes on return, while an inactive caller reads without subscribing", async () => {
  vi.useFakeTimers({ now: new Date("2026-10-16T00:30:00Z") });
  let visibility: DocumentVisibilityState = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const baseline = vi.getTimerCount();
  const screen = await render(<Clock isActive={false} />);
  expect(vi.getTimerCount()).toBe(baseline);
  await screen.rerender(<Clock />);
  visibility = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  expect(vi.getTimerCount()).toBe(baseline);
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(read()).toStrictEqual(["00:30"]);
  visibility = "visible";
  window.dispatchEvent(new Event("focus"));
  await expect.element(page.getByRole("status")).toHaveTextContent("00:35");
  expect(vi.getTimerCount()).toBe(baseline + 1);
});
