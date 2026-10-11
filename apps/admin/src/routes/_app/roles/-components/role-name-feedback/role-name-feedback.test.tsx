// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { RoleNameFeedback } from "./role-name-feedback.tsx";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("updates retained create/update/delete/restore nodes and preserves literal business syntax", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  await i18n.loadLanguages("zh-CN");
  const literal = "{{name}} $t(other) <strong>Editor</strong>";
  const name = { en: literal, "zh-CN": "{{名字}} $t(other) <strong>编辑</strong>" };
  // Capture nodes once, as the existing actions/toast store does after acknowledgement.
  const kinds = ["create", "update", "delete", "restore"] as const;
  expect(kinds).toHaveLength(4);
  const messages = kinds.map((kind) => (
    <p key={kind}>
      <RoleNameFeedback kind={kind} name={name} />
    </p>
  ));
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{messages}</I18nextProvider>));
  expect(Array.from(container.querySelectorAll("p"), (node) => node.textContent)).toStrictEqual([
    `Created role ${literal}`,
    `Updated role ${literal}`,
    `Deleted role ${literal}`,
    `Restored role ${literal}`,
  ]);
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  for (const node of container.querySelectorAll("p")) {
    expect(node.textContent).toContain(name["zh-CN"]);
  }
  expect(container.querySelector("strong")).toBeNull();
});
