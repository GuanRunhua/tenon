import { useEffect, useState } from "react";
import { afterEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { TenonFormUploadAttachment } from "#/components/tenon/tenon-form/types/tenon-form-upload.types.ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import {
  amountInput,
  businessCloses,
  businessResets,
  button,
  DEFAULTS,
  dialog,
  discardPrompt,
  Editor,
  endings,
  harness,
  nameInput,
  renderOverlay,
  resetHarness,
  respond,
} from "#test/overlay-form.tsx";

const saveInventory = vi.fn<() => unknown>();
let readInventory: () => Inventory;

afterEach(async () => {
  resetHarness();
  saveInventory.mockReset();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

// A password member under the overlay's pending lock.
function PasswordEditor() {
  const form = useTenonDialogForm({
    defaultValues: { password: "Secret" },
    onSubmit: () => respond({ value: DEFAULTS, reset: () => undefined }),
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Change password">
      <TenonFormInput name="password" label="Password" type="password" />
    </TenonDialogForm>
  );
}

// Controls that derive their own disabled state from the workflow lock.
type Inventory = { region: string | null; files: TenonFormUploadAttachment[]; tags: string[] };
const INVENTORY: Inventory = { region: null, files: [], tags: ["new"] };
function InventoryEditor() {
  const form = useTenonDialogForm({ defaultValues: INVENTORY, onSubmit: () => saveInventory() });
  useEffect(() => {
    readInventory = () => form.store.get().values;
  }, [form]);
  const { TenonFormCascader, TenonFormUpload, TenonFormCheckboxGroup } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Edit stock">
      <TenonFormCascader
        name="region"
        label="Region"
        allowClear
        options={[{ value: "nsw", label: "NSW", children: [{ value: "syd", label: "Sydney" }] }]}
      />
      <TenonFormUpload
        name="files"
        label="Files"
        multiple
        upload={async () => ({ id: "file", originalName: "file.png", url: "/file.png" })}
      />
      <TenonFormCheckboxGroup
        name="tags"
        label="Tags"
        allowClear
        options={[
          { value: "new", label: "New" },
          { value: "sale", label: "Sale" },
        ]}
      />
    </TenonDialogForm>
  );
}

// A business wrapper that confirms inside onSubmit, after validation, with a prompt rendered among
// its fields.
function ConfirmingEditor() {
  const [question, setQuestion] = useState<{ answer: (isConfirmed: boolean) => void }>();
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value, formApi }) => {
      const isConfirmed = await new Promise<boolean>((answer) => setQuestion({ answer }));
      setQuestion(undefined);
      return isConfirmed ? respond({ value, reset: () => formApi.reset() }) : false;
    },
  });
  useEffect(() => {
    harness.native = {
      read: () => form.store.get().values,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Edit item">
      <TenonFormInput name="name" label="Name" />
      <AlertDialog
        open={question !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            question?.answer(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save this item?</AlertDialogTitle>
            <AlertDialogDescription>The list shows the change at once.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction onClick={() => question?.answer(true)}>
              Confirm save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TenonDialogForm>
  );
}

const city = page.getByRole("combobox", { name: "City" });
const accepted = page.getByRole("checkbox", { name: "Accepted" });

// A finger touch at an element's centre, through Chromium's touch emulation. CDP takes page
// coordinates, so the test frame's offset and scale are added.
async function tap(locator: Locator) {
  const session = cdp();
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  const box = locator.element().getBoundingClientRect();
  const point = {
    x: (frame?.left ?? 0) + (box.left + box.width / 2) * scale,
    y: (frame?.top ?? 0) + (box.top + box.height / 2) * scale,
  };
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

// Edits that reach a field and whether the overlay left them to the browser, recorded right after
// React's capture handlers, on the portal container React listens on: the body's child that holds
// the overlay. A held edit stops there.
function recordEdits() {
  let container: Element = dialog.element();
  while (container.parentElement && container.parentElement !== document.body) {
    container = container.parentElement;
  }
  const edits: { type: string; key?: string; defaultPrevented: boolean }[] = [];
  for (const type of ["keydown", "paste"]) {
    container.addEventListener(
      type,
      (event) => {
        edits.push({
          type,
          key: event instanceof KeyboardEvent ? event.key : undefined,
          defaultPrevented: event.defaultPrevented,
        });
      },
      { capture: true },
    );
  }
  return edits;
}

it("locks pending edits, popups, resubmission, Reset and close while values stay readable", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<Editor hasBusinessActions hasPortal />);
  const primary = button("Save");
  const name = nameInput.element();
  if (!(name instanceof HTMLInputElement)) {
    throw new Error("Missing Name input");
  }
  // The clipboard holds text to paste later.
  await userEvent.click(nameInput);
  name.select();
  await userEvent.copy();
  await userEvent.keyboard("{End}");
  const background = getComputedStyle(name).backgroundColor;
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("status", { name: "Pending" })).toHaveTextContent("true");
  // Values stay readable and focus stays put; the primary shows it is busy.
  await expect.element(nameInput).toBeEnabled();
  await expect.element(nameInput).toHaveFocus();
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  // Text controls turn natively read-only, so an IME composition cannot write either; the held
  // field keeps its colours, and the busy cursor reaches every control and label.
  await expect.element(nameInput).toHaveAttribute("readonly");
  await expect.element(amountInput).toHaveAttribute("readonly");
  expect(getComputedStyle(name).backgroundColor).toBe(background);
  expect(getComputedStyle(name).cursor).toBe("progress");
  expect(getComputedStyle(page.getByText("Name", { exact: true }).element()).cursor).toBe(
    "progress",
  );
  const edits = recordEdits();
  await userEvent.keyboard("a");
  await userEvent.paste();
  const session = cdp();
  await session.send("Input.imeSetComposition", { text: "x", selectionStart: 1, selectionEnd: 1 });
  await session.send("Input.insertText", { text: "x" });
  await expect.element(nameInput).toHaveValue("Sam");
  // The paste shortcut's own keydowns are held, which cancels the paste before it fires.
  expect(edits[0]).toStrictEqual({ type: "keydown", key: "a", defaultPrevented: true });
  expect(edits.length).toBeGreaterThan(1);
  expect(edits.filter((edit) => edit.type !== "keydown" || !edit.defaultPrevented)).toStrictEqual(
    [],
  );
  // A touch on another field is cancelled and stopped before it reaches the field, so it cannot
  // move focus; the same touch reaches the field once the save settles.
  const touches: boolean[] = [];
  amountInput.element().addEventListener("touchstart", (event) => {
    touches.push(event.defaultPrevented);
  });
  await tap(amountInput);
  expect(touches).toStrictEqual([]);
  await expect.element(nameInput).toHaveFocus();
  // Tab still moves focus.
  await userEvent.keyboard("{Tab}");
  await expect.element(nameInput).not.toHaveFocus();
  await userEvent.click(accepted);
  await expect.element(accepted).not.toBeChecked();
  expect(harness.native.read().accepted).toBe(false);
  await userEvent.click(city);
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  await userEvent.click(nameInput);
  await userEvent.keyboard("{Enter}");
  await userEvent.click(button("Business submit"));
  await userEvent.click(button("Business reset"));
  expect(respond).toHaveBeenCalledOnce();
  expect(businessResets).toHaveBeenCalledWith(false);
  await userEvent.click(nameInput);
  await userEvent.keyboard("{Escape}");
  await userEvent.click(button("Close twice"));
  await expect.element(button("Cancel")).toBeDisabled();
  await expect.element(button("Close")).toBeDisabled();
  await expect.poll(() => businessCloses.mock.calls).toStrictEqual([[false], [false]]);
  await expect.element(discardPrompt).not.toBeInTheDocument();
  await expect.element(dialog).toBeVisible();
  // Business native methods stay native while the UI is locked.
  harness.native.setName("Business");
  await expect.element(nameInput).toHaveValue("Business");
  save.resolve(false);
  await expect.element(primary).toHaveAttribute("aria-busy", "false");
  await expect.element(nameInput).not.toHaveAttribute("readonly");
  await expect.element(amountInput).not.toHaveAttribute("readonly");
  expect(getComputedStyle(name).cursor).not.toBe("progress");
  await tap(amountInput);
  expect(touches).toStrictEqual([false]);
  await userEvent.click(accepted);
  await expect.element(accepted).toBeChecked();
  expect(harness.native.read().accepted).toBe(true);
  expect(endings).not.toHaveBeenCalled();
});

it("shows the pending primary's spinner before its label, widening it, at 80% with the progress cursor", async () => {
  // From 640px the footer actions take their own width, so the spinner widens the primary.
  await page.viewport(1280, 800);
  onTestFinished(() => page.viewport(414, 896));
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<Editor />);
  const primary = button("Save");
  const idleWidth = primary.element().getBoundingClientRect().width;
  await userEvent.click(primary);
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  // Still found by its role and name while the save runs.
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  await expect.element(primary).toHaveStyle({ opacity: "0.8", cursor: "progress" });
  const spinner = primary.element().firstElementChild;
  expect(spinner?.tagName.toLowerCase()).toBe("svg");
  expect(spinner?.getAttribute("aria-hidden")).toBe("true");
  await expect.element(primary).toHaveTextContent("Save");
  await expect
    .poll(() => primary.element().getBoundingClientRect().width)
    .toBeGreaterThan(idleWidth);
  save.resolve(false);
  await expect.element(primary).toHaveAttribute("aria-busy", "false");
});

