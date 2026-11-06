import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { getTenonFieldFeedback } from "./form-feedback.util.ts";

const i18n = createI18n();

it("renders authored local strings and translates remote diagnostics independently", () => {
  const remote = new TenonRemoteException({ ...TENON_ERRORS.PASSWORD_REUSED });
  expect(
    getTenonFieldFeedback({ onBlur: "Authored rule", onServer: [remote] }, i18n.t),
  ).toStrictEqual(["Authored rule", i18n.t("errors.passwordReused")]);
  expect(
    getTenonFieldFeedback(
      { onServer: new TenonRemoteException({ ...TENON_ERRORS.EMAIL_TAKEN }) },
      i18n.t,
    ),
  ).toStrictEqual([i18n.t("errors.emailTaken")]);
  expect(getTenonFieldFeedback({ onServer: "secret" }, i18n.t)).toStrictEqual([
    i18n.t("validation.invalid"),
  ]);
});
