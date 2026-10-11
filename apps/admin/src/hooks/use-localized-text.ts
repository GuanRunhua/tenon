import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { localeSchema } from "@tenon/contracts/schemas";
import type { LocalizedText } from "@tenon/contracts/schemas";

// Resolve literal business text through this router's language order, without another resource store.
export function useLocalizedText() {
  const { i18n } = useTranslation("common");
  const { languages } = i18n;
  return useCallback(
    (text: LocalizedText) => {
      for (const language of languages) {
        const locale = localeSchema.safeParse(language);
        const value = locale.success ? text[locale.data] : undefined;
        if (value !== undefined) {
          return value;
        }
      }
      return text.en;
    },
    [languages],
  );
}
