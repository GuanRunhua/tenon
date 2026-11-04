import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { ContentBreadcrumb } from "#/components/layout/content-breadcrumb/content-breadcrumb.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { TenonResult } from "#/components/tenon/tenon-result/tenon-result.tsx";
import { Button } from "#/components/ui/button.tsx";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

// A synthetic denial, so the 403 state shows its reference as the access page does.
const ACCESS_ERROR = new TenonRemoteException({
  ...TENON_ERRORS.FORBIDDEN,
  requestId: "req_01JAB2E5H8K1M4P7R0T3V6XYZB",
});

// A missing or forbidden record replaces the whole page, as PageNotFound does: the outcome's title
// is the page's h1 and names the document. The sample has no member list, so Back returns to the
// loaded sample.
export function MemberUnavailable({ status }: { status: "404" | "403" }) {
  const { t } = useTranslation(["demo", "common"]);
  const title =
    status === "404" ? t("templatesDemo.detail.missingTitle") : t("common:access.title");
  return (
    <div className="px-(--page-gutter) pt-(--page-gutter) pb-(--page-bottom-gap)">
      <DocumentTitle page={title} />
      <ContentBreadcrumb />
      <TenonResult
        status={status}
        title={title}
        description={
          status === "404" ? (
            t("templatesDemo.detail.missingDescription")
          ) : (
            <>
              {t("common:access.description")}
              <ErrorReference error={ACCESS_ERROR} />
            </>
          )
        }
        actions={
          <Button
            type="button"
            variant="outline"
            nativeButton={false}
            render={<Link to="/demo/templates/detail" />}
          >
            {t("templatesDemo.detail.backToList")}
          </Button>
        }
      />
    </div>
  );
}
