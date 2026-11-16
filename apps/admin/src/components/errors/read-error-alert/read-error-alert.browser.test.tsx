import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { ReadErrorAlert } from "./read-error-alert.tsx";

it("announces a failed read with its message, its reference and an outline Try again", async () => {
  const retry = vi.fn<() => void>();
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <ReadErrorAlert
        error={
          new TenonRemoteException({ ...TENON_ERRORS.INTERNAL_SERVER_ERROR, requestId: "r-1" })
        }
        message="Could not load the list."
        onRetry={retry}
      />
      <ReadErrorAlert
        error={new TenonCommunicationException("network")}
        message="Could not reach the server."
        disabled
        onRetry={retry}
      />
    </I18nextProvider>,
  );
  const remote = screen.getByRole("alert").nth(0);
  const network = screen.getByRole("alert").nth(1);
  const part = (alert: typeof remote, slot: string) =>
    alert.element().querySelector(`[data-slot="${slot}"]`)?.textContent;
  await expect.element(remote).toBeVisible();
  expect(part(remote, "alert-title")).toBe("Could not load the list.");
  expect(part(remote, "alert-description")).toBe("Error 10007 · Request r-1");
  const tryAgain = remote.getByRole("button", { name: "Try again" });
  // Outline, not link: the button draws its border; small, as every notice action is.
  expect(getComputedStyle(tryAgain.element()).borderTopColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(tryAgain.element().getBoundingClientRect().height).toBe(28);
  await userEvent.click(tryAgain);
  expect(retry).toHaveBeenCalledOnce();
  // A communication failure has no reference; a running read holds Retry.
  expect(part(network, "alert-title")).toBe("Could not reach the server.");
  expect(part(network, "alert-description")).toBeUndefined();
  await expect.element(network.getByRole("button", { name: "Try again" })).toBeDisabled();
});
