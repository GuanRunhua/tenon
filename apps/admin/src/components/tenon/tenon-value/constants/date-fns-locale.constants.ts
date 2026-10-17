import type { Locale as DateFnsLocale } from "date-fns";
import { enUS, zhCN } from "date-fns/locale";

import type { Locale } from "@tenon/contracts/schemas";

export const DATE_FNS_LOCALES = {
  en: enUS,
  "zh-CN": zhCN,
} satisfies Record<Locale, DateFnsLocale>;
