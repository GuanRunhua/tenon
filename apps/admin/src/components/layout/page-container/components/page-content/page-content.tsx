import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Skeleton } from "#/components/ui/skeleton.tsx";
import { TabsContent } from "#/components/ui/tabs.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

type PageContentProps = {
  loading?: boolean;
  // Takes the rest of a filling container as a column its children can grow into.
  fill?: boolean;
  // The selected section tab, whose panel this region becomes.
  tabValue?: string;
  children?: ReactNode;
};

// Two paragraphs of placeholder lines.
const SKELETON_WIDTHS = [
  "w-2/5",
  "w-full",
  "w-[85%]",
  "w-[70%]",
  "w-1/3",
  "w-[95%]",
  "w-4/5",
  "w-3/5",
] as const;

// The page body below the header. It draws no card; while loading it shows one, because Skeleton's
// muted fill is nearly invisible directly on the canvas.
export function PageContent({
  loading = false,
  fill = false,
  tabValue,
  children,
}: PageContentProps) {
  const { t } = useTranslation(["common"]);
  const body = (
    <>
      {loading ? (
        <div aria-busy="true" className="grid gap-3.5 rounded-xl border bg-card px-6 py-5">
          {SKELETON_WIDTHS.map((width) => (
            <Skeleton key={width} className={`h-3.5 ${width}`} />
          ))}
        </div>
      ) : (
        children
      )}
      {/* Mounted before loading starts, so the change is announced. */}
      <output className="sr-only">{loading ? t("lists.loading") : null}</output>
    </>
  );
  const fillClasses = fill && "flex grow flex-col";
  if (tabValue === undefined) {
    return <div className={cn("mt-6 min-w-0", fillClasses)}>{body}</div>;
  }
  // The generated panel's text-sm would shrink the page body.
  return (
    <TabsContent value={tabValue} className={cn("mt-5 min-w-0 text-base", fillClasses)}>
      {body}
    </TabsContent>
  );
}
