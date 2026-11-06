import { Suspense, useEffect } from "react";
import { expect, expectTypeOf, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useStableRowActionCallback } from "./use-stable-row-action-callback.ts";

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
  const screen = await render(<Probe prefix="first" />);
  const callback = capture.mock.lastCall?.[0];
  expect(callback?.("open", { id: "row" })).toBe("first:open:row");
  await screen.rerender(<Probe prefix="second" />);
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
  await render(
    <>
      <Probe name="first" />
      <Probe name="second" />
    </>,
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
  const screen = await render(
    <Suspense>
      <Probe value="committed" />
    </Suspense>,
  );
  const callback = capture.mock.lastCall?.[0];
  await screen.rerender(
    <Suspense fallback={<p>Waiting</p>}>
      <Probe value="uncommitted" suspended />
    </Suspense>,
  );
  await expect.element(page.getByText("Waiting")).toBeVisible();
  expect(callback?.()).toBe("committed");
  pending.resolve();
  await screen.rerender(
    <Suspense>
      <Probe value="next" />
    </Suspense>,
  );
  expect(callback?.()).toBe("next");
});
