import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { mouse } from "#test/pointer.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { ErrorReference } from "./error-reference.tsx";

const ERROR = new TenonRemoteException({
  ...TENON_ERRORS.INTERNAL_SERVER_ERROR,
  requestId: "request-id",
});

it("takes the description colour inside a TenonAlert description and stays muted elsewhere", async () => {
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <TenonConfigProvider config={{}}>
        <TenonAlert
          status="error"
          title="Conflict"
          description={
            <span data-testid="in-alert">
              <ErrorReference error={ERROR} />
            </span>
          }
        />
        <span data-testid="outside">
          <ErrorReference error={ERROR} />
        </span>
        <span data-testid="description-colour" style={{ color: "var(--tn-error-fg-muted)" }} />
        <span data-testid="muted-colour" style={{ color: "var(--muted-foreground)" }} />
      </TenonConfigProvider>
    </I18nextProvider>,
  );
  const inAlert = screen.getByTestId("in-alert").getByText("Error 10007", { exact: true });
  const outside = screen.getByTestId("outside").getByText("Error 10007", { exact: true });
  const description = getComputedStyle(screen.getByTestId("description-colour").element()).color;
  const muted = getComputedStyle(screen.getByTestId("muted-colour").element()).color;
  expect(getComputedStyle(inAlert.element()).color).toBe(description);
  expect(getComputedStyle(outside.element()).color).toBe(muted);
  expect(description).not.toBe(muted);
});

it("selects just the dragged portion of the error reference", async () => {
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <ErrorReference error={ERROR} />
    </I18nextProvider>,
  );
  const label = screen.getByText("Error 10007", { exact: true });
  await expect.element(label).toBeVisible();
  const text = label.element().firstChild;
  if (!(text instanceof Text)) {
    throw new Error("Expected error code text");
  }
  // Read the digit bounds so the drag works with the browser's font and scale.
  const digits = document.createRange();
  digits.setStart(text, "Error ".length);
  digits.setEnd(text, text.length);
  const box = digits.getBoundingClientRect();
  const y = box.top + box.height / 2;
  await mouse("mousePressed", box.left + 1, y);
  await mouse("mouseMoved", box.left + box.width / 2, y);
  await mouse("mouseMoved", box.right - 1, y);
  await mouse("mouseReleased", box.right - 1, y);
  expect(getSelection()?.toString()).toBe("10007");
});
