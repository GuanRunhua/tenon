import { createRef, useRef, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { Button } from "#/components/ui/button.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonAlert } from "./tenon-alert.tsx";

afterEach(async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
});

async function mount(children: ReactNode, motion = "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: motion }],
  });
  return render(<I18nextProvider i18n={createI18n()}>{children}</I18nextProvider>);
}

// Pause the browser's real animation in the activation microtask, before its first frame.
function pauseClose(button: Element, alert: HTMLElement) {
  button.addEventListener(
    "click",
    () => {
      queueMicrotask(() => alert.getAnimations().forEach((animation) => animation.pause()));
    },
    { once: true },
  );
}

function readAnimation(alert: HTMLElement) {
  const animation = alert.getAnimations()[0];
  if (!animation) {
    throw new Error("Expected a running Alert exit animation");
  }
  return animation;
}

it("fades and collapses before one callback, ignores repeated activation and restores a retained notice and native ref", async () => {
  let closes = 0;
  const ref = createRef<HTMLDivElement>();
  const screen = await mount(
    <TenonAlert
      ref={ref}
      title="Retained notice"
      description="Details"
      style={{ opacity: 0.8, marginTop: 12 }}
      onClose={() => {
        closes += 1;
      }}
    />,
  );
  const alert = ref.current;
  if (!alert) {
    throw new Error("Expected the forwarded native div ref");
  }
  // Settle the mount entry so this exit starts from the caller's resting presentation.
  alert.getAnimations().forEach((animation) => animation.finish());
  const height = alert.getBoundingClientRect().height;
  const close = screen.getByRole("button", { name: "Close", exact: true });
  pauseClose(close.element(), alert);
  close.element().focus();
  await userEvent.keyboard("{Enter}");
  const animation = readAnimation(alert);
  const duration = Number(animation.effect?.getTiming().duration);
  expect(duration).toBeGreaterThanOrEqual(200);
  expect(duration).toBeLessThanOrEqual(240);
  expect(closes).toBe(0);
  // The content fades while the box holds, then the box folds.
  animation.currentTime = duration * 0.2;
  expect(Number(getComputedStyle(alert).opacity)).toBeLessThan(0.8);
  expect(Number(getComputedStyle(alert).opacity)).toBeGreaterThan(0);
  expect(alert.getBoundingClientRect().height).toBe(height);
  animation.currentTime = duration * 0.7;
  expect(getComputedStyle(alert).opacity).toBe("0");
  expect(alert.getBoundingClientRect().height).toBeLessThan(height);
  expect(alert.getBoundingClientRect().height).toBeGreaterThan(0);
  await userEvent.keyboard("{Enter}{Enter}");
  expect(alert.getAnimations()).toStrictEqual([animation]);
  expect(closes).toBe(0);
  animation.finish();
  await expect.poll(() => closes).toBe(1);
  expect(alert.getAnimations()).toHaveLength(0);
  expect(alert.getBoundingClientRect().height).toBe(height);
  expect(getComputedStyle(alert).opacity).toBe("0.8");
  expect(alert.style.marginTop).toBe("12px");
  await expect.element(close).toHaveFocus();
  await expect.element(screen.getByText("Retained notice")).toBeVisible();
  // A retained owner can receive a later distinct close request as well.
  pauseClose(close.element(), alert);
  await userEvent.keyboard("{Enter}");
  readAnimation(alert).finish();
  await expect.poll(() => closes).toBe(2);
});

it("notifies immediately without animating when reduced motion is requested", async () => {
  let closes = 0;
  const ref = createRef<HTMLDivElement>();
  const screen = await mount(
    <TenonAlert
      ref={ref}
      title="Reduced notice"
      onClose={() => {
        closes += 1;
      }}
    />,
    "reduce",
  );
  expect(ref.current?.getAnimations()).toHaveLength(0);
  const close = screen.getByRole("button", { name: "Close", exact: true }).element();
  if (!(close instanceof HTMLButtonElement)) {
    throw new Error("Expected the native Close button");
  }
  close.click();
  expect(closes).toBe(1);
  expect(ref.current?.getAnimations()).toHaveLength(0);
  await expect.element(screen.getByText("Reduced notice")).toBeVisible();
});

it("cancels an external unmount without a late callback and retains React callback-ref cleanup", async () => {
  let closes = 0;
  let cleanups = 0;
  let root: HTMLDivElement | null = null;
  const screen = await mount(
    <TenonAlert
      title="Unmounted notice"
      ref={(node) => {
        root = node;
        return () => {
          root = null;
          cleanups += 1;
        };
      }}
      onClose={() => {
        closes += 1;
      }}
    />,
  );
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  if (!alert) {
    throw new Error("Expected the mounted Alert");
  }
  expect(root).toBe(alert);
  const close = screen.getByRole("button", { name: "Close", exact: true });
  pauseClose(close.element(), alert);
  await userEvent.click(close);
  const animation = readAnimation(alert);
  const completion = animation.finished.then(
    () => "finished",
    () => "cancelled",
  );
  await screen.unmount();
  expect(await completion).toBe("cancelled");
  await userEvent.hover(document.body);
  expect(closes).toBe(0);
  expect(cleanups).toBe(1);
  expect(root).toBeNull();
});

