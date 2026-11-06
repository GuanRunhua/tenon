import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { CopyExample } from "./components/copy-example/copy-example.tsx";
import { MaskedExample } from "./components/masked-example/masked-example.tsx";

const i18n = createI18n();
beforeEach(async () => {
  await i18n.loadNamespaces("demo");
  await page.viewport(900, 900);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("simulates a clipboard failure with the manual-copy fallback and restores the browser's method", async () => {
  // The success spy stays on the real prototype so the Demo must restore own-property absence.
  const clipboard = navigator.clipboard;
  const writeText = vi.spyOn(Clipboard.prototype, "writeText").mockResolvedValue();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <CopyExample />
    </I18nextProvider>,
  );
  const toggle = page.getByRole("checkbox");
  await userEvent.click(toggle);
  expect(Object.hasOwn(clipboard, "writeText")).toBe(true);
  await userEvent.click(page.getByRole("button", { name: "Copy all", exact: true }));
  expect(writeText).not.toHaveBeenCalled();
  const fallback = page.getByRole("textbox").element();
  if (!(fallback instanceof HTMLTextAreaElement)) {
    throw new Error("Missing manual-copy field");
  }
  expect(fallback.value.split("\n")).toHaveLength(8);
  expect(document.activeElement).toBe(fallback);
  await userEvent.click(toggle);
  expect(Object.hasOwn(clipboard, "writeText")).toBe(false);
  await userEvent.click(page.getByRole("button", { name: "Copy all", exact: true }));
  expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^7KQ2-M9XD\nP4LW-8RTZ/));
  await expect.element(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  // Leaving the Demo while it simulates a failure also gives the method back.
  await userEvent.click(toggle);
  expect(Object.hasOwn(clipboard, "writeText")).toBe(true);
  await screen.unmount();
  expect(Object.hasOwn(clipboard, "writeText")).toBe(false);
});

it("starts the fetched number afresh when the failure simulation is turned off", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await render(
    <I18nextProvider i18n={i18n}>
      <MaskedExample />
    </I18nextProvider>,
  );
  const show = page.getByRole("button", { name: "Show mobile number", exact: true });
  // The first number is masked locally, so the next Show button reveals the fetched one.
  await userEvent.click(show.first());
  await userEvent.click(page.getByRole("checkbox"));
  await userEvent.click(show.first());
  await vi.advanceTimersByTimeAsync(900);
  vi.useRealTimers();
  await expect.element(page.getByRole("alert")).toMatchTextContent("Couldn't load the full value.");
  // Turning the simulation off starts the fetched value afresh, so the next reveal succeeds.
  await userEvent.click(page.getByRole("checkbox"));
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(show.first());
  await vi.advanceTimersByTimeAsync(900);
  vi.useRealTimers();
  await expect.poll(() => document.body.textContent?.match(/13812345678/g)).toHaveLength(2);
});
