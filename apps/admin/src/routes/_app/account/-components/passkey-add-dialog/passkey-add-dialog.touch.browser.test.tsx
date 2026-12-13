import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import {
  button,
  dialogTitle,
  openAddDialog,
  renderPage,
  resetAddDialog,
  setupAddDialog,
} from "#test/passkey-add-dialog.tsx";

beforeEach(setupAddDialog);
afterEach(async () => {
  await resetAddDialog();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

it("keeps the retry action's 32px drawn size with a 44px target on coarse pointers", async () => {
  vi.spyOn(navigator.credentials, "create").mockRejectedValueOnce(
    new DOMException("The operation timed out.", "NotAllowedError"),
  );
  await renderPage();
  void openAddDialog({});
  await expect.poll(() => dialogTitle()).toBe("Confirm it's you");
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(button("Continue"));
  await expect
    .poll(() => document.body.textContent)
    .toContain("The browser prompt was cancelled or timed out.");
  // Business actions keep their 32px drawn size on coarse pointers, with a 44px target.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(() => getComputedStyle(button("Try again"), "::after").height).toBe("44px");
  expect(button("Try again").getBoundingClientRect().height).toBe(32);
});
