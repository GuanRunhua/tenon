import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  deferValidation,
  fixture,
  handle,
  Harness,
  heading,
  input,
  mount,
  resetHarness,
  state,
  UploadHarness,
} from "#test/steps-form.tsx";

beforeEach(async () => {
  resetHarness();
  // A desktop width, so the open City list and the step list cover nothing the tests press.
  await page.viewport(1280, 800);
});
afterEach(() => {
  resetHarness();
});

const dialog = page.getByRole("dialog");
function release() {
  if (!state.release) {
    throw new Error("No validation is held");
  }
  state.release();
}

it("locks false overrides, ref actions, semantic Reset and an open real Select portal", async () => {
  await mount(<Harness wait />);
  await userEvent.click(page.getByRole("combobox", { name: "City" }));
  const listbox = page.getByRole("listbox");
  await expect.element(listbox).toBeVisible();
  deferValidation();
  const pending = handle().next();
  // The explicit `disabled={false}` on Name cannot keep it enabled through the lock.
  await expect.poll(() => input("profile.name").disabled).toBe(true);
  await expect.element(listbox).not.toBeInTheDocument();
  expect(await handle().next()).toBe(false);
  expect(handle().previous()).toBe(false);
  expect(handle().reset()).toBe(false);
  // A native reset of the Steps form, as a caller's reset control sends.
  document.querySelector("form")?.reset();
  // A press where the locked checkbox is: the inert step lets it reach nothing.
  // Base UI pairs the drawn checkbox with a hidden native one; the drawn one comes first.
  const accepted = page.getByRole("checkbox", { name: "Accepted", includeHidden: true }).first();
  await userEvent.click(accepted, { force: true });
  expect(fixture().read().accepted).toBe(false);
  expect(fixture().read().profile.name).toBe("Sam");
  release();
  expect(await pending).toBe(true);
  await expect.element(heading).toHaveTextContent("Contact");
  expect(fixture().read().accepted).toBe(false);
  // Unlocked, the same press toggles it.
  expect(handle().previous()).toBe(true);
  await expect.element(heading).toHaveTextContent("Basic 0");
  await userEvent.click(accepted);
  await expect.poll(() => fixture().read().accepted).toBe(true);
});

it.each([false, true])(
  "retires an Upload media portal through pending and inactive presentation (readOnly=%s)",
  async (readOnly) => {
    await mount(<UploadHarness readOnly={readOnly} />);
    await userEvent.click(page.getByRole("button", { name: "Preview image.png" }));
    await expect.element(dialog).toBeVisible();
    deferValidation();
    const pending = handle().next();
    await expect.element(dialog).not.toBeInTheDocument();
    release();
    expect(await pending).toBe(true);
    await expect.element(heading).toHaveTextContent("Review");
    await expect.element(dialog).not.toBeInTheDocument();
    expect(handle().previous()).toBe(true);
    await expect.element(heading).toHaveTextContent("Upload");
    await expect.element(dialog).not.toBeInTheDocument();
  },
);

it("retires external replacement, equal-value native Reset and rebound/unmounted continuations", async () => {
  await mount(<Harness wait />);
  deferValidation();
  let pending = handle().next();
  await expect.poll(() => input("profile.name").disabled).toBe(true);
  fixture().setName("External");
  await expect.poll(() => fixture().read().profile.name).toBe("External");
  release();
  expect(await pending).toBe(false);
  await expect.element(heading).toHaveTextContent("Basic 0");
  deferValidation();
  pending = handle().next();
  await expect.poll(() => input("profile.name").disabled).toBe(true);
  fixture().resetNative();
  release();
  expect(await pending).toBe(false);
  deferValidation();
  const oldPending = handle().next();
  await expect.poll(() => input("profile.name").disabled).toBe(true);
  const oldRelease = state.release;
  await mount(<Harness binding wait />);
  // The rebound form starts idle.
  await expect.poll(() => input("profile.name").disabled).toBe(false);
  deferValidation();
  const newPending = handle().next();
  oldRelease?.();
  expect(await oldPending).toBe(false);
  await expect.element(heading).toHaveTextContent("Basic 0");
  await expect.poll(() => input("profile.name").disabled).toBe(true);
  expect(await handle().next()).toBe(false);
  release();
  expect(await newPending).toBe(true);
  await expect.element(heading).toHaveTextContent("Contact");
  expect(handle().previous()).toBe(true);
  await expect.element(heading).toHaveTextContent("Basic 0");
  deferValidation();
  pending = handle().next();
  const finalRelease = state.release;
  await expect.poll(() => input("profile.name").disabled).toBe(true);
  await state.screen?.unmount();
  finalRelease?.();
  expect(await pending).toBe(false);
});

it("keeps a portalled nested TenonForm idle through the outer step's pending Next", async () => {
  await mount(<Harness wait portal />);
  const note = page.getByRole("textbox", { name: "Note" });
  deferValidation();
  const pending = handle().next();
  await expect.poll(() => input("profile.name").disabled).toBe(true);
  await expect.element(note).toBeEnabled();
  release();
  expect(await pending).toBe(true);
  await expect.element(heading).toHaveTextContent("Contact");
  await expect.element(note).toBeEnabled();
});

it.each(["Remove A.png", "Clear all"])(
  "keeps Upload values when %s follows a same-event pending Next",
  async (action) => {
    let pending: Promise<boolean> | undefined;
    await mount(
      <div
        role="presentation"
        onClickCapture={() => {
          deferValidation();
          pending = handle().next();
        }}
      >
        <UploadHarness readOnly={false} />
      </div>,
    );
    await userEvent.click(page.getByRole("button", { name: action, exact: true }));
    await expect.poll(() => input("name").disabled).toBe(true);
    expect(fixture().readAttachments()).toStrictEqual(["A"]);
    release();
    expect(await pending).toBe(true);
    await expect.element(heading).toHaveTextContent("Review");
    expect(fixture().readAttachments()).toStrictEqual(["A"]);
  },
);

it("keeps an uploading row in view through a pending Next", async () => {
  state.holdUploads = true;
  await mount(<UploadHarness readOnly={false} />);
  const picker = document.querySelectorAll<HTMLInputElement>('input[type="file"]')[1];
  if (!picker) {
    throw new Error("Missing Attachments picker");
  }
  await userEvent.upload(picker, new File(["b"], "B.png", { type: "image/png" }));
  const uploading = () => document.querySelectorAll("[data-upload-pending]");
  await expect.poll(() => uploading()).toHaveLength(1);
  await expect.element(page.getByText("B.png", { exact: true })).toBeVisible();
  deferValidation();
  const pending = handle().next();
  await expect.poll(() => input("name").disabled).toBe(true);
  expect(uploading()).toHaveLength(1);
  await expect.element(page.getByText("B.png", { exact: true })).toBeVisible();
  release();
  await pending;
});
