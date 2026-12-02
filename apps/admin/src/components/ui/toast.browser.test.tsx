import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { MessageViewport } from "#/components/layout/message-viewport/message-viewport.tsx";
import { TOAST_LONG_TIMEOUT, TOAST_TIMEOUT } from "#/lib/constants/toast.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";

import { Toaster, toast } from "./toast.tsx";

const i18n = createI18n();

// The real pointer carries over between files and would hover a toast that mounts beneath it.
beforeEach(async () => {
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  await render(
    <I18nextProvider i18n={i18n}>
      <Toaster />
      <MessageViewport />
    </I18nextProvider>,
  );
});

function toastRoot(title: string) {
  return page.getByText(title, { exact: true }).element().closest('[data-slot="toast"]');
}

// The countdown bar of the toast with this title and its animation, or undefined without a bar.
function countdown(title: string) {
  const bar = toastRoot(title)?.querySelector('[data-slot="toast-countdown"]');
  const animation = bar?.getAnimations()[0];
  if (!bar || !(animation instanceof CSSAnimation)) {
    return undefined;
  }
  return {
    bar,
    name: animation.animationName,
    duration: animation.effect?.getTiming().duration,
    playState: animation.playState,
  };
}

it("drains an untyped toast's brand bar over the default timeout, also under reduced motion", async () => {
  toast.add({ title: "Untyped notice" });
  await expect.element(page.getByText("Untyped notice", { exact: true })).toBeVisible();
  // The project emulates reduced motion; the countdown measures time, so it still runs (D-913).
  expect(countdown("Untyped notice")).toMatchObject({
    name: "toast-countdown",
    duration: TOAST_TIMEOUT,
    playState: "running",
  });
  expect(toastRoot("Untyped notice")).toHaveAttribute("data-tone", "brand");
});

it("colours a typed toast's bar like its icon and times it by the toast's own timeout", async () => {
  toast.add({ type: "error", title: "Failed notice", timeout: TOAST_LONG_TIMEOUT });
  await expect.element(page.getByText("Failed notice", { exact: true })).toBeVisible();
  const state = countdown("Failed notice");
  const icon = toastRoot("Failed notice")?.querySelector('[data-slot="toast-icon"] svg');
  if (!state || !icon) {
    throw new Error("Expected a countdown bar and an icon");
  }
  expect(state.duration).toBe(TOAST_LONG_TIMEOUT);
  expect(getComputedStyle(state.bar).backgroundColor).toBe(getComputedStyle(icon).color);
});

it("shows no bar on toasts that never close on their own or on messages", async () => {
  toast.add({ title: "Pinned notice", timeout: 0 });
  toast.add({ type: "loading", title: "Loading notice" });
  message.success("Saved message");
  await expect.element(page.getByText("Saved message", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Pinned notice", { exact: true })).toBeInTheDocument();
  await expect.element(page.getByText("Loading notice", { exact: true })).toBeInTheDocument();
  expect(document.querySelectorAll('[data-slot="toast-countdown"]')).toHaveLength(0);
});

it("pauses the bar on hover and while the window is blurred, as Base UI pauses the timer", async () => {
  toast.add({ title: "Paused notice" });
  const title = page.getByText("Paused notice", { exact: true });
  await expect.element(title).toBeVisible();
  await userEvent.hover(title);
  await expect.poll(() => countdown("Paused notice")?.playState).toBe("paused");
  await userEvent.unhover(title);
  await expect.poll(() => countdown("Paused notice")?.playState).toBe("running");
  // An environment event: the test page cannot move the window's focus elsewhere itself.
  window.dispatchEvent(new FocusEvent("blur"));
  await expect.poll(() => countdown("Paused notice")?.playState).toBe("paused");
  window.dispatchEvent(new FocusEvent("focus"));
  await expect.poll(() => countdown("Paused notice")?.playState).toBe("running");
});

it("restarts the bar on an update with a timeout and removes it at timeout 0", async () => {
  const id = toast.add({ title: "Updated notice", timeout: TOAST_LONG_TIMEOUT });
  await expect.element(page.getByText("Updated notice", { exact: true })).toBeVisible();
  const first = countdown("Updated notice")?.bar;
  expect(first).toBeDefined();
  toast.update(id, { timeout: TOAST_LONG_TIMEOUT });
  await expect.poll(() => countdown("Updated notice")?.bar).not.toBe(first);
  expect(first?.isConnected).toBe(false);
  toast.update(id, { timeout: TOAST_TIMEOUT });
  await expect.poll(() => countdown("Updated notice")?.duration).toBe(TOAST_TIMEOUT);
  toast.update(id, { timeout: 0 });
  await expect.poll(() => countdown("Updated notice")).toBeUndefined();
});
