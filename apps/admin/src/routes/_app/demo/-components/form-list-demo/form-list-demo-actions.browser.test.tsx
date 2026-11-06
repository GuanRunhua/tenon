import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  button,
  input,
  lines,
  modelIds,
  readPanel,
  renderFormListDemo,
} from "#test/demo-form-list.tsx";

beforeEach(async () => {
  await page.viewport(900, 1000);
});

it("R10: Add focuses the new line's name; deleting the focused line moves to the next delete, the previous one, then Add", async () => {
  await renderFormListDemo();
  await userEvent.click(button("Add line"));
  await expect.poll(() => document.activeElement).toBe(input("items[3].name"));
  await expect.poll(modelIds).toStrictEqual([101, 102, 103, null]);
  await userEvent.click(button("Delete row 1"));
  await expect.poll(modelIds).toStrictEqual([102, 103, null]);
  await expect.poll(() => document.activeElement).toBe(button("Delete row 1"));
  await userEvent.click(button("Delete row 3"));
  await expect.poll(() => document.activeElement).toBe(button("Delete row 2"));
  await userEvent.click(button("Delete row 2"));
  await userEvent.click(button("Delete row 1"));
  await expect.poll(modelIds).toStrictEqual([]);
  await expect.poll(() => document.activeElement).toBe(button("Add line"));
  expect(document.body.textContent).toContain("No lines yet");
});

it("R10: moves keep focus on the same line's button, switching direction at a boundary", async () => {
  await renderFormListDemo();
  await userEvent.click(button("Move row 1 down"));
  await expect.poll(modelIds).toStrictEqual([102, 101, 103]);
  await expect.poll(() => document.activeElement).toBe(button("Move row 2 down"));
  await userEvent.click(button("Move row 2 down"));
  await expect.poll(modelIds).toStrictEqual([102, 103, 101]);
  await expect.poll(() => document.activeElement).toBe(button("Move row 3 up"));
  expect(button("Move row 3 down").disabled).toBe(true);
});

it("Q37: moving a line up renders it, with its own name error, at the new index", async () => {
  await renderFormListDemo();
  const unnamed = input("items[2].name");
  await userEvent.click(unnamed);
  await userEvent.keyboard("{Tab}");
  const line = unnamed.closest<HTMLElement>("[data-line-key]");
  await userEvent.click(button("Move row 3 up"));
  await expect.poll(modelIds).toStrictEqual([101, 103, 102]);
  expect(line?.querySelector("input")?.getAttribute("name")).toBe("items[1].name");
  expect(line?.textContent).toContain("Enter an item name.");
});

it("R9/Q24: read-only hides the structural controls, disabled keeps them disabled", async () => {
  const screen = await renderFormListDemo({ config: { readOnly: true } });
  expect(document.querySelectorAll("[data-line-action]")).toHaveLength(0);
  expect(
    page.getByRole("button", { name: "Add line", exact: true, includeHidden: true }).elements(),
  ).toHaveLength(0);
  expect(lines()).toHaveLength(3);
  await screen.rerender({ disabled: true });
  const actions = [...document.querySelectorAll<HTMLButtonElement>("[data-line-action]")];
  expect(actions).toHaveLength(12);
  expect(actions.every((action) => action.disabled)).toBe(true);
  expect(button("Add line").disabled).toBe(true);
});

it("R9: the demo's own rule blocks submitting an empty list", async () => {
  await renderFormListDemo();
  for (const _ of [1, 2, 3]) {
    await userEvent.click(button("Delete row 1"));
  }
  await userEvent.click(button("Submit example"));
  const field = document.querySelector('[data-form-name="items"]');
  await expect
    .poll(() => field?.querySelector('[data-slot="field-error"]')?.textContent)
    .toBe("Add at least one line.");
  expect(readPanel("Last submitted payload")).toBeNull();
});
