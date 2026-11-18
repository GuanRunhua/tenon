import type { ReactNode } from "react";

import { Tabs } from "#/components/ui/tabs.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { PageContent } from "./components/page-content/page-content.tsx";
import { PageFooter } from "./components/page-footer/page-footer.tsx";
import { PageHeader } from "./components/page-header/page-header.tsx";
import type { SectionTabs } from "./types/page-container.types.ts";

type PageContainerProps = {
  // `title` stays plain text, since it also names the document and the page tab; `tags`, such as
  // a status badge, follow it on its line.
  header: {
    title: string;
    tags?: ReactNode;
    description?: string;
    actions?: ReactNode;
    sticky?: boolean;
  };
  // `fill` makes the container at least the visible page area, so a body child with `grow
  // basis-0 min-h-0` ends at its bottom gap; a child of natural height still lets the page scroll.
  content?: { loading?: boolean; fill?: boolean };
  tabs?: SectionTabs;
  // A sticky footer toolbar unless `sticky` is false.
  footer?: { actions: ReactNode; sticky?: boolean };
  children?: ReactNode;
};

// Every signed-in page renders through this: the title row on the canvas or panel, then the body.
// Pages compose their own cards. The root owns the page gutters, ending one bottom gap above main,
// and is the containing block of the sticky header layers and footer, so a sticky part stays
// pinned through the whole page.
export function PageContainer({ header, content, tabs, footer, children }: PageContainerProps) {
  const isLoading = content?.loading ?? false;
  const isFilled = content?.fill ?? false;
  const parts = (
    <>
      <PageHeader {...header} tabs={tabs} />
      <PageContent loading={isLoading} fill={isFilled} tabValue={tabs?.value}>
        {children}
      </PageContent>
      {footer && (
        <PageFooter actions={footer.actions} sticky={footer.sticky ?? true} inert={isLoading} />
      )}
    </>
  );
  const className =
    "flex flex-col px-(--page-inline-gutter) pt-(--page-gutter) pb-(--page-bottom-gap)";
  const fillMarker = isFilled ? "" : undefined;
  if (!tabs) {
    return (
      <div data-page-fill={fillMarker} className={className}>
        {parts}
      </div>
    );
  }
  return (
    <Tabs
      value={tabs.value}
      onValueChange={tabs.onValueChange}
      data-page-fill={fillMarker}
      className={cn(className, "gap-0")}
    >
      {parts}
    </Tabs>
  );
}
