// @vitest-environment jsdom
import { act, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonCopyButton } from "./tenon-copy-button.tsx";

const REQUEST_ID = "req_01JAB2E5H8K1M4P7R0T3V6XYZA";
let root: Root | undefined;
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  if (originalClipboard) {
    Object.defineProperty(navigator, "clipboard", originalClipboard);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stubClipboard(writeText: (text: string) => Promise<void>) {
  const spy = vi.fn<(text: string) => Promise<void>>(writeText);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: spy } });
  return spy;
}

async function mount(children: ReactNode) {
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>));
  return { i18n, container };
}

function liveRegion(container: HTMLElement) {
  return container.querySelector('[aria-live="polite"]');
}

function tooltip() {
  return document.querySelector('[data-slot="tooltip-content"]');
}

it("copies with an icon-only check, a Copied tooltip and a polite announcement that reset after 2 seconds", async () => {
  vi.useFakeTimers();
  const writeText = stubClipboard(async () => {});
  const { container } = await mount(<TenonCopyButton value={REQUEST_ID} label="Request ID" />);
  const button = container.querySelector("button");
  expect(button?.getAttribute("aria-label")).toBe("Copy Request ID");
  expect(liveRegion(container)?.textContent).toBe("");
  expect(tooltip()).toBeNull();
  await act(async () => button?.click());
  expect(writeText).toHaveBeenCalledWith(REQUEST_ID);
  expect(button?.getAttribute("aria-label")).toBe("Copied Request ID");
  expect(tooltip()?.textContent).toBe("Copied");
  expect(liveRegion(container)?.textContent).toBe("Copied");
  // A second copy within the window restarts it and changes the region so it is announced again.
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  await act(async () => button?.click());
  expect(liveRegion(container)?.textContent).toBe("Copied\u200b");
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  expect(button?.getAttribute("aria-label")).toBe("Copied Request ID");
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(button?.getAttribute("aria-label")).toBe("Copy Request ID");
  expect(tooltip()?.hasAttribute("data-open") ?? false).toBe(false);
});

it("swaps a labelled button's text and icon to Copied and back, keeping its variant and ref", async () => {
  vi.useFakeTimers();
  stubClipboard(async () => {});
  let focused: HTMLButtonElement | null = null;
  const { container } = await mount(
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
  const button = container.querySelector("button");
  expect(focused).toBe(button);
  expect(button?.textContent).toBe("Copy all");
  expect(button?.getAttribute("aria-label")).toBeNull();
  expect(button?.classList.contains("bg-primary")).toBe(true);
  const before = button?.querySelector("svg")?.outerHTML;
  await act(async () => button?.click());
  expect(button?.textContent).toBe("Copied");
  expect(button?.querySelector("svg")?.outerHTML).not.toBe(before);
  expect(liveRegion(container)?.textContent).toBe("Copied");
  expect(tooltip()).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(button?.textContent).toBe("Copy all");
});

it("falls back to a selected read-only textarea named after the value and described by an announced hint", async () => {
  const writeText = stubClipboard(async () => {
    throw new Error("Denied");
  });
  const { container } = await mount(<TenonCopyButton value={REQUEST_ID} label="Request ID" />);
  const button = container.querySelector("button");
  await act(async () => button?.click());
  const textarea = container.querySelector("textarea");
  const hint = "Couldn't copy automatically. The text below is selected — press ⌘C or Ctrl+C.";
  expect(textarea?.value).toBe(REQUEST_ID);
  expect(textarea?.readOnly).toBe(true);
  expect(textarea?.getAttribute("aria-label")).toBe("Request ID");
  expect(document.activeElement).toBe(textarea);
  expect([textarea?.selectionStart, textarea?.selectionEnd]).toStrictEqual([0, REQUEST_ID.length]);
  const describedBy = textarea?.getAttribute("aria-describedby");
  expect(describedBy ? document.getElementById(describedBy)?.textContent : undefined).toBe(hint);
  expect(liveRegion(container)?.textContent).toBe(hint);
  // The hint reads in sans type and breaks between words, even beneath a mono value.
  expect(textarea?.parentElement?.className).toContain("font-sans break-normal");
  expect(button?.getAttribute("aria-label")).toBe("Copy Request ID");
  expect(tooltip()).toBeNull();
  // The manual copy stays available until a later copy succeeds.
  writeText.mockResolvedValue(undefined);
  await act(async () => button?.click());
  expect(container.querySelector("textarea")).toBeNull();
  expect(liveRegion(container)?.textContent).toBe("Copied");
});

it("renders the fallback in the caller's container and survives unmounting during the reset", async () => {
  vi.useFakeTimers();
  stubClipboard(async () => {
    throw new Error("Denied");
  });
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
  const { container } = await mount(<Slip />);
  const [copy, close] = container.querySelectorAll("button");
  await act(async () => copy?.click());
  const slot = container.querySelector('[data-testid="slot"]');
  expect(slot?.querySelector("textarea")?.getAttribute("aria-label")).toBe("Sign-in details");
  expect(document.activeElement).toBe(slot?.querySelector("textarea"));
  const writeText = stubClipboard(async () => {});
  const idleTimers = vi.getTimerCount();
  await act(async () => copy?.click());
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(slot?.childElementCount).toBe(0);
  expect(vi.getTimerCount()).toBe(idleTimers + 1);
  await act(async () => close?.click());
  expect(vi.getTimerCount()).toBe(idleTimers);
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(container.querySelectorAll("button")).toHaveLength(1);
});
