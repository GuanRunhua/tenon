import { AppBreadcrumb } from "#/components/layout/app-layout/app-breadcrumb.tsx";
import { useOptionalAppFrame } from "#/components/layout/app-layout/hooks/use-app-frame.ts";

// The breadcrumb for navigation modes that place it in the content area, above a page's title or a
// failed page's error. Phones, a turned-off breadcrumb and pages outside the app frame show none.
export function ContentBreadcrumb() {
  const frame = useOptionalAppFrame();
  if (
    !frame ||
    frame.isMobile ||
    !frame.layout.isBreadcrumbVisible ||
    frame.projection.breadcrumbPlacement !== "content"
  ) {
    return null;
  }
  return (
    <div className="mb-3">
      <AppBreadcrumb />
    </div>
  );
}
