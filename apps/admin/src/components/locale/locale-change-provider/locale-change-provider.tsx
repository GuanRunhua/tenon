import type { ReactNode } from "react";

import { LocaleChangeContext, useCreateLocaleChange } from "#/hooks/use-locale-change.ts";

export function LocaleChangeProvider({ children }: { children: ReactNode }) {
  const value = useCreateLocaleChange();
  return <LocaleChangeContext.Provider value={value}>{children}</LocaleChangeContext.Provider>;
}
