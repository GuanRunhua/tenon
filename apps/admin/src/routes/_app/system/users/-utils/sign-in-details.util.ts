import type { ParseKeys } from "i18next";

// Clipboard text uses the literal password, while its visible card can group characters for reading.
export function formatSignInDetails(
  details: { url: string; email: string; password: string },
  translate: (key: ParseKeys<"common">) => string,
) {
  return [
    translate("credentials.urlPrefix") + details.url,
    translate("credentials.emailPrefix") + details.email,
    translate("credentials.passwordPrefix") + details.password,
    translate("credentials.setupNote"),
  ].join("\n");
}
