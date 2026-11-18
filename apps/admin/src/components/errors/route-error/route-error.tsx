import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link, useMatch, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { useParentPage } from "#/components/layout/app-layout/hooks/use-breadcrumb-crumbs.ts";
import { ContentBreadcrumb } from "#/components/layout/content-breadcrumb/content-breadcrumb.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { TenonResult } from "#/components/tenon/tenon-result/tenon-result.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import {
  TENON_ERRORS,
  TenonForbiddenException,
  TenonCommunicationException,
  TenonNotFoundException,
  TenonRemoteException,
} from "@tenon/exceptions";

// Renders inside a layout's `main`, so a page failure keeps the app layout around it. It pads itself
// as a page does; the page variables exist only inside the app frame, so elsewhere it adds none.
// Like a page, it shows the content-area breadcrumb above the error.
export function RouteError(props: ErrorComponentProps) {
  return (
    <div className="px-(--page-inline-gutter) pt-(--page-gutter) pb-(--page-bottom-gap)">
      <ContentBreadcrumb />
      <RouteErrorContent {...props} />
    </div>
  );
}

// Denials and missing items replace the page with their outcome. Reads can retry in place; local
// rendering or chunk failures recover through a full reload. A cancelled read stays quiet but still
// needs a way back to the page.
function RouteErrorContent({ error }: ErrorComponentProps) {
  const { t } = useTranslation(["common"]);
  const router = useRouter();
  if (
    (error instanceof TenonForbiddenException || error instanceof TenonRemoteException) &&
    error.code === TENON_ERRORS.FORBIDDEN.code
  ) {
    return (
      <>
        <DocumentTitle page={t("access.title")} />
        <TenonResult
          status="403"
          description={
            <>
              {t("access.description")}
              <ErrorReference error={error} />
            </>
          }
          actions={
            <Button type="button" variant="outline" nativeButton={false} render={<Link to="/" />}>
              {t("access.home")}
            </Button>
          }
        />
      </>
    );
  }
  if (
    (error instanceof TenonNotFoundException || error instanceof TenonRemoteException) &&
    error.code === TENON_ERRORS.NOT_FOUND.code
  ) {
    return <ItemNotFound error={error} />;
  }
  const message = getErrorMessage(error, t);
  const canRetry =
    error instanceof TenonRemoteException || error instanceof TenonCommunicationException;
  const action = (
    <Button
      type="button"
      onClick={() => (canRetry ? void router.invalidate() : window.location.reload())}
    >
      {t(canRetry ? "navigation.retry" : "navigation.reload")}
    </Button>
  );
  if (!message) {
    return <div className="space-y-4">{action}</div>;
  }
  // The preset "Something went wrong" title would repeat the generic message.
  return (
    <>
      <DocumentTitle page={t("result.pageLoadFailed")} />
      <TenonResult
        status="error"
        title={t("result.pageLoadFailed")}
        description={
          <span role="alert">
            {message}
            <ErrorReference error={error} />
          </span>
        }
        actions={action}
      />
    </>
  );
}

// The parent page comes from the signed-in layout's menu, so only a failure under that layout looks
// for one.
function ItemNotFound({ error }: { error: unknown }) {
  const isInApp = useMatch({ from: "/_app", shouldThrow: false, select: () => true }) ?? false;
  return isInApp ? <AppItemNotFound error={error} /> : <ItemNotFoundResult error={error} />;
}

function AppItemNotFound({ error }: { error: unknown }) {
  return <ItemNotFoundResult error={error} parent={useParentPage()} />;
}

// A missing item: the way back is the page the breadcrumb links above it, or Home without one.
function ItemNotFoundResult({
  error,
  parent,
}: {
  error: unknown;
  parent?: ReturnType<typeof useParentPage>;
}) {
  const { t } = useTranslation(["common"]);
  return (
    <>
      <DocumentTitle page={t("itemNotFound.title")} />
      <TenonResult
        status="404"
        title={t("itemNotFound.title")}
        description={
          <>
            {t("itemNotFound.description")}
            <ErrorReference error={error} />
          </>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            nativeButton={false}
            render={<Link to={parent?.pathname ?? "/"} />}
          >
            {parent ? t("itemNotFound.back", { page: t(parent.title) }) : t("access.home")}
          </Button>
        }
      />
    </>
  );
}
