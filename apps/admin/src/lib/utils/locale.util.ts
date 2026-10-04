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

// Loads every namespace in use for a language without switching to it. Unlike `loadLanguages`,
// `reloadResources` does not preload the language for every namespace loaded later, and it reads
// again a file that failed before, which the backend marks retryable. Only missing files are read,
// so layouts can call this on every navigation and bundled English `common` never reaches the
// backend. `reloadResources` resolves even when a file fails, so check the store.
export async function loadLocale(i18n: i18n, locale: Locale) {
  const findMissing = () =>
    [i18n.options.ns ?? []]
      .flat()
      .filter((namespace) => !i18n.hasResourceBundle(locale, namespace));
  const toLoad = findMissing();
  if (toLoad.length > 0) {
    await i18n.reloadResources([locale], toLoad);
  }
  const missing = findMissing();
  if (missing.length > 0) {
    throw new Error(`Missing ${locale} translations: ${missing.join(", ")}`);
  }
}

// Interactive choices can outlive their account; layouts omit the guard and keep their existing lifecycle.
export async function applyLocale(i18n: i18n, locale: Locale, isCurrentOperation?: () => boolean) {
  // i18next switches even when a file fails, mixing languages, so load first.
  await loadLocale(i18n, locale);
  if (isCurrentOperation?.() === false) {
    return;
  }
  await i18n.changeLanguage(locale);
  if (isCurrentOperation?.() === false) {
    return;
  }
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Remembering the language is optional; it must not turn a saved preference into a failure.
  }
}
