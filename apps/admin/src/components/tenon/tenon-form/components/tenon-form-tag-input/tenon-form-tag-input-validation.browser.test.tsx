import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import {
  button,
  DEFAULTS,
  deferred,
  form,
  input,
  mount,
  press,
  resetHarness,
  stopRecording,
  submissions,
  type,
} from "#test/tag-input-form.tsx";

import type { TagCondition } from "../../types/tenon-form-tag.types.ts";

// The field's native form; scripts submit it while focus stays in the field, since a press on Save
// would first leave the field and retire its draft.
function nativeForm() {
  const element = page.getByRole("button", { name: "Save", exact: true }).element().closest("form");
  if (!element) {
    throw new Error("Missing form");
  }
  return element;
}
function bodyText() {
  return document.body.textContent ?? "";
}

beforeEach(() => {
  resetHarness();
});
afterEach(() => {
  stopRecording();
});

it.each(["readOnly", "disabled", "hidden"] as const)(
  "retires draft on %s while registered strict rules keep blocking",
  async (mode) => {
    await mount({ allow: [], defaults: { ...DEFAULTS, tags: ["React", "React", " "] } });
    await type("Draft");
    await mount({ allow: [], mode, defaults: { ...DEFAULTS, tags: ["React", "React", " "] } });
    await form().handleSubmit();
    expect(submissions).toHaveLength(0);
    expect(Object.values(form().fieldInfo).filter((entry) => entry?.instance)).toHaveLength(1);
    await expect.poll(bodyText).toContain("Remove duplicate tags before submitting");
    expect(page.getByRole("button", { name: /^Remove/ }).elements()).toHaveLength(0);
    await mount({ mode });
    const rendered = page.getByRole("textbox", { name: "Skills", disabled: true }).query();
    expect({
      hasInput: input.query() !== null,
      isDisabled: rendered !== null,
    }).toStrictEqual({ hasInput: mode === "disabled", isDisabled: mode === "disabled" });
    await mount();
    await expect.element(input).toHaveValue("");
  },
);
it("keeps tone independent from permission, preserves business failures and clears only owned errors", async () => {
  await mount({
    defaults: { ...DEFAULTS, tags: ["React", "React"] },
    sync: () => "Business failure",
  });
  await form().handleSubmit();
  expect(submissions).toHaveLength(0);
  await expect.poll(bodyText).toContain("Business failure");
  await mount({ tone: "none", allow: [], sync: () => "Business failure" });
  await expect.poll(bodyText).toContain("Remove duplicate");
  await mount({
    allow: ["duplicate", "empty_string"],
    tone: "error",
    sync: () => "Business failure",
  });
  await expect.poll(bodyText).not.toContain("Remove duplicate tags before submitting");
  expect(bodyText()).toContain("Business failure");
  await form().handleSubmit();
  expect(submissions).toHaveLength(0);
});
it("blocks semantic and direct active drafts and clears the intrinsic failure on correction", async () => {
  await mount();
  await type("Draft");
  nativeForm().requestSubmit();
  await expect.poll(bodyText).toContain("Confirm or clear");
  expect(submissions).toHaveLength(0);
  await form().handleSubmit();
  expect(submissions).toHaveLength(0);
  await press("Enter");
  await form().handleSubmit();
  expect(submissions).toHaveLength(1);
  await expect.poll(bodyText).not.toContain("Confirm or clear");
});
it("rechecks allowance and draft during later form-level async validation", async () => {
  const gate = deferred();
  const entered = vi.fn<() => Promise<unknown>>(() => gate.promise);
  await mount({ defaults: { ...DEFAULTS, tags: ["React", "React"] }, formAsync: entered });
  let pending = form().handleSubmit();
  await expect.poll(() => entered).toHaveBeenCalled();
  await mount({ allow: [], formAsync: () => gate.promise });
  gate.resolve();
  await pending;
  expect(submissions).toHaveLength(0);
  const gate2 = deferred();
  const entered2 = vi.fn<() => Promise<unknown>>(() => gate2.promise);
  form().setFieldValue("tags", ["Valid"]);
  await mount({ formAsync: entered2 });
  pending = form().handleSubmit();
  await expect.poll(() => entered2).toHaveBeenCalled();
  await type("Late draft");
  gate2.resolve();
  await pending;
  expect(submissions).toHaveLength(0);
});
it("publishes canonical restrictions synchronously and permits relaxation before async settlement", async () => {
  const gate = deferred();
  const entered = vi.fn<() => Promise<unknown>>(() => gate.promise);
  await mount({ allow: [], formAsync: entered });
  const pending = form().handleSubmit();
  await expect.poll(() => entered).toHaveBeenCalled();
  form().setFieldValue("tags", ["React", "React"]);
  expect(form().getFieldMeta("tags")?.errorMap.onSubmit).toBeDefined();
  await mount({ formAsync: () => gate.promise });
  gate.resolve();
  await pending;
  expect(submissions).toHaveLength(1);
});
it("retains a form-async business replacement after policy relaxation", async () => {
  const gate = deferred();
  const entered = vi.fn<() => Promise<unknown>>(() => gate.promise);
  await mount({ formAsync: entered });
  const pending = form().handleSubmit();
  await expect.poll(() => entered).toHaveBeenCalled();
  form().setFieldValue("tags", ["React", "React"]);
  await mount({ allow: [], formAsync: () => gate.promise });
  gate.resolve({ fields: { tags: "Remote business failure" } });
  await pending;
  await mount();
  await expect.poll(bodyText).toContain("Remote business failure");
  expect(bodyText()).not.toContain("Remove duplicate tags before submitting");
  expect(submissions).toHaveLength(0);
});
it("keeps caller asyncAlways/schema failures and readonly-container writes under the actual generic member", async () => {
  await mount({ async: async () => "Async business failure", schema: true });
  await form().handleSubmit();
  expect(submissions).toHaveLength(0);
  await expect.poll(bodyText).toContain("Async business failure");
  await mount({ name: "readonlyTags" });
  await type("Fresh");
  await press("Enter");
  expect(form().state.values.readonlyTags).toStrictEqual(["Readonly", "Fresh"]);
});
it("keeps default Clear absent, surfaces hidden semantic failure and retains newer business ownership", async () => {
  await mount({ defaults: { ...DEFAULTS, tags: ["React", "React"] }, allow: [], mode: "hidden" });
  nativeForm().requestSubmit();
  // The form summary names the hidden field; it is a data-slot region without a role.
  await expect
    .poll(() => document.querySelector('[data-slot="form-summary"]')?.textContent)
    .toContain("Skills");
  expect(submissions).toHaveLength(0);
  form().setFieldMeta("tags", (previous) => ({
    ...previous,
    errorMap: { ...previous.errorMap, onSubmit: ["New business failure"] },
  }));
  await mount();
  await expect.poll(bodyText).toContain("New business failure");
  await expect.element(button("Clear tags")).not.toBeInTheDocument();
});
const permissionCases = [
  { allow: ["duplicate"], values: ["React", "React"], valid: true },
  { allow: ["empty_string"], values: ["React", "React"], valid: false },
  { allow: ["duplicate"], values: [" "], valid: false },
  { allow: ["empty_string"], values: [" "], valid: true },
] satisfies { allow: TagCondition[]; values: string[]; valid: boolean }[];
it("covers each structural permission case", () => {
  expect(permissionCases).toHaveLength(4);
});
it.each(permissionCases)(
  "enforces only omitted structural permissions: $allow / $values",
  async ({ allow, values, valid }) => {
    await mount({ allow, defaults: { ...DEFAULTS, tags: values }, tone: "error" });
    await form().handleSubmit();
    expect(submissions).toHaveLength(valid ? 1 : 0);
  },
);
it("preserves native caller asyncAlways precedence while the generated guard retains sync failures", async () => {
  await mount({ sync: () => "Sync business failure" });
  await form().handleSubmit();
  expect(submissions).toHaveLength(0);
  await expect.poll(bodyText).toContain("Sync business failure");
  await mount({ sync: () => "Sync business failure", async: async () => undefined });
  await form().handleSubmit();
  expect(submissions).toHaveLength(1);
  await mount({ async: async () => "Async business failure" });
  await form().handleSubmit();
  expect(submissions).toHaveLength(1);
  await expect.poll(bodyText).toContain("Async business failure");
});
it("recovers a still-registered hidden field under default native async timing", async () => {
  await mount({
    defaults: { ...DEFAULTS, tags: ["React", "React", " "] },
    mode: "hidden",
    allow: [],
    asyncAlways: false,
  });
  await form().handleSubmit();
  expect(submissions).toHaveLength(0);
  form().setFieldValue("tags", ["React", "TypeScript"]);
  await form().handleSubmit();
  expect(submissions).toHaveLength(1);
});
it("retires a late exact owned result while keeping a newer business slot", async () => {
  await mount({ allow: [], defaults: { ...DEFAULTS, tags: ["React", "React"] } });
  await form().handleSubmit();
  await expect.poll(bodyText).toContain("Remove duplicate tags before submitting");
  const retired = form().getFieldMeta("tags")?.errorMap.onSubmit;
  await mount();
  form().setFieldMeta("tags", (previous) => ({
    ...previous,
    errorMap: { ...previous.errorMap, onSubmit: retired },
  }));
  await expect.poll(bodyText).not.toContain("Remove duplicate tags before submitting");
  form().setFieldMeta("tags", (previous) => ({
    ...previous,
    errorMap: { ...previous.errorMap, onSubmit: "Newer business error" },
  }));
  await mount({ tone: "none" });
  await expect.poll(bodyText).toContain("Newer business error");
});