it("keeps the primary busy until the overlay has gone after a completed save", async () => {
  const save = Promise.withResolvers<undefined>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<Editor />);
  const primary = button("Save");
  await userEvent.click(primary);
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  // The submission settles before the exit, so record every busy value the primary shows until it
  // is removed.
  const element = primary.element();
  const busy: (string | null)[] = [];
  const observer = new MutationObserver(() => busy.push(element.getAttribute("aria-busy")));
  observer.observe(element, { attributeFilter: ["aria-busy"] });
  save.resolve(undefined);
  await expect.element(dialog).not.toBeInTheDocument();
  observer.disconnect();
  expect(endings).toHaveBeenCalledWith("completed");
  expect(busy).not.toContain("false");
});

it("holds a password input and its visibility button under the pending lock", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<PasswordEditor />);
  const primary = button("Save");
  const password = page.getByLabelText("Password", { exact: true });
  await userEvent.click(password);
  await userEvent.click(button("Show password"));
  await expect.element(password).toHaveAttribute("type", "text");
  await userEvent.click(primary);
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  await expect.element(password).toBeEnabled();
  await expect.element(password).toHaveAttribute("readonly");
  // The shield reaches the button, so the shown value stays as it was while the save runs.
  await userEvent.click(button("Hide password"));
  await expect.element(password).toHaveAttribute("type", "text");
  save.resolve(false);
  await expect.element(password).not.toHaveAttribute("readonly");
  await userEvent.click(button("Hide password"));
  await expect.element(password).toHaveAttribute("type", "password");
});

