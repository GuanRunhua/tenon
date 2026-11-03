// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { BackupCodes } from "./backup-codes.tsx";

const CODES = ["abcde-12345", "ABCDE-67890"];
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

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

async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.loadNamespaces("account");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <BackupCodes codes={CODES} />
      </I18nextProvider>,
    ),
  );
}

function button(label: string) {
  const element = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === label,
  );
  if (!element) {
    throw new Error(`Missing backup-code action: ${label}`);
  }
  return element;
}

it("focuses a primary copy action beside an outline download and leaves closing to its dialog", async () => {
  await mount();
  const copy = button("Copy codes");
  expect(document.activeElement).toBe(copy);
  expect(copy.className).toContain("bg-primary");
  expect(button("Download .txt").className).toContain("border-border");
  expect(document.querySelectorAll("button")).toHaveLength(2);
  expect(document.querySelector('[data-slot="dialog-footer"]')).toBeNull();
});

it("swaps the copy action to Copied and announces it, keeping download beside it", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  await mount();
  const copy = button("Copy codes");
  await act(async () => copy.click());
  expect(writeText).toHaveBeenCalledExactlyOnceWith(CODES.join("\n"));
  expect(copy.textContent).toBe("Copied");
  expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe("Copied");
  expect(copy.parentElement?.contains(button("Download .txt"))).toBe(true);
  expect(document.querySelector("textarea")).toBeNull();
});

it("recovers a denied clipboard copy with selected, read-only codes and an announcement", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockRejectedValue(new Error("Denied"));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  await mount();
  await act(async () => button("Copy codes").click());
  const fallback = document.querySelector("textarea");
  const hint = i18n.t("common:copy.fallback");
  expect(writeText).toHaveBeenCalledExactlyOnceWith(CODES.join("\n"));
  expect(fallback?.readOnly).toBe(true);
  expect(fallback?.getAttribute("aria-label")).toBe("Backup codes");
  expect(fallback?.value).toBe(CODES.join("\n"));
  expect(document.activeElement).toBe(fallback);
  expect(fallback?.selectionStart).toBe(0);
  expect(fallback?.selectionEnd).toBe(CODES.join("\n").length);
  expect(
    document.getElementById(fallback?.getAttribute("aria-describedby") ?? "")?.textContent,
  ).toBe(hint);
  expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(hint);
  // The manual copy opens below the actions, inside the dialog body.
  expect(fallback?.closest("div.empty\\:hidden")?.previousElementSibling?.textContent).toContain(
    "Download .txt",
  );
});

const DOWNLOAD_STATES = ["mounted", "closed"] as const;
it.each(DOWNLOAD_STATES)(
  "downloads exact codes and releases its URL once after a second when %s",
  async (state) => {
    expect(DOWNLOAD_STATES).toHaveLength(2);
    const createObjectURL = vi.fn<(blob: Blob) => string>().mockReturnValue("blob:2fa-codes");
    const revokeObjectURL = vi.fn<(url: string) => void>();
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = revokeObjectURL;
      },
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => button("Download .txt").click());
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledOnce();
    const download = click.mock.contexts[0];
    if (!(download instanceof HTMLAnchorElement)) {
      throw new Error("Expected a native download anchor");
    }
    expect(download.download).toBe("tenon-backup-codes.txt");
    expect(download.href).toBe("blob:2fa-codes");
    const blob = createObjectURL.mock.calls[0]?.[0];
    if (!blob) {
      throw new Error("Expected a downloadable backup-code file");
    }
    expect(blob.type).toBe("text/plain;charset=utf-8");
    const reader = new FileReader();
    const loaded = new Promise<void>((resolve) => {
      reader.onload = () => resolve();
    });
    reader.readAsText(blob);
    await loaded;
    expect(reader.result).toBe(CODES.join("\n") + "\n");
    if (state === "closed") {
      await act(async () => root?.unmount());
      root = undefined;
    }
    expect(document.querySelector("button") === null).toBe(state === "closed");
    await vi.advanceTimersByTimeAsync(999);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:2fa-codes");
    await vi.advanceTimersByTimeAsync(1000);
    expect(revokeObjectURL).toHaveBeenCalledOnce();
  },
);
