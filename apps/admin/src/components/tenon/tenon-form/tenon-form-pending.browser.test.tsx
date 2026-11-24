import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { mountForm, resetHarness } from "#test/tenon-form.tsx";

import { useTenonForm } from "./hooks/use-tenon-form.ts";
import { TenonForm } from "./tenon-form.tsx";

type PendingModel = { title: string; amount: number | null };
const DEFAULTS: PendingModel = { title: "Order", amount: 5 };
const brokenValidator = new Error("Broken validator");
// Each business submission holds its request until the test settles it.
const requests: PromiseWithResolvers<void>[] = [];
const writes: PendingModel[] = [];
let settled = 0;

function PendingHarness() {
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    validators: {
      onSubmit: ({ value }) => {
        if (value.title === "throw") {
          throw brokenValidator;
        }
        return undefined;
      },
    },
    onSubmit: async ({ value }) => {
      writes.push(value);
      const request = Promise.withResolvers<void>();
      requests.push(request);
      await request.promise;
      settled += 1;
    },
  });
  return (
    <TenonForm form={form}>
      <form.Input name="title" label="Title" />
      <form.NumberInput name="amount" label="Amount" />
      <form.Submit>Save</form.Submit>
      <button type="reset">Reset</button>
    </TenonForm>
  );
}

const title = page.getByRole("textbox", { name: /^Title/ });
const amount = page.getByRole("textbox", { name: /^Amount/ });
const save = page.getByRole("button", { name: "Save" });

beforeEach(async () => {
  resetHarness();
  requests.length = 0;
  writes.length = 0;
  settled = 0;
  await page.viewport(1280, 800);
});

it("drops Enter and requestSubmit while a submission is pending, before any draft check", async () => {
  await mountForm(<PendingHarness />);
  await userEvent.click(title);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => writes).toHaveLength(1);
  await expect.element(save).toHaveAttribute("aria-busy", "true");
  await userEvent.keyboard("{Enter}");
  // A submit that ran its checks would report this unfinished number and focus it.
  await userEvent.tripleClick(amount);
  await userEvent.keyboard("-");
  await userEvent.keyboard("{Enter}");
  amount.element().closest("form")?.requestSubmit();
  requests[0]?.resolve();
  await expect.poll(() => settled).toBe(1);
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  expect(writes).toHaveLength(1);
  expect(amount.element().getAttribute("aria-invalid")).not.toBe("true");
  await expect.element(amount).toHaveFocus();
  await expect.element(amount).toHaveValue("-");
  // Settled, the next submit runs its checks again, and the draft stops it.
  await userEvent.keyboard("{Enter}");
  await expect.element(amount).toHaveAttribute("aria-invalid", "true");
  await userEvent.fill(amount, "7");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => writes).toHaveLength(2);
  expect(writes[1]).toStrictEqual({ title: "Order", amount: 7 });
  requests[1]?.resolve();
  await expect.poll(() => settled).toBe(2);
});

it("submits a new action after a reset while the old request is still outstanding", async () => {
  await mountForm(<PendingHarness />);
  await userEvent.fill(title, "First");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => writes).toHaveLength(1);
  await userEvent.click(page.getByRole("button", { name: "Reset" }));
  await expect.element(title).toHaveValue("Order");
  await expect.element(save).toHaveAttribute("aria-busy", "false");
  await userEvent.click(title);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => writes).toHaveLength(2);
  expect(writes[1]).toStrictEqual(DEFAULTS);
  for (const request of requests) {
    request.resolve();
  }
  await expect.poll(() => settled).toBe(2);
});

it("submits again after a submit-time validator throws", async () => {
  // The exception escapes the form's own submit; recording it keeps it from failing the run.
  const reasons: unknown[] = [];
  const record = (event: PromiseRejectionEvent) => {
    reasons.push(event.reason);
    event.preventDefault();
  };
  window.addEventListener("unhandledrejection", record);
  try {
    await mountForm(<PendingHarness />);
    await userEvent.fill(title, "throw");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => reasons).toStrictEqual([brokenValidator]);
    await expect.element(save).toHaveAttribute("aria-busy", "false");
    await userEvent.fill(title, "Fixed");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => writes).toHaveLength(1);
    expect(writes[0]).toStrictEqual({ title: "Fixed", amount: 5 });
    requests[0]?.resolve();
    await expect.poll(() => settled).toBe(1);
  } finally {
    window.removeEventListener("unhandledrejection", record);
  }
});
