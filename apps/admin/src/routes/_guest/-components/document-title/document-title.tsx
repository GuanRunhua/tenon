import { useTranslation } from "react-i18next";

type DocumentTitleProps = { page: string };

// React hoists this title into the head ahead of the root route's fallback, so it wins while the
// page is mounted and follows language changes; a route `head` reruns only on navigation.
export function DocumentTitle({ page }: DocumentTitleProps) {
  const { t } = useTranslation();
  return <title>{t("brand.documentTitle", { page, name: t("brand.name") })}</title>;
}
