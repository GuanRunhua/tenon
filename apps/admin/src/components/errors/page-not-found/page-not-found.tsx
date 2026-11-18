import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { ContentBreadcrumb } from "#/components/layout/content-breadcrumb/content-breadcrumb.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { TenonResult } from "#/components/tenon/tenon-result/tenon-result.tsx";
import { Button } from "#/components/ui/button.tsx";

// Renders inside a layout's `main`; in the signed-in app layout, unknown addresses land here through
// the `_app/$` route. Like a route error it pads itself as a page does and shows the content-area
// breadcrumb above the outcome, whose title is the page's heading.
export function PageNotFound() {
  const { t } = useTranslation();
  return (
    <div className="px-(--page-inline-gutter) pt-(--page-gutter) pb-(--page-bottom-gap)">
      <DocumentTitle page={t("navigation.notFound")} />
      <ContentBreadcrumb />
      <TenonResult
        status="404"
        description={t("navigation.notFoundDescription")}
        actions={
          <Button type="button" variant="outline" nativeButton={false} render={<Link to="/" />}>
            {t("access.home")}
          </Button>
        }
      />
    </div>
  );
}
