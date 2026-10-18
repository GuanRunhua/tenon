import { enAU, enGB, enUS, zhCN } from "date-fns/locale";
import { useContext, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import type { TenonDateConfig } from "../types/tenon-form-date.types.ts";
import { compileDateFormat } from "../utils/date-format.util.ts";
import { TenonFormConfigContext } from "./use-tenon-form-config.ts";

// Locale follows UI language and supported browser English preferences; zone never chooses order.
export function resolveDateLocale(language: string, preferences: readonly string[]) {
  if (language.toLowerCase().startsWith("zh")) {
    return zhCN;
  }
  for (const preference of preferences) {
    const candidate = preference.toLowerCase();
    if (candidate === "en-au") {
      return enAU;
    }
    if (candidate === "en-gb") {
      return enGB;
    }
    if (candidate === "en-us") {
      return enUS;
    }
  }
  return enUS;
}

// Browser metadata is resolved after mounting, never captured from the server's process zone.
export function useTenonDateConfig(
  settings: TenonDateConfig,
  valueType: "date" | "string" = "date",
) {
  const inherited = useContext(TenonFormConfigContext).date;
  const { i18n } = useTranslation();
  const browser = useSyncExternalStore(
    subscribeBrowserLanguage,
    valueType === "date" ? getBrowserDateSettings : getBrowserLanguages,
    () => (valueType === "date" ? "UTC\nen-US" : "en-US"),
  );
  const preferences = browser.split("\n");
  const browserTimeZone = valueType === "date" ? preferences.shift() : undefined;
  const locale = resolveDateLocale(i18n.resolvedLanguage ?? i18n.language, preferences);
  const timeZone =
    valueType === "date"
      ? (settings.timeZone ?? inherited?.timeZone ?? browserTimeZone ?? "UTC")
      : "UTC";
  let autoFormat = "dd/MM/yyyy";
  if (locale === zhCN) {
    autoFormat = "yyyy-MM-dd";
  } else if (locale === enUS) {
    autoFormat = "MM/dd/yyyy";
  }
  const pattern = settings.format ?? inherited?.format ?? autoFormat;
  // One stable result per setting lets controls depend on it without re-subscribing every render.
  return useMemo(() => {
    try {
      if (valueType === "date") {
        new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
      }
      return {
        timeZone,
        locale,
        pattern,
        compiled: compileDateFormat(pattern, locale),
        issue: undefined,
      };
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
      return { timeZone, locale, pattern, compiled: undefined, issue: "configuration" as const };
    }
  }, [timeZone, locale, pattern, valueType]);
}

// Language changes update browser defaults without storing them as user preferences.
function subscribeBrowserLanguage(onChange: () => void) {
  window.addEventListener("languagechange", onChange);
  return () => window.removeEventListener("languagechange", onChange);
}
// Read client metadata on demand; hydration has its own explicit server snapshot.
function getBrowserDateSettings() {
  return [Intl.DateTimeFormat().resolvedOptions().timeZone, ...navigator.languages].join("\n");
}
// Local strings need language preferences only, never the browser's time-zone resolution.
function getBrowserLanguages() {
  return navigator.languages.join("\n");
}
