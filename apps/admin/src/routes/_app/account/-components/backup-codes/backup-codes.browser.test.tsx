import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { BackupCodes } from "./backup-codes.tsx";

const CODES = ["abcde-12345", "ABCDE-67890"];
const i18n = createI18n();
const copy = page.getByRole("button", { name: "Copy codes", exact: true });
const download = page.getByRole("button", { name: "Download .txt", exact: true });
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("focuses the copy action beside download and leaves closing to its dialog", async () => {
  await i18n.loadNamespaces("account");
  await render(
    <I18nextProvider i18n={i18n}>
      <BackupCodes codes={CODES} />
    </I18nextProvider>,
  );
  await expect.element(copy).toHaveFocus();
  expect(page.getByRole("button").elements()).toHaveLength(2);
  // The body owns no footer; only the enclosing dialog can close it.
  expect(document.querySelector('[data-slot="dialog-footer"]')).toBeNull();
});

it("swaps the copy action to Copied and announces it, keeping download beside it", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  await i18n.loadNamespaces("account");
  await render(
    <I18nextProvider i18n={i18n}>
      <BackupCodes codes={CODES} />
    </I18nextProvider>,
  );
  const copyElement = copy.element();
  await userEvent.click(copy);
  expect(writeText).toHaveBeenCalledExactlyOnceWith(CODES.join("\n"));
  await expect.element(page.getByRole("button", { name: "Copied", exact: true })).toBe(copyElement);
  // The announcement has no role or accessible name.
  await expect
    .poll(() => document.querySelector('[aria-live="polite"]')?.textContent)
    .toBe("Copied");
  expect(copyElement.parentElement?.contains(download.element())).toBe(true);
  await expect.element(page.getByRole("textbox")).not.toBeInTheDocument();
});

it("recovers a denied clipboard copy with selected, read-only codes and an announcement", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  await i18n.loadNamespaces("account");
  await render(
    <I18nextProvider i18n={i18n}>
      <BackupCodes codes={CODES} />
    </I18nextProvider>,
  );
  await userEvent.click(copy);
  const fallback = page.getByRole("textbox", { name: "Backup codes" });
  const hint = i18n.t("common:copy.fallback");
  await expect.element(fallback).toHaveValue(CODES.join("\n"));
  expect(writeText).toHaveBeenCalledExactlyOnceWith(CODES.join("\n"));
  await expect.element(fallback).toHaveAttribute("readonly");
  await expect.element(fallback).toHaveFocus();
  const input = fallback.element();
  if (!(input instanceof HTMLTextAreaElement)) {
    throw new Error("Expected manual copy textarea");
  }
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(CODES.join("\n").length);
  await expect.element(fallback).toHaveAccessibleDescription(hint);
  await expect.poll(() => document.querySelector('[aria-live="polite"]')?.textContent).toBe(hint);
  expect(input.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    download.element().getBoundingClientRect().bottom,
  );
});

const DOWNLOAD_STATES = ["mounted", "closed"] as const;
it.each(DOWNLOAD_STATES)(
  "downloads exact codes and releases its URL once after a second when %s",
  async (state) => {
    expect(DOWNLOAD_STATES).toHaveLength(2);
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
    await i18n.loadNamespaces("account");
    const screen = await render(
      <I18nextProvider i18n={i18n}>
        <BackupCodes codes={CODES} />
      </I18nextProvider>,
    );
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await userEvent.click(download);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledOnce();
    const anchor = click.mock.contexts[0];
    if (!(anchor instanceof HTMLAnchorElement)) {
      throw new Error("Expected native download anchor");
    }
    expect(anchor.download).toBe("tenon-backup-codes.txt");
    expect(anchor.href).toBe(createObjectURL.mock.results[0]?.value);
    const blob = createObjectURL.mock.calls[0]?.[0];
    if (!(blob instanceof Blob)) {
      throw new Error("Expected a downloadable backup-code file");
    }
    expect(blob.type).toBe("text/plain;charset=utf-8");
    expect(await blob.text()).toBe(CODES.join("\n") + "\n");
    if (state === "closed") {
      await screen.unmount();
    }
    expect(page.getByRole("button").elements().length === 0).toBe(state === "closed");
    await vi.advanceTimersByTimeAsync(999);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(anchor.href);
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    expect(revokeObjectURL).toHaveBeenCalledOnce();
  },
);

// A real clock anchors the lower bound; the controlled-clock cases above own release and repetition.
it("waits one real second before revoking a download URL", async () => {
  const nativeRevoke = URL.revokeObjectURL.bind(URL);
  let activatedAt = 0;
  let releasedAt = 0;
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => {
    releasedAt = performance.now();
    nativeRevoke(url);
  });
  await i18n.loadNamespaces("account");
  await render(
    <I18nextProvider i18n={i18n}>
      <BackupCodes codes={CODES} />
    </I18nextProvider>,
  );
  download.element().addEventListener(
    "click",
    () => {
      activatedAt = performance.now();
    },
    { once: true },
  );
  await userEvent.click(download);
  // The production delay is 1000ms, beyond the default polling budget; allow for load.
  await expect.poll(() => revoke, { timeout: 5000 }).toHaveBeenCalledOnce();
  // performance.now() is coarsened, so a release at the deadline can read just under 1000ms.
  expect(releasedAt - activatedAt).toBeGreaterThanOrEqual(999);
});
