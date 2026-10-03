import { createInstance } from "i18next";
import type { BackendModule, ResourceKey } from "i18next";

import enCommon from "#/locales/en/common.json";
import { localeSchema } from "@tenon/contracts";

// Each language × namespace file other than English `common` becomes its own chunk. English
// `common` is a bundled resource the backend never reads; excluding it keeps the build free of
// INEFFECTIVE_DYNAMIC_IMPORT, which then signals a locale file imported into the main bundle.
const LOCALE_FILES = import.meta.glob<{ default: ResourceKey }>([
  "/src/locales/*/*.json",
  "!/src/locales/en/common.json",
]);

// Directories use lowercase language codes, such as `zh-cn` for `zh-CN`.
const lazyLocales: BackendModule = {
  type: "backend",
  init() {},
  read(language, namespace, callback) {
    const load = LOCALE_FILES[`/src/locales/${language.toLowerCase()}/${namespace}.json`];
    if (!load) {
      callback(new Error(`Missing locale file ${language}/${namespace}`), false);
      return;
    }
    load().then(
      (file) => callback(null, file.default),
      // `true` marks the failure retryable, so i18next asks again on a later load instead of
      // treating it as permanent. Chromium still fails that import until the page reloads.
      (error: unknown) =>
        callback(new Error(`Cannot load ${language}/${namespace}`, { cause: error }), true),
    );
  },
};

export function createI18n() {
  const i18n = createInstance();
  // Only English `common` is bundled, so init completes synchronously: both server and hydration
  // begin in English, and the backend loads every other file when a route or language needs it.
  void i18n.use(lazyLocales).init({
    initAsync: false,
    lng: "en",
    fallbackLng: "en",
    supportedLngs: localeSchema.options,
    ns: ["common"],
    defaultNS: "common",
    partialBundledLanguages: true,
    resources: { en: { common: enCommon } },
    // Report a failed file at once rather than after five delayed retries.
    maxRetries: 0,
    interpolation: { escapeValue: false },
    returnEmptyString: false,
  });
  return i18n;
}
