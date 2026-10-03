import type { i18n } from "i18next";

import { localeSchema } from "@tenon/contracts";
import type { Locale } from "@tenon/contracts";

const LOCALE_STORAGE_KEY = "tenon.locale";

export function readBrowserLocale() {
  try {
    return localeSchema.safeParse(localStorage.getItem(LOCALE_STORAGE_KEY)).data;
  } catch {
    // Browser storage can be blocked; the current page and account preference still work.
    return undefined;
  }
}

export async function applyLocale(i18n: i18n, locale: Locale) {
  await i18n.changeLanguage(locale);
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Remembering the language is optional; it must not turn a saved preference into a failure.
  }
}