it("keeps keyboard focus on Close through the exit and lets the owner focus its survivor on completion", async () => {
  function Owner() {
    const [isVisible, setIsVisible] = useState(true);
    const restore = useRef<HTMLButtonElement>(null);
    return (
      <>
        <Button ref={restore}>Survivor</Button>
        {isVisible && (
          <TenonAlert
            title="Removed after exit"
            onClose={() => {
              setIsVisible(false);
              restore.current?.focus();
            }}
          />
        )}
      </>
    );
  }
  const screen = await mount(<Owner />);
  const alert = screen.container.querySelector<HTMLElement>('[data-slot="alert"]');
  if (!alert) {
    throw new Error("Expected the mounted Alert");
  }
  const close = screen.getByRole("button", { name: "Close", exact: true });
  pauseClose(close.element(), alert);
  screen.getByRole("button", { name: "Survivor" }).element().focus();
  await userEvent.tab();
  await userEvent.keyboard(" ");
  const animation = readAnimation(alert);
  await expect.element(close).toHaveFocus();
  expect(alert.isConnected).toBe(true);
  animation.finish();
  await expect.poll(() => alert.isConnected).toBe(false);
  await expect.element(screen.getByRole("button", { name: "Survivor" })).toHaveFocus();
});

it("keeps the completed exit collapsed until the owner's removal commits without a visible rebound frame", async () => {
  const ref = createRef<HTMLDivElement>();
  const checkpoints: { connected: boolean; height: number; opacity: number }[] = [];
  let hasCompleted = false;
  let closes = 0;
  const read = (node: HTMLElement) => ({
    connected: node.isConnected,
    height: node.getBoundingClientRect().height,
    opacity: Number(getComputedStyle(node).opacity),
  });
  function Owner() {
    const [isVisible, setIsVisible] = useState(true);
    const survivor = useRef<HTMLButtonElement>(null);
    return (
      <>
        <Button ref={survivor}>Rebound survivor</Button>
        {isVisible && (
          <TenonAlert
            ref={ref}
            title="Natural exit"
            onClose={() => {
              const node = ref.current;
              if (!node) {
                throw new Error("Expected the exiting native notice");
              }
              hasCompleted = true;
              closes += 1;
              checkpoints.push(read(node));
              setIsVisible(false);
              survivor.current?.focus();
              // Observe the interval after completion returns, before another browser task/frame.
              queueMicrotask(() => checkpoints.push(read(node)));
            }}
          />
        )}
      </>
    );
  }
  const screen = await mount(<Owner />);
  const alert = ref.current;
  if (!alert) {
    throw new Error("Expected the mounted notice");
  }
  // Let the real entry and exit run naturally; collect actual frames until native removal.
  const frames = new Promise<
    { connected: boolean; height: number; opacity: number; completed: boolean }[]
  >((resolve) => {
    const samples: { connected: boolean; height: number; opacity: number; completed: boolean }[] =
      [];
    const sample = () => {
      samples.push({ ...read(alert), completed: hasCompleted });
      if (!alert.isConnected) {
        resolve(samples);
        return;
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  screen.getByRole("button", { name: "Close", exact: true }).element().focus();
  await userEvent.keyboard("{Enter}");
  const samples = await frames;
  expect(closes).toBe(1);
  expect(checkpoints).toHaveLength(2);
  expect(checkpoints[0]?.height).toBeLessThanOrEqual(1);
  expect(checkpoints[0]?.opacity).toBe(0);
  expect(checkpoints[1]?.connected).toBe(false);
  expect(
    samples
      .filter((sample) => sample.completed && sample.connected)
      .every((sample) => sample.height <= 1 && sample.opacity === 0),
  ).toBe(true);
  await expect.element(screen.getByRole("button", { name: "Rebound survivor" })).toHaveFocus();
});

it("lets a Close during the entry continue from its live paint and notifies the owner once", async () => {
  let closes = 0;
  const ref = createRef<HTMLDivElement>();
  const screen = await mount(
    <TenonAlert
      ref={ref}
      title="Interrupted entry"
      style={{ opacity: 0.8 }}
      onClose={() => {
        closes += 1;
      }}
    />,
  );
  const alert = ref.current;
  const entry = alert?.getAnimations()[0];
  if (!alert || !entry) {
    throw new Error("Expected the mounted notice's running entry");
  }
  entry.pause();
  entry.currentTime = Number(entry.effect?.getTiming().duration) / 2;
  const opacity = Number(getComputedStyle(alert).opacity);
  const transform = getComputedStyle(alert).transform;
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(0.8);
  expect(transform).not.toBe("none");
  const close = screen.getByRole("button", { name: "Close", exact: true });
  pauseClose(close.element(), alert);
  close.element().focus();
  await userEvent.keyboard("{Enter}");
  expect(entry.playState).toBe("idle");
  const exit = readAnimation(alert);
  expect(alert.getAnimations()).toStrictEqual([exit]);
  exit.currentTime = 0;
  expect(Number(getComputedStyle(alert).opacity)).toBeCloseTo(opacity, 3);
  expect(getComputedStyle(alert).transform).toBe(transform);
  expect(closes).toBe(0);
  exit.finish();
  await expect.poll(() => closes).toBe(1);
  await userEvent.hover(document.body);
  expect(closes).toBe(1);
  expect(getComputedStyle(alert).opacity).toBe("0.8");
  expect(getComputedStyle(alert).transform).toBe("none");
});

it("folds a scrolled flex stack's gap and margins without moving its scroll offset", async () => {
  const ref = createRef<HTMLDivElement>();
  const stack = createRef<HTMLDivElement>();
  let settled = Number.NaN;
  let completedStyle: string | null = null;
  function Owner() {
    const [isVisible, setIsVisible] = useState(true);
    const following = useRef<HTMLButtonElement>(null);
    return (
      <div
        ref={stack}
        className="flex flex-col gap-4 overflow-y-auto"
        style={{ overflowAnchor: "none" }}
      >
        <p className="shrink-0">Preceding content</p>
        {isVisible && (
          <TenonAlert
            ref={ref}
            title="Gapped notice"
            className="shrink-0"
            style={{ marginBlock: 8 }}
            onClose={() => {
              settled = following.current?.getBoundingClientRect().top ?? Number.NaN;
              completedStyle = ref.current?.getAttribute("style") ?? null;
              setIsVisible(false);
              following.current?.focus();
            }}
          />
        )}
        <Button ref={following} className="shrink-0">
          Following content
        </Button>
      </div>
    );
  }
  const screen = await mount(<Owner />);
  const alert = ref.current;
  const scroller = stack.current;
  if (!alert || !scroller) {
    throw new Error("Expected the mounted notice in its scrolling stack");
  }
  scroller.style.height = `${scroller.scrollHeight - 16}px`;
  scroller.scrollTop = 16;
  const restingStyle = alert.getAttribute("style");
  const close = screen.getByRole("button", { name: "Close", exact: true });
  pauseClose(close.element(), alert);
  close.element().focus();
  await userEvent.keyboard("{Enter}");
  // Activation reads layout only, so the owner's scroll offset stays where the user left it.
  expect(scroller.scrollTop).toBe(16);
  readAnimation(alert).finish();
  const following = screen.getByRole("button", { name: "Following content" });
  await expect.element(following).toHaveFocus();
  // The last folded frame already shows the layout that removal commits.
  expect(following.element().getBoundingClientRect().top).toBeCloseTo(settled, 1);
  expect(completedStyle).toBe(restingStyle);
});

it("folds the trailing gap of a flex stack when the notice is its last item", async () => {
  const ref = createRef<HTMLDivElement>();
  let settled = Number.NaN;
  function Owner() {
    const [isVisible, setIsVisible] = useState(true);
    const restore = useRef<HTMLButtonElement>(null);
    const after = useRef<HTMLParagraphElement>(null);
    // The Display Demo's narrow stack shape as a vertical flex stack, with the notice last.
    return (
      <div>
        <div className="flex max-w-sm flex-col gap-3">
          <Button ref={restore}>Show again</Button>
          {isVisible && (
            <TenonAlert
              ref={ref}
              title="Last notice"
              onClose={() => {
                settled = after.current?.getBoundingClientRect().top ?? Number.NaN;
                setIsVisible(false);
                restore.current?.focus();
              }}
            />
          )}
        </div>
        <p ref={after}>After the stack</p>
      </div>
    );
  }
  const screen = await mount(<Owner />);
  const alert = ref.current;
  if (!alert) {
    throw new Error("Expected the mounted notice");
  }
  const close = screen.getByRole("button", { name: "Close", exact: true });
  pauseClose(close.element(), alert);
  close.element().focus();
  await userEvent.keyboard("{Enter}");
  readAnimation(alert).finish();
  await expect.element(screen.getByRole("button", { name: "Show again" })).toHaveFocus();
  expect(screen.getByText("After the stack").element().getBoundingClientRect().top).toBeCloseTo(
    settled,
    1,
  );
});
