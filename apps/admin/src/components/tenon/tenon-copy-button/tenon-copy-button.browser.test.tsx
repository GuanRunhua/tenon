import { useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonCopyButton } from "./tenon-copy-button.tsx";

const REQUEST_ID = "req_01JAB2E5H8K1M4P7R0T3V6XYZA";
const HINT = "Couldn't copy automatically. The text below is selected — press ⌘C or Ctrl+C.";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// The test page has no clipboard permission, so a real write is denied; a success stubs the
// platform's answer. A real grant would be shared by every page of the browser.
function allowClipboard() {
  return vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
}

function mount(children: ReactNode) {
  return render(<I18nextProvider i18n={createI18n()}>{children}</I18nextProvider>);
}

// The polite region has no role or name.
function liveRegion(container: HTMLElement) {
  return container.querySelector('[aria-live="polite"]');
}

// Base UI's tooltip popup has no role; the open one carries `data-open`.
function tooltip() {
  return document.querySelector('[data-slot="tooltip-content"][data-open]');
}

// The real time of each press on an element, taken as the browser dispatches it.
function recordPresses(element: Element) {
  const times: number[] = [];
  element.addEventListener("click", () => times.push(performance.now()), { capture: true });
  return times;
}

// The real time an attribute takes each new value.
function recordAttribute(element: Element, name: string) {
  const changes: { value: string | null; at: number }[] = [];
  new MutationObserver(() =>
    changes.push({ value: element.getAttribute(name), at: performance.now() }),
  ).observe(element, { attributes: true, attributeFilter: [name] });
  return changes;
}

it("copies with an icon-only check, a Copied tooltip and a polite announcement that reset after 2 seconds", async () => {
  const writeText = allowClipboard();
  const screen = await mount(<TenonCopyButton value={REQUEST_ID} label="Request ID" />);
  const button = screen.getByRole("button", { name: "Copy Request ID", exact: true }).element();
  const presses = recordPresses(button);
  const labels = recordAttribute(button, "aria-label");
  expect(liveRegion(screen.container)?.textContent).toBe("");
  expect(tooltip()).toBeNull();
  await userEvent.click(button);
  expect(writeText).toHaveBeenCalledWith(REQUEST_ID);
  const copied = screen.getByRole("button", { name: "Copied Request ID", exact: true });
  await expect.element(copied).toBeVisible();
  expect(copied.element()).toBe(button);
  await expect.poll(() => tooltip()?.textContent).toBe("Copied");
  expect(liveRegion(screen.container)?.textContent).toBe("Copied");
  // A second copy within the window restarts it and changes the region so it is announced again.
  await userEvent.click(button);
  await expect.poll(() => liveRegion(screen.container)?.textContent).toBe("Copied​");
  // The reset waits 2 seconds of real time from the later press (timeout: the 2-second window).
  await expect.poll(() => labels.at(-1)?.value, { timeout: 4000 }).toBe("Copy Request ID");
  const [first = 0, second = 0] = presses;
  const reset = labels.at(-1)?.at ?? 0;
  expect(presses).toHaveLength(2);
  expect(second - first).toBeLessThan(2000);
  expect(reset - second).toBeGreaterThanOrEqual(2000);
  expect(labels.map(({ value }) => value)).toStrictEqual(["Copied Request ID", "Copy Request ID"]);
  await expect.poll(() => tooltip()).toBeNull();
});

