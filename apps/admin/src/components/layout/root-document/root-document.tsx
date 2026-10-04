import { HeadContent, ScriptOnce, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { createAppearanceBootstrapScript } from "#/lib/utils/appearance-bootstrap.util.ts";

type RootDocumentProps = { children: ReactNode };

export function RootDocument({ children }: RootDocumentProps) {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n, i18n.language]);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Fallback for pages without their own title; the prerendered SPA shell renders it in
            English. It mounts once and only changes its text, so a page's DocumentTitle, mounted
            later, stays first. A title from a route `head` would be remounted by HeadContent on
            navigation and language changes, and the first <title> in the document is the one
            browsers use. */}
        <title>{t("brand.name")}</title>
        <ScriptOnce>{createAppearanceBootstrapScript()}</ScriptOnce>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
