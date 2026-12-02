import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { mountForm, resetHarness } from "#test/tenon-form.tsx";

import { useTenonForm } from "../../hooks/use-tenon-form.ts";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormSubmitProps } from "./tenon-form-submit.tsx";

type SubmitModel = { name: string };
// Each business submission holds its request until the test settles it.
const requests: PromiseWithResolvers<void>[] = [];
const writes: SubmitModel[] = [];

function SubmitHarness({
  disabled,
  isFormDisabled,
  isPending,
  render,
}: {
  disabled?: boolean;
  isFormDisabled?: boolean;
  isPending?: boolean;
  render?: TenonFormSubmitProps["render"];
}) {
  const form = useTenonForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value }) => {
      writes.push(value);
      const request = Promise.withResolvers<void>();
      requests.push(request);
      await request.promise;
    },
  });
  return (
    <TenonForm form={form} disabled={isFormDisabled}>
      <form.Input
        name="name"
        label="Name"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Name required") }}
      />
      <form.Submit disabled={disabled} isPending={isPending} render={render}>
        Save
      </form.Submit>
    </TenonForm>
  );
}

const name = page.getByRole("textbox", { name: /^Name/ });
const save = page.getByRole("button", { name: "Save" });

beforeEach(async () => {
  resetHarness();
  requests.length = 0;
  writes.length = 0;
  await page.viewport(1280, 800);
});

it("validates a pristine form instead of disabling the button", async () => {
  await mountForm(<SubmitHarness />);
  await expect.element(save).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.click(save);
  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await expect.element(name).toHaveFocus();
  expect(writes).toHaveLength(0);
});

it("shows a spinner before its label while pending, keeps focus and ignores clicks and Enter", async () => {
  await mountForm(<SubmitHarness />);
  await userEvent.fill(name, "Sam");
  await userEvent.click(save);
  await expect.element(save).toHaveAttribute("aria-busy", "true");
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  await expect.element(save).toHaveTextContent("Save");
  const spinner = save.element().firstElementChild;
  expect(spinner?.tagName.toLowerCase()).toBe("svg");
  expect(spinner?.getAttribute("aria-hidden")).toBe("true");
  await expect.element(save).toHaveFocus();
  await userEvent.click(save, { force: true });
  await userEvent.keyboard("{Enter}");
  requests[0]?.resolve();
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  expect(writes).toHaveLength(1);
  await expect.element(save).not.toHaveAttribute("aria-disabled", "true");
  expect(save.element().querySelector("svg")).toBeNull();
  await expect.element(save).toHaveFocus();
});

it("takes an extra disabled condition and the form's disabled state", async () => {
  const screen = await mountForm(<SubmitHarness disabled />);
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  await screen.rerender(<SubmitHarness isFormDisabled />);
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  await screen.rerender(<SubmitHarness />);
  await expect.element(save).not.toHaveAttribute("aria-disabled", "true");
});

it("submits through a rendered native button by mouse and keyboard", async () => {
  await mountForm(
    <SubmitHarness render={(props) => <button {...props} type="submit" data-custom="" />} />,
  );
  expect(save.element().hasAttribute("data-custom")).toBe(true);
  expect(save.element().getAttribute("type")).toBe("submit");
  await userEvent.fill(name, "Mouse");
  await userEvent.click(save);
  await expect.poll(() => writes).toHaveLength(1);
  requests[0]?.resolve();
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  await userEvent.fill(name, "Keyboard");
  save.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => writes).toHaveLength(2);
  requests[1]?.resolve();
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  await userEvent.keyboard(" ");
  await expect.poll(() => writes).toHaveLength(3);
  requests[2]?.resolve();
  expect(writes.map((write) => write.name)).toStrictEqual(["Mouse", "Keyboard", "Keyboard"]);
});

it("dims to 50% while disabled and not busy", async () => {
  const screen = await mountForm(<SubmitHarness disabled />);
  await expect.element(save).toHaveStyle({ opacity: "0.5" });
  await screen.rerender(<SubmitHarness />);
  await expect.element(save).toHaveStyle({ opacity: "1" });
});

it("shows 80% and the progress cursor while its own submission is pending", async () => {
  await mountForm(<SubmitHarness isPending={false} />);
  await userEvent.fill(name, "Sam");
  await userEvent.click(save);
  await expect.element(save).toHaveAttribute("aria-busy", "true");
  await expect.element(save).toHaveStyle({ opacity: "0.8", cursor: "progress" });
  requests[0]?.resolve();
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  await expect.element(save).toHaveStyle({ opacity: "1" });
});

it("stays busy for an owner's isPending without a submission, focusable but inert", async () => {
  const screen = await mountForm(<SubmitHarness isPending disabled />);
  await expect.element(save).toHaveAttribute("aria-busy", "true");
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  await expect.element(save).toHaveStyle({ opacity: "0.8", cursor: "progress" });
  expect(save.element().firstElementChild?.tagName.toLowerCase()).toBe("svg");
  await userEvent.fill(name, "Sam");
  await userEvent.tab();
  await expect.element(save).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await userEvent.click(save, { force: true });
  await screen.rerender(<SubmitHarness />);
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  expect(writes).toHaveLength(0);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => writes).toHaveLength(1);
  requests[0]?.resolve();
  await expect.element(save).toHaveAttribute("aria-busy", "false");
});