it("swaps a labelled button's text and icon to Copied and back, keeping its ref", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const writeText = allowClipboard();
  let focused: HTMLButtonElement | null = null;
  const screen = await mount(
    <TenonCopyButton
      value={"7KQ2-M9XD\nP4LW-8RTZ"}
      label="Backup codes"
      variant="default"
      ref={(element) => {
        focused = element;
      }}
    >
      Copy all
    </TenonCopyButton>,
  );
  const button = screen.getByRole("button", { name: "Copy all", exact: true }).element();
  expect(focused).toBe(button);
  expect(button.hasAttribute("aria-label")).toBe(false);
  const before = button.querySelector("svg")?.outerHTML;
  const idleTimers = vi.getTimerCount();
  await userEvent.click(button);
  await expect.poll(() => button.textContent).toBe("Copied");
  expect(writeText).toHaveBeenCalledExactlyOnceWith("7KQ2-M9XD\nP4LW-8RTZ");
  expect(button.querySelector("svg")?.outerHTML).not.toBe(before);
  expect(liveRegion(screen.container)?.textContent).toBe("Copied");
  expect(tooltip()).toBeNull();
  // The reset timer starts in an effect after the commit; polling moves the clock only until then.
  await expect.poll(() => vi.getTimerCount()).toBe(idleTimers + 1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(vi.getTimerCount()).toBe(idleTimers);
  // Polling under a fake clock never yields to the task that commits the reset.
  vi.useRealTimers();
  await expect.poll(() => button.textContent).toBe("Copy all");
});

it("falls back to a selected read-only textarea named after the value and described by an announced hint", async () => {
  const screen = await mount(<TenonCopyButton value={REQUEST_ID} label="Request ID" />);
  const button = screen.getByRole("button", { name: "Copy Request ID", exact: true });
  // The real clipboard denies the write.
  await userEvent.click(button);
  const textarea = screen.getByRole("textbox", { name: "Request ID" });
  await expect.element(textarea).toHaveValue(REQUEST_ID);
  await expect.element(textarea).toHaveAttribute("readonly");
  await expect.element(textarea).toHaveFocus();
  await expect.element(textarea).toHaveAccessibleDescription(HINT);
  const field = textarea.element();
  expect(
    field instanceof HTMLTextAreaElement && [field.selectionStart, field.selectionEnd],
  ).toStrictEqual([0, REQUEST_ID.length]);
  expect(liveRegion(screen.container)?.textContent).toBe(HINT);
  await expect.element(button).toHaveAccessibleName("Copy Request ID");
  expect(tooltip()).toBeNull();
  // The manual copy stays available until a later copy succeeds.
  allowClipboard();
  await userEvent.click(button);
  await expect.element(textarea).not.toBeInTheDocument();
  expect(liveRegion(screen.container)?.textContent).toBe("Copied");
});

it("renders the fallback in the caller's container and survives unmounting during the reset", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  function Slip() {
    const [slot, setSlot] = useState<HTMLDivElement | null>(null);
    const [isOpen, setIsOpen] = useState(true);
    return (
      <>
        <div ref={setSlot} data-testid="slot" />
        {isOpen && (
          <TenonCopyButton value="details" label="Sign-in details" fallbackContainer={slot}>
            Copy sign-in details
          </TenonCopyButton>
        )}
        <button type="button" onClick={() => setIsOpen(false)}>
          Close
        </button>
      </>
    );
  }
  const screen = await mount(<Slip />);
  const copy = screen.getByRole("button", { name: "Copy sign-in details", exact: true });
  const slot = screen.getByTestId("slot");
  // The real clipboard denies the write.
  await userEvent.click(copy);
  const textarea = slot.getByRole("textbox", { name: "Sign-in details" });
  await expect.element(textarea).toHaveFocus();
  const writeText = allowClipboard();
  const idleTimers = vi.getTimerCount();
  await userEvent.click(copy);
  expect(writeText).toHaveBeenCalledTimes(1);
  await expect.poll(() => slot.element().childElementCount).toBe(0);
  expect(vi.getTimerCount()).toBe(idleTimers + 1);
  await userEvent.click(screen.getByRole("button", { name: "Close", exact: true }));
  await expect.element(copy).not.toBeInTheDocument();
  expect(vi.getTimerCount()).toBe(idleTimers);
  await vi.advanceTimersByTimeAsync(2000);
  expect(screen.getByRole("button").elements()).toHaveLength(1);
});
