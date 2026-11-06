import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { z } from "zod";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import {
  amountInput,
  businessResets,
  button,
  DEFAULTS,
  dialog,
  discardPrompt,
  Editor,
  endings,
  exits,
  harness,
  nameInput,
  overlayForm,
  portalReset,
  portalSubmit,
  renderOverlay,
  resetHarness,
  respond,
  slot,
} from "#test/overlay-form.tsx";

afterEach(resetHarness);

// Replace the amount with a raw draft no number parses from, as a user does: select it all, then
// type a minus sign.
async function typeRawAmount() {
  await userEvent.tripleClick(amountInput);
  await userEvent.keyboard("-");
  await expect.element(amountInput).toHaveValue("-");
}

// A whole-form readOnly viewer may be created without onSubmit.
function Viewer({ readOnly = true }: { readOnly?: boolean }) {
  const form = useTenonDialogForm({ defaultValues: DEFAULTS });
  const { TenonFormInput } = useTenonFormFields(form);
  return readOnly ? (
    <TenonDialogForm form={form} title="View item" readOnly>
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  ) : (
    // @ts-expect-error N1 a form created without onSubmit is only accepted readOnly
    <TenonDialogForm form={form} title="View item">
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  );
}

// A previously failed row: one field-level validator and one form-level schema issue on a hidden
// field.
function RevealEditor({ revealErrorsOnOpen }: { revealErrorsOnOpen: boolean }) {
  const form = useTenonDialogForm({
    defaultValues: { ...DEFAULTS, name: "", note: "" },
    validators: {
      onSubmit: z
        .object({
          name: z.string(),
          amount: z.number().nullable(),
          accepted: z.boolean(),
          city: z.string(),
          note: z.string().min(1),
        })
        // A form-level issue, which the summary lists only after a counted submission.
        .refine(() => false),
    },
    onSubmit: ({ value, formApi }) => respond({ value, reset: () => formApi.reset() }),
  });
  useEffect(() => {
    harness.native = {
      read: () => form.store.get().values,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Edit row" revealErrorsOnOpen={revealErrorsOnOpen}>
      <TenonFormInput
        name="name"
        label="Name"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Name required") }}
      />
      <TenonFormInput name="note" label="Note" hidden />
    </TenonDialogForm>
  );
}

// Two forms in one wrapper: the overlay must keep the one its interaction opened with.
function SwitchingEditor({ isSecond }: { isSecond: boolean }) {
  const first = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => false });
  const second = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => false });
  return (
    <TenonDialogForm form={isSecond ? second : first} title="Edit item">
      {null}
    </TenonDialogForm>
  );
}

// Implicit submission: Enter in a field submits the form.
async function pressEnterIn(field: typeof nameInput) {
  await userEvent.click(field);
  await userEvent.keyboard("{Enter}");
}

it("closes a completed submission without a discard prompt, after the edit", async () => {
  await renderOverlay(<Editor />);
  await userEvent.fill(nameInput, "Changed");
  await userEvent.click(button("Save"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["completed"]]);
  expect(respond).toHaveBeenCalledOnce();
  expect(respond.mock.calls[0]?.[0].value.name).toBe("Changed");
  await expect.element(discardPrompt).not.toBeInTheDocument();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.poll(() => exits).toHaveBeenCalledOnce();
});

it("adds no message box above the fields until a message shows", async () => {
  await renderOverlay(<Editor />);
  await expect.element(nameInput).toBeVisible();
  expect(slot("overlay-form-message")).toBeNull();
  // Only the Form's own empty summary region precedes the fields.
  const fields = slot("overlay-form-fields");
  expect(fields?.previousElementSibling?.getAttribute("data-slot")).toBe("form-summary");
  expect(fields?.previousElementSibling?.textContent).toBe("");
});

it("keeps the overlay open when onSubmit returns false and releases the lock", async () => {
  respond.mockResolvedValue(false);
  await renderOverlay(<Editor />);
  await userEvent.click(button("Save"));
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  await expect.element(button("Save")).toHaveAttribute("aria-busy", "false");
  expect(endings).not.toHaveBeenCalled();
  await expect.element(dialog).toBeVisible();
  await userEvent.click(button("Save"));
  await expect.poll(() => respond).toHaveBeenCalledTimes(2);
});

it("stops draft- and validation-blocked attempts before business code and keeps them open", async () => {
  await renderOverlay(<Editor isNameRequired />);
  await typeRawAmount();
  // A press on Save would first blur the field, which settles its draft back to the last number;
  // Enter submits while the draft is still raw.
  await userEvent.keyboard("{Enter}");
  await expect.element(amountInput).toHaveFocus();
  await expect.element(amountInput).toHaveValue("-");
  await expect.element(dialog).toBeVisible();
  expect(respond).not.toHaveBeenCalled();
  await userEvent.fill(amountInput, "6");
  await userEvent.fill(nameInput, "");
  await userEvent.click(amountInput);
  await userEvent.click(button("Save"));
  await expect.element(nameInput).toHaveFocus();
  expect(respond).not.toHaveBeenCalled();
  expect(endings).not.toHaveBeenCalled();
  await expect.element(button("Save")).toHaveAttribute("aria-busy", "false");
});

