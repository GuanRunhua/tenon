import { createInstance } from "i18next";

import en from "#/locales/en.json";
import zhCN from "#/locales/zh-cn.json";
import { localeSchema } from "@tenon/contracts";

export function createI18n() {
  const i18n = createInstance();
  // Bundled resources initialize synchronously; both server and hydration begin in English.
  void i18n.init({
    initAsync: false,
    lng: "en",
    fallbackLng: "en",
    supportedLngs: localeSchema.options,
    resources: { en: { translation: en }, "zh-CN": { translation: zhCN } },
    interpolation: { escapeValue: false },
    returnEmptyString: false,
  });
  return i18n;
}
