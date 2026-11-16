import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { Button } from "#/components/ui/button.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { FormMessage } from "./form-message.tsx";

function mount(children: ReactNode) {
  return render(<I18nextProvider i18n={createI18n()}>{children}</I18nextProvider>);
}

it("titles a remote error with its message and describes it with the error reference", async () => {
  const screen = await mount(
    <FormMessage
      tone="error"
      error={new TenonRemoteException({ ...TENON_ERRORS.INTERNAL_SERVER_ERROR, requestId: "r-1" })}
    />,
  );
  const alert = screen.container.querySelector<HTMLElement>(
    '[aria-live="polite"] > [data-slot="alert"]',
  );
  expect(alert?.dataset.status).toBe("error");
  expect(alert?.querySelector('[data-slot="alert-title"]')?.textContent).toBe(
    "Something went wrong. Please try again.",
  );
  expect(alert?.querySelector('[data-slot="alert-description"]')?.textContent).toBe(
    "Error 10007 · Request r-1",
  );
  expect(alert?.querySelectorAll("button")).toHaveLength(0);
});

it("offers an outline Reload page for an unconfirmed write, a caller's recovery instead, or none", async () => {
  const error = new TenonCommunicationException("network");
  const screen = await mount(
    <>
      <div data-testid="default">
        <FormMessage tone="warning" error={error} message="Not confirmed" />
      </div>
      <div data-testid="custom">
        <FormMessage
          tone="warning"
          error={error}
          message="Not confirmed"
          recovery={<Button type="button">Check again</Button>}
        />
      </div>
      <div data-testid="none">
        <FormMessage tone="warning" error={error} message="Not confirmed" recovery={false} />
      </div>
    </>,
  );
  const reload = screen.getByTestId("default").getByRole("button", { name: "Reload page" });
  await expect.element(reload).toHaveAttribute("data-slot", "button");
  // Outline, not link: the button draws its border; small, as every notice action is.
  expect(getComputedStyle(reload.element()).borderTopColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(reload.element().getBoundingClientRect().height).toBe(28);
  // A communication failure has no reference, so the notice has no description.
  expect(
    screen.getByTestId("default").element().querySelector('[data-slot="alert-description"]'),
  ).toBeNull();
  await expect
    .element(screen.getByTestId("custom").getByRole("button", { name: "Check again" }))
    .toBeVisible();
  expect(screen.getByTestId("custom").getByRole("button").elements()).toHaveLength(1);
  const none = screen.getByTestId("none").element();
  expect(none.querySelector('[data-slot="alert-title"]')?.textContent).toBe("Not confirmed");
  expect(none.querySelector('[data-slot="alert-title"]')?.nextElementSibling).toBeNull();
});
