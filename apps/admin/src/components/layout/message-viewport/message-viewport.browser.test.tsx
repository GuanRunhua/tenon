import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";

import { MessageViewport } from "./message-viewport.tsx";

it("shows typed messages in their own region, apart from notifications", async () => {
  await render(
    <I18nextProvider i18n={createI18n()}>
      <MessageViewport />
    </I18nextProvider>,
  );
  message.success("Signed out all other devices");
  message.error("Could not sign out");
  const region = page.getByRole("region", { name: "Messages" });
  await expect
    .poll(() =>
      [...region.element().querySelectorAll('[data-slot="message"]')]
        .map((item) => item.textContent)
        .toSorted(),
    )
    .toStrictEqual(["Could not sign out", "Signed out all other devices"]);
  await expect.element(region.getByText("Signed out all other devices")).toBeVisible();
  await expect.element(region.getByText("Could not sign out")).toBeVisible();
});
