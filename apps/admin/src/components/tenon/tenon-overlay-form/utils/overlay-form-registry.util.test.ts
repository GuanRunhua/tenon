import { expect, it } from "vite-plus/test";

import { findOverlayForm, registerOverlayForm } from "./overlay-form-registry.util.ts";

// The registration of a registered stand-in form, failing when it is missing.
function registration(form: { store: object }) {
  const found = findOverlayForm(form);
  if (!found) {
    throw new Error("Registration missing");
  }
  return found;
}

it("keeps a form's kind and onSubmit presence for its whole interaction", () => {
  const form = { store: {} };
  registerOverlayForm(form, "dialog", true);
  const first = registration(form);
  // Every later render registers the same facts again and keeps the first registration.
  registerOverlayForm(form, "dialog", true);
  expect(registration(form)).toBe(first);
  expect(first.kind).toBe("dialog");
  expect(first.hasSubmit).toBe(true);
  expect(() => registerOverlayForm({ store: form.store }, "drawer", true)).toThrow(
    "keeps its kind and its onSubmit",
  );
  expect(() => registerOverlayForm({ store: form.store }, "dialog", false)).toThrow(
    "keeps its kind and its onSubmit",
  );
  expect(findOverlayForm({ store: {} })).toBeUndefined();
});

it("reads each native attempt's outcome once and forgets every outcome on clear", () => {
  const form = { store: {} };
  registerOverlayForm(form, "drawer", false);
  const { outcomes } = registration(form);
  outcomes.record(1, "completed");
  outcomes.record(2, "escaped");
  expect(outcomes.take(2)).toBe("escaped");
  expect(outcomes.take(2)).toBeUndefined();
  outcomes.clear();
  expect(outcomes.take(1)).toBeUndefined();
});
