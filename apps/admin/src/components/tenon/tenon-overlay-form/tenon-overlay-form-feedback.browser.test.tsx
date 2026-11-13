import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  button,
  Editor,
  endings,
  harness,
  messageBox,
  nameInput,
  renderOverlay,
  resetHarness,
  respond,
  slot,
} from "#test/overlay-form.tsx";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

const UNCONFIRMED = "We could not confirm the result.";

afterEach(resetHarness);

function message() {
  return slot("overlay-form-message");
}

it("keeps a captured server failure open on its field and focuses it", async () => {
  respond.mockRejectedValue(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
  await renderOverlay(<Editor />);
  await userEvent.click(button("Save"));
  await expect.element(nameInput).toHaveAttribute("aria-invalid", "true");
  await expect.element(page.getByText("This email address is already in use.")).toBeVisible();
  await expect.element(nameInput).toHaveFocus();
  expect(endings).not.toHaveBeenCalled();
  expect(message()).toBeNull();
});

it("shows an escaped exception once inline, focuses it and clears it at the next attempt", async () => {
  harness.isValidatorBroken = true;
  await renderOverlay(<Editor />);
  await userEvent.click(button("Save"));
  await expect.poll(() => message()?.textContent).toBe("Something went wrong. Please try again.");
  expect(respond).not.toHaveBeenCalled();
  expect(endings).not.toHaveBeenCalled();
  // The message's live region has no role or name.
  expect(document.querySelectorAll('[aria-live="polite"] > [data-slot="alert"]')).toHaveLength(1);
  // The message box itself takes focus, so its ring hugs the message.
  await expect.poll(() => document.activeElement).toBe(messageBox());
  expect(messageBox()?.tabIndex).toBe(-1);
  await expect.element(nameInput).toHaveAttribute("aria-invalid", "false");
  await expect.element(button("Save")).not.toHaveAttribute("aria-disabled", "true");
  harness.isValidatorBroken = false;
  respond.mockResolvedValue(false);
  await userEvent.click(button("Save"));
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  await expect.poll(() => message()).toBeNull();
});

it.each([
  { kind: "network", failure: new TenonCommunicationException("network") },
  {
    kind: "email outcome",
    failure: new TenonRemoteException(TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED),
  },
])(
  "uses the common warning for an unconfirmed $kind, focuses it and keeps Save available",
  async ({ failure }) => {
    respond.mockRejectedValue(failure);
    await renderOverlay(<Editor />);
    await userEvent.click(button("Save"));
    // The shared default has no reference line or recovery action without a wrapper's override.
    await expect.poll(() => message()?.textContent).toBe(UNCONFIRMED);
    expect(endings).not.toHaveBeenCalled();
    // The overlay presents the failure once, without obsolete check-before-retry instructions.
    await expect.element(page.getByText(/Refresh to check/)).not.toBeInTheDocument();
    await expect.element(page.getByText(/Please review the form errors\./)).not.toBeInTheDocument();
    expect(message()?.querySelector("button")).toBeNull();
    await expect.poll(() => document.activeElement).toBe(messageBox());
    expect(messageBox()?.textContent).toBe(UNCONFIRMED);
    await expect.element(button("Save")).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button("Save"));
    await expect.poll(() => respond).toHaveBeenCalledTimes(2);
  },
);

it("shows a wrapper's unconfirmed message and recovery in the same warning, with the same focus", async () => {
  respond.mockRejectedValue(new TenonCommunicationException("network"));
  const recover = vi.fn<() => void>();
  await renderOverlay(
    <Editor
      unconfirmedFeedback={{
        message: "Reload, then check Recent activity.",
        recovery: (
          <button type="button" onClick={recover}>
            Reload now
          </button>
        ),
      }}
    />,
  );
  await userEvent.click(button("Save"));
  await expect
    .poll(() => message()?.textContent)
    .toBe("Reload, then check Recent activity.Reload now");
  expect(endings).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain(UNCONFIRMED);
  await expect.element(page.getByText(/Please review the form errors\./)).not.toBeInTheDocument();
  await expect.poll(() => document.activeElement).toBe(messageBox());
  await userEvent.click(button("Reload now"));
  expect(recover).toHaveBeenCalledOnce();
  // The lock stays the wrapper's own choice, through submitDisabled.
  await expect.element(button("Save")).not.toHaveAttribute("aria-disabled", "true");
});

it("adds no recovery action to a wrapper's unconfirmed message that has none", async () => {
  respond.mockRejectedValue(new TenonCommunicationException("network"));
  await renderOverlay(<Editor unconfirmedFeedback={{ message: "Check the activity first." }} />);
  await userEvent.click(button("Save"));
  await expect.poll(() => message()?.textContent).toBe("Check the activity first.");
  expect(message()?.querySelector("button")).toBeNull();
});
