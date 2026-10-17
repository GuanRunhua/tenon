import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { ErrorReference } from "./error-reference.tsx";

it("renders selectable server references and translates existing identity after a language change", async () => {
  const i18n = createI18n();
  const error = new TenonRemoteException({
    ...TENON_ERRORS.INTERNAL_SERVER_ERROR,
    requestId: "server-id",
  });
  // Render every error category under the same translation context as the application.
  const render = (failure: Error = error) =>
    renderToStaticMarkup(
      createElement(I18nextProvider, { i18n }, createElement(ErrorReference, { error: failure })),
    );
  // Text content, as a reader or a selection sees it.
  const text = (markup: string) => markup.replaceAll(/<[^>]+>/g, "");
  expect(text(render())).toBe("Error 10007 · Request server-id");
  expect(render()).toContain("select-all");
  // Labels stay on one line with the start of their value; only the request ID may break.
  expect(render()).toContain('<span class="whitespace-nowrap">Error 10007</span>');
  expect(render()).toContain(
    '<span class="whitespace-nowrap">Request <span class="[overflow-wrap:anywhere] whitespace-normal">server-id</span></span>',
  );
  await i18n.changeLanguage("zh-CN");
  expect(text(render())).toBe("错误编号 10007 · 请求编号 server-id");
  expect(render()).toContain('<span class="whitespace-nowrap">请求编号 <span');
  const withoutRequest = render(new TenonRemoteException(TENON_ERRORS.INTERNAL_SERVER_ERROR));
  expect(text(withoutRequest)).toBe("错误编号 10007");
  expect(render(new TenonCommunicationException("network"))).toBe("");
  expect(render(new TypeError("local"))).toBe("");
});
