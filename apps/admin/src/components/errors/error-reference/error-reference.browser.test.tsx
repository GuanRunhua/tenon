import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { ErrorReference } from "./error-reference.tsx";

it("takes the description colour inside a TenonAlert description and stays muted elsewhere", async () => {
  const error = new TenonRemoteException({
    ...TENON_ERRORS.INTERNAL_SERVER_ERROR,
    requestId: "request-id",
  });
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <TenonConfigProvider config={{}}>
        <TenonAlert
          status="error"
          title="Conflict"
          description={
            <span data-testid="in-alert">
              <ErrorReference error={error} />
            </span>
          }
        />
        <span data-testid="outside">
          <ErrorReference error={error} />
        </span>
        <span
          data-probe="description"
          style={{ color: "var(--status-error-standard-description)" }}
        />
        <span data-probe="muted" style={{ color: "var(--muted-foreground)" }} />
      </TenonConfigProvider>
    </I18nextProvider>,
  );
  const color = (selector: string) =>
    getComputedStyle(screen.container.querySelector(selector) ?? document.body).color;
  expect(color('[data-testid="in-alert"] .select-all')).toBe(color('[data-probe="description"]'));
  expect(color('[data-testid="outside"] .select-all')).toBe(color('[data-probe="muted"]'));
  expect(color('[data-probe="description"]')).not.toBe(color('[data-probe="muted"]'));
});
