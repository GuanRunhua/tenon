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
  expect(render()).toContain("Error 10007");
  expect(render()).toContain("Request server-id");
  expect(render()).toContain("select-all");
  await i18n.changeLanguage("zh-CN");
  expect(render()).toContain("错误编号 10007");
  expect(render()).toContain("请求编号 server-id");
  const withoutRequest = render(new TenonRemoteException(TENON_ERRORS.INTERNAL_SERVER_ERROR));
  expect(withoutRequest).toContain("错误编号 10007");
  expect(withoutRequest).not.toContain("请求编号");
  expect(withoutRequest).not.toContain(" · ");
  expect(render(new TenonCommunicationException("network"))).toBe("");
  expect(render(new TypeError("local"))).toBe("");
});
