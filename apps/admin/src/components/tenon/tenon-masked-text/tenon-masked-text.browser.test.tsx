import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonMaskedText } from "./tenon-masked-text.tsx";

function mount(children: ReactNode) {
  return render(<I18nextProvider i18n={createI18n()}>{children}</I18nextProvider>);
}

// The same toggle under its new name. A locator made from the element would keep a selector built
// from its old state.
async function expectRenamed(element: Element, name: string) {
  const renamed = page.getByRole("button", { name, exact: true });
  await expect.element(renamed).toBeVisible();
  expect(renamed.element()).toBe(element);
  return renamed;
}

// The shown text has no role or name: it is the text span beside the toggle.
function shown(toggle: Element) {
  return toggle.previousElementSibling?.textContent;
}

it("toggles a value on the page locally with show/hide names and no pressed state", async () => {
  const screen = await mount(
    <>
      <TenonMaskedText label="password" value="Q7mz4KpR2xWb9TcN" />
      <TenonMaskedText label="mobile number" value="13812345678" mask={{ head: 3, tail: 4 }} />
      <TenonMaskedText label="code" value="1234" mask={{ head: 3, tail: 4 }} />
    </>,
  );
  const toggle = screen.getByRole("button", { name: "Show password" });
  expect(shown(toggle.element())).toBe("•".repeat(16));
  expect(shown(screen.getByRole("button", { name: "Show mobile number" }).element())).toBe(
    "138****5678",
  );
  expect(shown(screen.getByRole("button", { name: "Show code" }).element())).toBe("****");
  // The changing name is the toggle's one state cue; a pressed state would repeat it.
  await expect.element(toggle).not.toHaveAttribute("aria-pressed");
  const button = toggle.element();
  await userEvent.click(toggle);
  await expect.poll(() => shown(button)).toBe("Q7mz4KpR2xWb9TcN");
  await expect
    .element(await expectRenamed(button, "Hide password"))
    .not.toHaveAttribute("aria-pressed");
  await userEvent.click(button);
  await expect.poll(() => shown(button)).toBe("•".repeat(16));
  await expectRenamed(button, "Show password");
});

it("starts revealed and formats the value when asked", async () => {
  const screen = await mount(
    <TenonMaskedText
      label="password"
      value="Q7mz4KpR2xWb9TcN"
      defaultRevealed
      format={(value) => value.match(/.{1,4}/g)?.join(" ") ?? value}
    />,
  );
  const toggle = screen.getByRole("button", { name: "Hide password" });
  await expect.element(toggle).toBeVisible();
  expect(shown(toggle.element())).toBe("Q7mz 4KpR 2xWb 9TcN");
});

it("loads a caller-fetched value with inline loading and a retryable error, keeping focus on the toggle and caching the value", async () => {
  const pending: { resolve: (value: string) => void; reject: (error: unknown) => void }[] = [];
  const reveal = vi.fn<() => Promise<string>>(
    () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  );
  const screen = await mount(
    <TenonMaskedText label="mobile number" mask="138****5678" reveal={reveal} />,
  );
  const toggle = screen.getByRole("button", { name: "Show mobile number" });
  const button = toggle.element();
  expect(shown(button)).toBe("138****5678");
  await userEvent.click(toggle);
  expect(reveal).toHaveBeenCalledTimes(1);
  await expect.element(screen.getByRole("status")).toHaveTextContent("Loading full value…");
  await expect.element(toggle).toHaveAttribute("aria-disabled", "true");
  // Natively enabled, so it stays focusable while loading and the press kept focus on it.
  expect(button instanceof HTMLButtonElement && button.disabled).toBe(false);
  await expect.element(toggle).toHaveFocus();
  // A second press while loading sends no second request. Playwright waits for an aria-disabled
  // element to become enabled; a user can still press it, so the press skips that wait.
  await userEvent.click(toggle, { force: true });
  expect(reveal).toHaveBeenCalledTimes(1);
  pending[0]?.reject(new Error("Offline"));
  const alert = screen.getByRole("alert");
  await expect.element(alert).toMatchTextContent("Couldn't load the full value.");
  await expect.element(screen.getByRole("status")).not.toBeInTheDocument();
  await expect.element(toggle).not.toHaveAttribute("aria-disabled");
  await expect.element(toggle).toHaveFocus();
  expect(shown(button)).toBe("138****5678");
  const retry = alert.getByRole("button", { name: "Try again", exact: true });
  // The press focuses Retry first; Retry then unmounts with the error, so focus must return.
  await userEvent.click(retry);
  expect(reveal).toHaveBeenCalledTimes(2);
  await expect.element(alert).not.toBeInTheDocument();
  await expect.element(toggle).toHaveFocus();
  pending[1]?.resolve("13812345678");
  await expect.poll(() => shown(button)).toBe("13812345678");
  await expect.element(await expectRenamed(button, "Hide mobile number")).toHaveFocus();
  await userEvent.click(button);
  await expect.poll(() => shown(button)).toBe("138****5678");
  await userEvent.click(button);
  await expect.poll(() => shown(button)).toBe("13812345678");
  expect(reveal).toHaveBeenCalledTimes(2);
});
