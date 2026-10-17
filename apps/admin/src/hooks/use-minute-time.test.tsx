// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useMinuteTime } from "./use-minute-time.ts";

let root: Root | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Clock({ name, isActive = true }: { name: string; isActive?: boolean }) {
  const minute = useMinuteTime(isActive);
  return <output data-name={name}>{new Date(minute).toISOString().slice(11, 16)}</output>;
}

function read() {
  return Array.from(document.querySelectorAll("output"), (output) => output.textContent);
}

it("shares one minute-aligned timer and listener set across subscribers and releases them with the last one", async () => {
  vi.useFakeTimers({ now: new Date("2026-10-16T00:29:30Z") });
  const documentListen = vi.spyOn(document, "addEventListener");
  const windowListen = vi.spyOn(window, "addEventListener");
  const documentRemove = vi.spyOn(document, "removeEventListener");
  const baseline = vi.getTimerCount();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <>
        <Clock name="first" />
        <Clock name="second" />
        <Clock name="third" />
      </>,
    ),
  );
  expect(read()).toStrictEqual(["00:29", "00:29", "00:29"]);
  expect(documentListen.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
  expect(windowListen.mock.calls.map(([type]) => type).sort()).toStrictEqual(["focus", "pageshow"]);
  expect(vi.getTimerCount()).toBe(baseline + 1);
  // The first tick lands on the minute boundary, not 60 seconds after mounting.
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(read()).toStrictEqual(["00:30", "00:30", "00:30"]);
  await act(async () => root?.render(<Clock name="first" />));
  expect(vi.getTimerCount()).toBe(baseline + 1);
  await act(async () => root?.render(null));
  expect(vi.getTimerCount()).toBe(baseline);
  expect(documentRemove.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
});

it("pauses while hidden and resynchronizes on return, while an inactive caller reads without subscribing", async () => {
  vi.useFakeTimers({ now: new Date("2026-10-16T00:30:00Z") });
  let visibility: DocumentVisibilityState = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const baseline = vi.getTimerCount();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<Clock name="inactive" isActive={false} />));
  expect(vi.getTimerCount()).toBe(baseline);
  await act(async () => root?.render(<Clock name="active" />));
  await act(async () => {
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(vi.getTimerCount()).toBe(baseline);
  await act(async () => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(read()).toStrictEqual(["00:30"]);
  await act(async () => {
    visibility = "visible";
    window.dispatchEvent(new Event("focus"));
  });
  expect(read()).toStrictEqual(["00:35"]);
  expect(vi.getTimerCount()).toBe(baseline + 1);
});
