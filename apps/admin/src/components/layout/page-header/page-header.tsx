import type { ReactNode } from "react";

import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { useOptionalPageTabsStore } from "#/hooks/use-page-tabs.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

import { TabTitleReport } from "./tab-title-report.tsx";

type PageHeaderProps = { title: string; description?: string; actions?: ReactNode };

// A page's title row, which also names the document, so a page states its title once. The app
// layout focuses the heading after each navigation for screen readers; it shows no focus ring
// because it is not an action.
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  // Outside the signed-in layout there are no tabs to name.
  const store = useOptionalPageTabsStore();
  return (
    <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
      <DocumentTitle page={title} />
      {store && <TabTitleReport store={store} title={title} />}
      <div className="min-w-0 flex-1">
        <h1
          tabIndex={-1}
          className={cn(
            "page-heading text-2xl font-semibold text-balance outline-none",
            // Business names can contain Chinese even when the interface language is English.
            /\p{Script=Han}/u.test(title) ? "tracking-normal" : "tracking-tight",
          )}
        >
          {title}
        </h1>
        {description && <p className="mt-1 max-w-[65ch] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 empty:hidden">{actions}</div>}
    </div>
  );
}