it("closes an open form-owned popup when pending starts", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<Editor hasBusinessActions />);
  await userEvent.click(city);
  await expect.element(page.getByRole("listbox")).toBeVisible();
  // A press on a button outside the popup would close it on its own; business code submits while
  // focus stays in the field.
  void harness.actions?.submitAction();
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  save.resolve(false);
});

it("holds a searchable Select's search input natively read-only only while pending", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<Editor />);
  const primary = button("Save");
  await expect.element(city).not.toHaveAttribute("readonly");
  await userEvent.click(primary);
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  await expect.element(city).toHaveAttribute("readonly");
  save.resolve(false);
  await expect.element(city).not.toHaveAttribute("readonly");
});

it("lets a confirmation rendered among the fields answer while the save is pending", async () => {
  await renderOverlay(<ConfirmingEditor />);
  // The modal prompt hides the overlay from the accessibility tree, so the primary is kept from
  // before the press.
  const primary = button("Save").element();
  await userEvent.fill(nameInput, "Changed");
  await userEvent.click(primary);
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  await expect.element(discardPrompt).toMatchTextContent("Save this item?");
  // The prompt's own keys pass while the fields stay held; the prompt is portalled to the body.
  await expect.element(button("Not now")).toHaveFocus();
  const keys: boolean[] = [];
  document.body.addEventListener("keydown", (event) => keys.push(event.defaultPrevented));
  await userEvent.keyboard("a");
  expect(keys).toStrictEqual([false]);
  // A touch reaches the portalled prompt uncancelled: declining writes nothing and keeps the
  // overlay open.
  const touches: boolean[] = [];
  button("Not now")
    .element()
    .addEventListener("touchstart", (event) => {
      touches.push(event.defaultPrevented);
    });
  await tap(button("Not now"));
  expect(touches).toStrictEqual([false]);
  await expect.element(primary).toHaveAttribute("aria-busy", "false");
  expect(respond).not.toHaveBeenCalled();
  expect(endings).not.toHaveBeenCalled();
  await expect.element(dialog).toBeVisible();
  expect(harness.native.read().name).toBe("Changed");
  await expect.element(discardPrompt).not.toBeInTheDocument();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  // Accepting completes the write and closes.
  await userEvent.click(primary);
  await userEvent.click(button("Confirm save"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["completed"]]);
  expect(respond).toHaveBeenCalledOnce();
  expect(respond.mock.calls[0]?.[0].value.name).toBe("Changed");
  await expect.element(dialog).not.toBeInTheDocument();
});

it("keeps Cascader, Upload and CheckboxGroup enabled while the pending lock holds their edits", async () => {
  const save = Promise.withResolvers<false>();
  saveInventory.mockReturnValue(save.promise);
  await renderOverlay(<InventoryEditor />);
  const primary = button("Save");
  await userEvent.click(primary);
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  await expect.element(page.getByRole("combobox", { name: "Region" })).toBeEnabled();
  await expect.element(page.getByRole("button", { name: /choose/i })).toBeEnabled();
  // The held group stays enabled and refuses writes instead.
  const options = page.getByRole("checkbox");
  expect(options.elements()).toHaveLength(2);
  await expect.element(options.nth(0)).toBeEnabled();
  await expect.element(options.nth(1)).toBeEnabled();
  await expect.element(button("Clear selection")).toBeEnabled();
  // A press on an option leaves the held value unchanged.
  await userEvent.click(page.getByRole("checkbox", { name: "Sale" }));
  await expect.element(page.getByRole("checkbox", { name: "Sale" })).not.toBeChecked();
  expect(readInventory().tags).toStrictEqual(["new"]);
  save.resolve(false);
  await expect.element(primary).toHaveAttribute("aria-busy", "false");
  await userEvent.click(page.getByRole("checkbox", { name: "Sale" }));
  await expect.element(page.getByRole("checkbox", { name: "Sale" })).toBeChecked();
  expect(readInventory().tags).toStrictEqual(["new", "sale"]);
});
