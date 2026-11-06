import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  business,
  checked,
  fixture,
  handle,
  Harness,
  heading,
  input,
  mount,
  portalSubmit,
  resetHarness,
  stepButtons,
} from "#test/steps-form.tsx";

beforeEach(async () => {
  resetHarness();
  // A desktop width: the step list shows beside the body, and an open calendar covers nothing.
  await page.viewport(1280, 800);
});
afterEach(() => {
  resetHarness();
});

// The summary's live region has no role; it takes focus after a failed Next or submit.
function summary() {
  return document.querySelector('[data-slot="form-summary"]');
}

it("shares one semantic Form, exact current validation and stable mounted reactive confirmation", async () => {
  await mount(<Harness />);
  await expect.element(heading).toHaveTextContent("Basic 0");
  const registrations = fixture().readFields();
  const name = input("profile.name");
  expect(document.querySelectorAll("form")).toHaveLength(1);
  expect(registrations).toHaveLength(8);
  expect(await handle().next()).toBe(true);
  expect(checked.mock.calls).toStrictEqual([["profile.name"]]);
  await expect.element(heading).toHaveTextContent("Contact");
  expect(business).not.toHaveBeenCalled();
  expect(fixture().readFields()).toStrictEqual(registrations);
  expect(await handle().next()).toBe(false);
  await expect.element(heading).toHaveTextContent("Contact");
  fixture().setEmail("sam@example.test");
  expect(await handle().next()).toBe(true);
  await expect.element(heading).toHaveTextContent("Confirm");
  // Completed steps show a check mark in place of their number.
  await expect
    .poll(() => stepButtons.elements().map((button) => button.textContent))
    .toStrictEqual(["✓Basic 0", "✓Contact", "3Confirm"]);
  fixture().setName("Updated");
  await expect
    .poll(() => stepButtons.elements().map((button) => button.textContent))
    .toStrictEqual(["1Basic 0", "2Contact", "3Confirm"]);
  await expect.element(page.getByText("Updated", { exact: true })).toBeVisible();
  expect(fixture().readFields()).toStrictEqual(registrations);
  expect(input("profile.name")).toBe(name);
});

it("rejects an unfinished Number draft before the lock and preserves inline render identity", async () => {
  await mount(<Harness />);
  const amount = page.getByRole("textbox", { name: "Amount" });
  // Replace the text with a keystroke, keeping focus in the field (a fill is flaky on NumberInput).
  await userEvent.tripleClick(amount);
  await userEvent.keyboard("-");
  await expect.element(amount).toHaveValue("-");
  const number = amount.element();
  expect(await handle().next()).toBe(false);
  expect(fixture().read().amount).toBe(7);
  await expect.element(amount).toHaveValue("-");
  await expect.element(heading).toHaveTextContent("Basic 0");
  await mount(<Harness revision={1} />);
  await expect.element(heading).toHaveTextContent("Basic 1");
  expect(input("amount")).toBe(number);
  await expect.element(amount).toHaveValue("-");
});

it("returns final errors to their mounted step and validates a never visited native field", async () => {
  await mount(<Harness />);
  await fixture().nativeSubmit();
  expect(business).not.toHaveBeenCalled();
  // The never visited Contact step's field holds its error while hidden.
  await expect.poll(() => document.body.textContent).toMatch(/Email required/);
  fixture().setEmail("valid");
  expect(await handle().next()).toBe(true);
  expect(await handle().next()).toBe(true);
  await expect.element(heading).toHaveTextContent("Confirm");
  fixture().setName("");
  await handle().submit();
  await expect.element(heading).toHaveTextContent("Basic 0");
  await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveFocus();
  expect(business).not.toHaveBeenCalled();
});

it("returns a retained inactive draft to its owning step before final native submission", async () => {
  await mount(<Harness />);
  fixture().setEmail("valid");
  expect(await handle().next()).toBe(true);
  expect(await handle().next()).toBe(true);
  expect(handle().previous()).toBe(true);
  await expect.element(heading).toHaveTextContent("Contact");
  const day = page.getByRole("textbox", { name: "Day" });
  await userEvent.fill(day, "2026-1");
  await expect.element(day).toHaveValue("2026-1");
  const date = day.element();
  expect(handle().previous()).toBe(true);
  await expect.element(heading).toHaveTextContent("Basic 0");
  expect(await handle().goTo("confirm")).toBe(true);
  await expect.element(heading).toHaveTextContent("Confirm");
  await handle().submit();
  await expect.element(heading).toHaveTextContent("Contact");
  await expect.element(day).toHaveFocus();
  expect(day.element()).toBe(date);
  await expect.element(day).toHaveValue("2026-1");
  expect(fixture().read().day).toBe("2026-10-18");
  expect(business).not.toHaveBeenCalled();
});

it("retains incomplete Date text through inactive presentation and preserves normal Tag departure", async () => {
  await mount(<Harness />);
  fixture().setEmail("valid");
  expect(await handle().next()).toBe(true);
  await expect.element(heading).toHaveTextContent("Contact");
  const day = page.getByRole("textbox", { name: "Day" });
  await userEvent.fill(day, "2026-1");
  const date = day.element();
  expect(await handle().next()).toBe(false);
  await expect.element(day).toHaveValue("2026-1");
  expect(fixture().read().day).toBe("2026-10-18");
  // Typed text not yet added as a tag.
  await userEvent.fill(page.getByRole("textbox", { name: "Tags" }), "pending");
  expect(handle().previous()).toBe(true);
  await expect.element(heading).toHaveTextContent("Basic 0");
  expect(fixture().read().tags).toStrictEqual([]);
  expect(await handle().next()).toBe(true);
  await expect.element(heading).toHaveTextContent("Contact");
  expect(input("day")).toBe(date);
  await expect.element(day).toHaveValue("2026-1");
  await mount(<Harness revision={2} />);
  await expect.element(page.getByRole("button", { name: /Basic 2/ })).toBeVisible();
  expect(input("day")).toBe(date);
  await expect.element(day).toHaveValue("2026-1");
});

it("leaves a portalled caller form its own Enter, submit and reset", async () => {
  await mount(<Harness portal />);
  const field = page.getByRole("textbox", { name: "Portal" });
  fixture().setName("Changed");
  await expect.poll(() => fixture().read().profile.name).toBe("Changed");
  await userEvent.fill(field, "draft");
  // Enter submits the caller's single-field form natively; its own reset clears it.
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => portalSubmit).toHaveBeenCalledTimes(1);
  input("portal").form?.reset();
  await expect.element(field).toHaveValue("");
  expect(portalSubmit).toHaveBeenCalledTimes(1);
  expect(checked).not.toHaveBeenCalled();
  expect(business).not.toHaveBeenCalled();
  await expect.element(heading).toHaveTextContent("Basic 0");
  expect(fixture().read().profile.name).toBe("Changed");
});

it("lists a failed business-hidden field after Next and focuses the summary", async () => {
  await mount(<Harness hidden />);
  fixture().setSecret("");
  expect(await handle().next()).toBe(false);
  // A future step's field error stays out of the pre-submit summary.
  await fixture().validate("profile.email");
  await expect.poll(() => summary()?.textContent).toContain("Secret: Secret required");
  await expect.element(heading).toHaveTextContent("Basic 0");
  expect(summary()?.textContent).not.toContain("Email");
  expect(document.activeElement).toBe(summary());
  expect(handle().reset()).toBe(true);
  fixture().setSecret("");
  await fixture().validate("secret");
  await expect.poll(() => summary()?.textContent).toBe("");
});
