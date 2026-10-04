import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { AppearanceFeedbackMessage } from "./appearance-feedback-message.tsx";

it("keeps toast descriptions phrasing-only and translations live, with actions outside the description", async () => {
  const i18n = createI18n();
  const failure = {
    kind: "unconfirmed" as const,
    error: new TenonCommunicationException("network"),
  };
  const render = () =>
    renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <AppearanceFeedbackMessage failure={failure} />
      </I18nextProvider>,
    );
  expect(render()).toContain("We could not confirm the result");
  expect(render()).not.toMatch(/<(?:div|p|button)\b/);
  expect(render()).not.toContain("Reload page");
  await i18n.changeLanguage("zh-CN");
  expect(render()).toContain(i18n.t("errors.writeUnconfirmed"));
  const remote = new TenonRemoteException({
    ...TENON_ERRORS.FORBIDDEN,
    requestId: "appearance-denied",
  });
  const denied = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <AppearanceFeedbackMessage failure={{ kind: "rejected", error: remote }} />
    </I18nextProvider>,
  );
  expect(denied).toContain("10002");
  expect(denied).toContain("appearance-denied");
  expect(denied).not.toMatch(/<(?:div|p|button)\b/);
});
