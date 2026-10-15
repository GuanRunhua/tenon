import { RiShieldLine } from "@remixicon/react";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { ContentBreadcrumb } from "#/components/layout/content-breadcrumb/content-breadcrumb.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import {
  TENON_ERRORS,
  TenonForbiddenException,
  TenonCommunicationException,
  TenonRemoteException,
} from "@tenon/exceptions";

// Renders inside a layout's `main`, so a page failure keeps the app layout around it. It pads itself
// as a page does; the page variables exist only inside the app frame, so elsewhere it adds none.
// Like a page, it shows the content-area breadcrumb above the error.
export function RouteError(props: ErrorComponentProps) {
  return (
    <div className="px-(--page-gutter) pt-(--page-gutter) pb-(--page-bottom-gap)">
      <ContentBreadcrumb />
      <RouteErrorContent {...props} />
    </div>
  );
}

// Reads can retry in place; local rendering or chunk failures recover through a full reload. A
// cancelled read stays quiet but still needs a way back to the page.
function RouteErrorContent({ error }: ErrorComponentProps) {
  const { t } = useTranslation(["common"]);
  const router = useRouter();
  if (
    (error instanceof TenonForbiddenException || error instanceof TenonRemoteException) &&
    error.code === TENON_ERRORS.FORBIDDEN.code
  ) {
    return (
      <div className="mx-auto mt-18 max-w-[420px] text-center">
        <DocumentTitle page={t("access.title")} />
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-panel text-muted-foreground shadow-float">
          <RiShieldLine aria-hidden="true" className="size-5" />
        </div>
        <h1 tabIndex={-1} className="mb-1.5 text-xl font-semibold tracking-tight outline-none">
          {t("access.title")}
        </h1>
        <p className="mb-5 text-muted-foreground">
          {t("access.description")}
          <ErrorReference error={error} />
        </p>
        <Button type="button" variant="outline" nativeButton={false} render={<Link to="/" />}>
          {t("access.home")}
        </Button>
      </div>
    );
  }
  const message = getErrorMessage(error, t);
  const canRetry =
    error instanceof TenonRemoteException || error instanceof TenonCommunicationException;
  return (
    <div className="space-y-4">
      {message && (
        <p role="alert">
          {message}
          <ErrorReference error={error} />
        </p>
      )}
      <Button
        type="button"
        onClick={() => (canRetry ? void router.invalidate() : window.location.reload())}
      >
        {t(canRetry ? "navigation.retry" : "navigation.reload")}
      </Button>
    </div>
  );
}
