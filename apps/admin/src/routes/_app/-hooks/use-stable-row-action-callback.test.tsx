// @vitest-environment jsdom
import { act, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { useStableRowActionCallback } from "./use-stable-row-action-callback.ts";

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("retains callback identity and forwards typed arguments/results to the latest committed handler", async () => {
  const capture = vi.fn<(callback: (action: "open", row: { id: string }) => string) => void>();
  // Capture the committed public return without changing the hook's production inputs.
  function Probe({ prefix }: { prefix: string }) {
    const callback = useStableRowActionCallback(
      (action: "open", row: { id: string }) => `${prefix}:${action}:${row.id}`,
    );
    expectTypeOf(callback).parameters.toEqualTypeOf<[action: "open", row: { id: string }]>();
    expectTypeOf(callback).returns.toBeString();
    useEffect(() => capture(callback), [callback]);
    return null;
  }
  await act(async () => root.render(<Probe prefix="first" />));
  const callback = capture.mock.lastCall?.[0];
  expect(callback?.("open", { id: "row" })).toBe("first:open:row");
  await act(async () => root.render(<Probe prefix="second" />));
  expect(capture).toHaveBeenCalledOnce();
  expect(callback?.("open", { id: "row" })).toBe("second:open:row");
});

it("keeps separate mounted instances independent", async () => {
  const callbacks = new Map<string, () => string>();
  // Separate hook instances must never share a mutable handler bridge.
  function Probe({ name }: { name: string }) {
    const callback = useStableRowActionCallback(() => name);
    useEffect(() => {
      callbacks.set(name, callback);
    }, [callback, name]);
    return null;
  }
  await act(async () =>
    root.render(
      <>
        <Probe name="first" />
        <Probe name="second" />
      </>,
    ),
  );
  expect(callbacks.get("first")).not.toBe(callbacks.get("second"));
  expect(callbacks.get("first")?.()).toBe("first");
  expect(callbacks.get("second")?.()).toBe("second");
});

it("does not publish a handler from a suspended uncommitted render", async () => {
  const capture = vi.fn<(callback: () => string) => void>();
  const pending = Promise.withResolvers<void>();
  // A suspended render may run the hook, but only a committed layout effect updates its handler.
  function Probe({ value, suspended = false }: { value: string; suspended?: boolean }) {
    const callback = useStableRowActionCallback(() => value);
    useEffect(() => capture(callback), [callback]);
    if (suspended) {
      throw pending.promise;
    }
    return null;
  }
  await act(async () =>
    root.render(
      <Suspense>
        <Probe value="committed" />
      </Suspense>,
    ),
  );
  const callback = capture.mock.lastCall?.[0];
  await act(async () =>
    root.render(
      <Suspense>
        <Probe value="uncommitted" suspended />
      </Suspense>,
    ),
  );
  expect(callback?.()).toBe("committed");
  await act(async () => {
    pending.resolve();
    root.render(
      <Suspense>
        <Probe value="next" />
      </Suspense>,
    );
  });
  expect(callback?.()).toBe("next");
});
