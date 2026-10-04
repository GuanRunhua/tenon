import { useTranslation } from "react-i18next";

type DocumentTitleProps = { page: string };

// React inserts a newly mounted title ahead of existing ones, so this one wins over RootDocument's
// fallback while the page is mounted, and it follows language changes; a route `head` reruns only
// on navigation.
export function DocumentTitle({ page }: DocumentTitleProps) {
  const { t } = useTranslation();
  return <title>{t("brand.documentTitle", { page, name: t("brand.name") })}</title>;
}
