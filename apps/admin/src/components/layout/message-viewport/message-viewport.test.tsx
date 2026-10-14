// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";

import { MessageViewport } from "./message-viewport.tsx";

it("shows typed messages in their own top-centre region, apart from notifications", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <I18nextProvider i18n={createI18n()}>
        <MessageViewport />
      </I18nextProvider>,
    ),
  );
  await act(async () => {
    message.success("Signed out all other devices");
    message.error("Could not sign out");
  });
  const region = document.querySelector('[aria-label="Messages"]');
  expect(region?.className).toContain("top-3");
  const items = [...(region?.querySelectorAll('[data-slot="message"]') ?? [])];
  expect(items.map((item) => item.textContent)).toStrictEqual(
    expect.arrayContaining(["Signed out all other devices", "Could not sign out"]),
  );
  const success = items.find((item) => item.textContent === "Signed out all other devices");
  expect(success?.querySelector("svg")?.getAttribute("class")).toContain("text-success");
  await act(async () => root.unmount());
  container.remove();
});
