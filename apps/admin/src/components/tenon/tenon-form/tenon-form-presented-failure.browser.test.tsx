import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { useTenonFormFeedback } from "./hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "./hooks/use-tenon-form.ts";
import { TenonForm } from "./tenon-form.tsx";

const i18n = createI18n();
let failure: unknown;

// A page that presents its form-level failures above the form, as the guest pages do.
function PagePresentingHarness() {
  const form = useTenonForm({
    defaultValues: { name: "Sam" },
    onSubmit: () => {
      throw failure;
    },
  });
  const { formErrors } = useTenonFormFeedback(form);
  return (
    <>
      <output aria-label="Page message">{formErrors.length > 0 ? "Page failure" : ""}</output>
      <TenonForm form={form} isPresentedFailure={() => true}>
        <form.Input name="name" label="Name" />
        <button type="submit">Save</button>
      </TenonForm>
    </>
  );
}

function Providers({ children }: { children: ReactNode }) {
  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
function summary() {
  const element = document.querySelector('[data-slot="form-summary"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error("Summary missing");
  }
  return element;
}

it("leaves form-level failures the page presents out of the summary, and field issues on their fields", async () => {
  failure = new TenonCommunicationException("network");
  await render(<PagePresentingHarness />, { wrapper: Providers });
  const save = page.getByRole("button", { name: "Save" });
  await userEvent.click(save);
  await expect
    .element(page.getByRole("status", { name: "Page message" }))
    .toHaveTextContent("Page failure");
  expect(summary()).toHaveTextContent("");
  failure = new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [{ path: ["name"], code: "MIN_LENGTH", params: { min: 1 } }] },
  });
  await userEvent.click(save);
  await expect
    .element(page.getByRole("textbox", { name: /^Name/ }))
    .toHaveAttribute("aria-invalid", "true");
  expect(summary()).toHaveTextContent("");
});
