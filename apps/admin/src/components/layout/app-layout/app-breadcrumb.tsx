import { Link, useMatches } from "@tanstack/react-router";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "#/components/ui/breadcrumb.tsx";
import { useActivePagePath, usePageTabs } from "#/hooks/use-page-tabs.ts";
import { NAV_GROUPS } from "#/lib/constants/navigation.constants.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

// Names the matched routes that declare a `staticData.title`, from the outermost to the page, with
// the menu group first when the outermost route belongs to a titled group. The page uses the entity
// name it reported, as its tab does. Phones show only the page, since the top bar has no room for
// the trail.
export function AppBreadcrumb() {
  const { t } = useTranslation(["common"]);
  const activePath = useActivePagePath();
  const entityTitle = usePageTabs((state) => state.titles[activePath]);
  const crumbs = useMatches({
    select: (matches) =>
      matches.flatMap(({ id, pathname, staticData }) =>
        staticData.title ? [{ id, pathname, title: staticData.title, nav: staticData.nav }] : [],
      ),
  });
  const group = NAV_GROUPS.find(({ id }) => id === crumbs[0]?.nav?.group);
  const groupTitle = group && "title" in group ? group.title : undefined;
  return (
    <Breadcrumb aria-label={t("navigation.breadcrumb")} className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {groupTitle && (
          <>
            <BreadcrumbItem className="max-md:hidden">{t(groupTitle)}</BreadcrumbItem>
            <BreadcrumbSeparator className="max-md:hidden" />
          </>
        )}
        {crumbs.map((crumb, index) => {
          const isPage = index === crumbs.length - 1;
          return (
            <Fragment key={crumb.id}>
              {index > 0 && <BreadcrumbSeparator className="max-md:hidden" />}
              <BreadcrumbItem className={cn("min-w-0", !isPage && "max-md:hidden")}>
                {isPage ? (
                  <BreadcrumbPage className="truncate font-medium">
                    {(crumb.pathname === activePath && entityTitle) || t(crumb.title)}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    className="truncate rounded-sm ring-ring outline-none focus-visible:ring-2 pointer-coarse:py-3"
                    // Exact, so an ancestor page's link is not marked as the current page.
                    render={<Link to={crumb.pathname} activeOptions={{ exact: true }} />}
                  >
                    {t(crumb.title)}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
