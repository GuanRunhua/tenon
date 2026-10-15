import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";

// Renders inside a layout's `main`; in the signed-in app layout, unknown addresses land here through
// the `_app/$` route.
export function PageNotFound() {
  const { t } = useTranslation();
  return <PageContainer header={{ title: t("navigation.notFound") }} />;
}
