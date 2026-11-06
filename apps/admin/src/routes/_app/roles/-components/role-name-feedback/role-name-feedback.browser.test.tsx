import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { RoleNameFeedback } from "./role-name-feedback.tsx";

it("updates retained create/update/delete/restore nodes and preserves literal business syntax", async () => {
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  await i18n.loadLanguages("zh-CN");
  const literal = "{{name}} $t(other) <strong>Editor</strong>";
  const name = { en: literal, "zh-CN": "{{名字}} $t(other) <strong>编辑</strong>" };
  const kinds = ["create", "update", "delete", "restore"] as const;
  expect(kinds).toHaveLength(4);
  // Capture the feedback nodes once, as the acknowledged actions/toast store does.
  const messages = kinds.map((kind) => (
    <p key={kind}>
      <RoleNameFeedback kind={kind} name={name} />
    </p>
  ));
  const screen = await render(<I18nextProvider i18n={i18n}>{messages}</I18nextProvider>);
  const paragraphs = page.getByRole("paragraph");
  await expect
    .poll(() => paragraphs.elements().map((node) => node.textContent))
    .toStrictEqual([
      `Created role ${literal}`,
      `Updated role ${literal}`,
      `Deleted role ${literal}`,
      `Restored role ${literal}`,
    ]);
  await i18n.changeLanguage("zh-CN");
  for (const paragraph of paragraphs.elements()) {
    await expect.element(paragraph).toMatchTextContent(name["zh-CN"]);
  }
  // Literal markup has no interactive or accessible selector.
  expect(screen.container.querySelector("strong")).toBeNull();
});
