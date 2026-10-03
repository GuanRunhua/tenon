import { useTranslation } from "react-i18next";

export function PageNotFound() {
  const { t } = useTranslation();
  return <main className="p-6">{t("navigation.notFound")}</main>;
}
