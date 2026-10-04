import { afterEach, expect, it, vi } from "vite-plus/test";

import { runThemeTransition } from "./theme-transition.instance.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// A deferred browser transition lets the test independently control snapshots and animation completion.
function installTransition(isReduced = false) {
  const properties = new Map<string, string>();
  const dataset: Record<string, string> = {};
  const ready = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  let update: (() => void) | undefined;
  const updated = Promise.withResolvers<void>();
  const start = vi.fn<
    (
      callback: () => void,
    ) => Pick<ViewTransition, "ready" | "finished" | "updateCallbackDone" | "skipTransition">
  >((callback) => {
    update = () => {
      try {
        callback();
        updated.resolve();
      } catch (error) {
        updated.reject(error);
      }
    };
    return {
      ready: ready.promise,
      finished: finished.promise,
      updateCallbackDone: updated.promise,
      skipTransition: vi.fn<() => void>(),
    };
  });
  vi.stubGlobal("window", {
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia: () => ({ matches: isReduced }),
  });
  vi.stubGlobal("document", {
    documentElement: {
      dataset,
      style: {
        setProperty: (key: string, value: string) => properties.set(key, value),
        removeProperty: (key: string) => properties.delete(key),
      },
    },
    startViewTransition: start,
  });
  return { start, update: () => update?.(), ready, finished, properties, dataset };
}

it("applies a skipped transition once, handles ready/finished rejections and clears owned CSS", async () => {
  const fixture = installTransition();
  const update = vi.fn<() => void>();
  const running = runThemeTransition({ kind: "expand", origin: { x: 1200, y: 32 } }, update);
  expect(fixture.dataset.vt).toBe("expand");
  expect(fixture.properties.get("--vt-dur")).toBe("800ms");
  fixture.update();
  fixture.ready.reject(new Error("Skipped"));
  fixture.finished.reject(new Error("Skipped"));
  await running;
  expect(update).toHaveBeenCalledOnce();
  expect(fixture.dataset.vt).toBeUndefined();
  expect(fixture.properties.size).toBe(0);
});

it("keeps update failures observable without leaving rejected browser promises unhandled", async () => {
  const fixture = installTransition();
  const error = new Error("DOM update failed");
  const running = runThemeTransition({ kind: "shrink", origin: { x: 30, y: 30 } }, () => {
    throw error;
  });
  fixture.update();
  fixture.ready.reject(error);
  fixture.finished.reject(error);
  await expect(running).rejects.toBe(error);
  expect(fixture.dataset.vt).toBeUndefined();
});

it("updates immediately with reduced motion and preserves the pill duration without the API", async () => {
  const reduced = installTransition(true);
  const update = vi.fn<() => void>();
  await runThemeTransition({ kind: "expand", origin: { x: 10, y: 10 } }, update);
  expect(update).toHaveBeenCalledOnce();
  expect(reduced.start).not.toHaveBeenCalled();
  vi.useFakeTimers();
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("document", { documentElement: {} });
  let isFinished = false;
  const running = runThemeTransition({ kind: "shrink" }, update).then(() => {
    isFinished = true;
  });
  expect(update).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(799);
  expect(isFinished).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await running;
  expect(isFinished).toBe(true);
});

it("applies the update and clears transition attributes when snapshot creation throws", async () => {
  const fixture = installTransition();
  fixture.start.mockImplementation(() => {
    throw new Error("Snapshot creation failed");
  });
  const update = vi.fn<() => void>();
  await runThemeTransition({ kind: "expand" }, update);
  expect(update).toHaveBeenCalledOnce();
  expect(fixture.dataset.vt).toBeUndefined();
  expect(fixture.properties.size).toBe(0);
});

it("keeps the new transition's attributes when an older transition finishes", async () => {
  const fixture = installTransition();
  const firstUpdate = vi.fn<() => void>();
  const first = runThemeTransition({ kind: "fade" }, firstUpdate);
  const nextReady = Promise.withResolvers<void>();
  const nextFinished = Promise.withResolvers<void>();
  const nextUpdated = Promise.withResolvers<void>();
  const secondUpdate = vi.fn<() => void>();
  fixture.start.mockImplementationOnce((callback) => {
    callback();
    nextUpdated.resolve();
    return {
      ready: nextReady.promise,
      finished: nextFinished.promise,
      updateCallbackDone: nextUpdated.promise,
      skipTransition: vi.fn<() => void>(),
    };
  });
  const second = runThemeTransition({ kind: "shrink" }, secondUpdate);
  fixture.update();
  fixture.ready.reject(new Error("Superseded"));
  fixture.finished.resolve();
  await first;
  expect(fixture.start.mock.results[0]?.value.skipTransition).toHaveBeenCalledOnce();
  expect(fixture.dataset.vt).toBe("shrink");
  expect(fixture.properties.get("--vt-dur")).toBe("800ms");
  nextReady.resolve();
  nextFinished.resolve();
  await second;
  expect(firstUpdate).toHaveBeenCalledOnce();
  expect(secondUpdate).toHaveBeenCalledOnce();
  expect(fixture.dataset.vt).toBeUndefined();
  expect(fixture.properties.size).toBe(0);
});

it("keeps the reveal origin and full coverage at both CSS and high-DPI snapshot sizes", async () => {
  // Captured native DPR2 regression: the switch was at (1523.93, 40), but an absolute clip
  // was rasterized at (761.97, 20). Relative geometry must scale with its own reference box.
  const viewports = [
    { width: 1728, height: 929, x: 1523.9296875, y: 40 },
    { width: 390, height: 844, x: 256, y: 40 },
    { width: 900, height: 768, x: 720, y: 40 },
  ];
  const scales = [1, 1.25, 2, 3];
  expect(viewports).toHaveLength(3);
  expect(scales).toHaveLength(4);
  for (const viewport of viewports) {
    const fixture = installTransition();
    vi.stubGlobal("window", {
      innerWidth: viewport.width,
      innerHeight: viewport.height,
      devicePixelRatio: 2,
      matchMedia: () => ({ matches: false }),
    });
    const running = runThemeTransition({ kind: "expand", origin: viewport }, () => {});
    // Resolve the actual emitted clip values against each raster reference box; circle radius
    // percentages use its normalized diagonal, not just width or height (CSS Shapes §3.1).
    const resolveLength = (name: string, reference: number) => {
      const value = fixture.properties.get(name);
      if (!value) {
        throw new Error(`Missing ${name}`);
      }
      return value.endsWith("%")
        ? (Number.parseFloat(value) * reference) / 100
        : Number.parseFloat(value);
    };
    for (const scale of scales) {
      const width = viewport.width * scale;
      const height = viewport.height * scale;
      const x = resolveLength("--vt-x", width);
      const y = resolveLength("--vt-y", height);
      const radius = resolveLength("--vt-r", Math.hypot(width, height) / Math.SQRT2);
      expect(x).toBeCloseTo(viewport.x * scale, 6);
      expect(y).toBeCloseTo(viewport.y * scale, 6);
      for (const corner of [
        [0, 0],
        [width, 0],
        [0, height],
        [width, height],
      ]) {
        const [cornerX = 0, cornerY = 0] = corner;
        expect(radius).toBeGreaterThanOrEqual(Math.hypot(cornerX - x, cornerY - y));
      }
    }
    fixture.update();
    fixture.ready.resolve();
    fixture.finished.resolve();
    await running;
  }
});
