import { useTranslation } from "react-i18next";

import { PageHeader } from "#/components/layout/page-header/page-header.tsx";

// Renders inside a layout's `main`; in the signed-in app layout, unknown addresses land here through
// the `_app/$` route.
export function PageNotFound() {
  const { t } = useTranslation();
  return <PageHeader title={t("navigation.notFound")} />;
}
