import type { i18n } from "i18next";

import { localeSchema } from "@tenon/contracts";
import type { Locale } from "@tenon/contracts";

import { isDemoMode } from "./demo-mode.util.ts";
import { readDemoPreferences, writeDemoPreferences } from "./demo-preferences.util.ts";

const LOCALE_STORAGE_KEY = "tenon.locale";

export function readBrowserLocale() {
  if (isDemoMode()) {
    return readDemoPreferences()?.locale;
  }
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

// Switches the page to a language without remembering it.
export async function switchLocale(i18n: i18n, locale: Locale) {
  // i18next switches even when a file fails, mixing languages, so load first.
  await loadLocale(i18n, locale);
  // Layouts call this on every navigation, and i18next announces even an unchanged language, which
  // re-renders every translated component.
  if (i18n.language !== locale) {
    await i18n.changeLanguage(locale);
  }
}

// Switches the page to a language and remembers it for signed-out visits.
export async function switchAndRememberLocale(i18n: i18n, locale: Locale) {
  await switchLocale(i18n, locale);
  if (isDemoMode()) {
    writeDemoPreferences({ locale });
    return;
  }
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Remembering the language is optional; it must not turn a saved preference into a failure.
  }
}