it("reads the outcome of its own attempt after a native reset inside onSubmit", async () => {
  respond.mockImplementationOnce(({ reset }) => {
    reset();
    return false;
  });
  await renderOverlay(<Editor />);
  await userEvent.fill(nameInput, "First");
  await userEvent.click(button("Save"));
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  await expect.element(nameInput).toHaveValue("Sam");
  await expect.element(dialog).toBeVisible();
  expect(harness.native.read().name).toBe("Sam");
  respond.mockImplementationOnce(({ reset }) => reset());
  await userEvent.fill(nameInput, "Second");
  await userEvent.click(button("Save"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["completed"]]);
  expect(respond.mock.calls.map(([{ value }]) => value.name)).toStrictEqual(["First", "Second"]);
});

it("enters an owned submit once, while a portalled descendant form keeps its own events", async () => {
  respond.mockResolvedValue(false);
  await renderOverlay(<Editor hasPortal />);
  await pressEnterIn(nameInput);
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  // The modal keeps the page outside it from the pointer and keyboard, so the business submits and
  // resets its portalled form itself; React still bubbles both events through the overlay.
  const portal = page.getByRole("form", { name: "Portal form", includeHidden: true }).element();
  if (!(portal instanceof HTMLFormElement)) {
    throw new Error("Missing portal form");
  }
  portal.requestSubmit();
  portal.reset();
  expect(portalSubmit).toHaveBeenCalledOnce();
  expect(portalReset).toHaveBeenCalledOnce();
  expect(respond).toHaveBeenCalledOnce();
  expect(harness.native.read()).toStrictEqual(DEFAULTS);
  expect(endings).not.toHaveBeenCalled();
});

it("refuses a readOnly overlay's submission and Reset and shows Close only", async () => {
  const viewer = await renderOverlay(<Viewer />);
  const footer = page.elementLocator(slot("dialog-footer") ?? document.body);
  await expect.element(footer.getByRole("button")).toHaveTextContent("Close");
  expect(footer.getByRole("button").elements()).toHaveLength(1);
  await expect.element(nameInput).not.toBeInTheDocument();
  // A readOnly overlay has no field to press Enter in; business code may still submit or reset it.
  overlayForm().requestSubmit();
  overlayForm().reset();
  await expect.element(dialog).toBeVisible();
  await userEvent.click(footer.getByRole("button", { name: "Close" }));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
  await viewer.unmount();
  await renderOverlay(<Editor readOnly hasBusinessActions />);
  overlayForm().requestSubmit();
  await userEvent.click(button("Business reset"));
  expect(respond).not.toHaveBeenCalled();
  expect(businessResets).toHaveBeenCalledWith(false);
});

it("lets a disabled overlay close but never submit or Reset", async () => {
  await renderOverlay(<Editor disabled showReset />);
  await expect.element(nameInput).toBeDisabled();
  await expect.element(button("Save")).toHaveAttribute("aria-disabled", "true");
  await expect.element(button("Reset")).toBeDisabled();
  // Disabled controls ignore the press; forcing skips the wait for them to become enabled.
  await userEvent.click(button("Save"), { force: true });
  // Disabled fields take no Enter, so the submission comes from business code.
  overlayForm().requestSubmit();
  await userEvent.click(button("Cancel"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
  expect(respond).not.toHaveBeenCalled();
});

it("honors business submit eligibility for the button and every owned entry", async () => {
  await renderOverlay(<Editor submitDisabled hasBusinessActions />);
  await expect.element(button("Save")).toHaveAttribute("aria-disabled", "true");
  await pressEnterIn(nameInput);
  await userEvent.click(button("Business submit"));
  expect(respond).not.toHaveBeenCalled();
});

it.each([
  [
    "without the opener's interaction",
    () => renderOverlay(<Editor />, { withInteraction: false }),
    "Tenon overlay forms render only inside the interaction that opened them",
  ],
  [
    "with a form created without onSubmit but not readOnly",
    () => renderOverlay(<Viewer readOnly={false} />),
    "TenonDialogForm without onSubmit requires readOnly",
  ],
])("fails as a configuration error %s", async (_case, renderCase, error) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(renderCase()).rejects.toThrow(error);
  await expect.element(dialog).not.toBeInTheDocument();
});

it("reveals field and form-level errors on open without counting a submission", async () => {
  const hidden = await renderOverlay(<RevealEditor revealErrorsOnOpen={false} />);
  await expect.element(nameInput).toHaveAttribute("aria-invalid", "false");
  await expect.element(page.getByText(/Please review the form errors\./)).not.toBeInTheDocument();
  await hidden.unmount();
  await renderOverlay(<RevealEditor revealErrorsOnOpen />);
  await expect.element(nameInput).toHaveAttribute("aria-invalid", "true");
  await expect.element(page.getByText("Name required")).toBeVisible();
  // The hidden field's form-level schema issue is listed in the summary. Revealing counted no
  // submission, so the root issue ("Check this field.") still waits.
  expect(slot("form-summary")?.textContent).toBe(
    "Please review the form errors.Note: This field is required.",
  );
  await expect.element(nameInput).toHaveFocus();
  expect(respond).not.toHaveBeenCalled();
});

it("keeps one form for its whole interaction", async () => {
  const screen = await renderOverlay(<SwitchingEditor isSecond={false} />);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(screen.rerender(<SwitchingEditor isSecond />)).rejects.toThrow(
    "A Tenon overlay keeps one form for its whole interaction",
  );
});
